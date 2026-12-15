import { TRPCError } from "@trpc/server";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { crmReferralRequests, crmReferrals, crmReferralSync } from "../../drizzle/schema";
import { normalizeReferralPhone } from "../../shared/crm-referrals";
import { protectedProcedure, router } from "../_core/trpc";
import { canRoleAccessPage, getDb } from "../db/db";
import { safeErrorType } from "../db/db-connection";
import {
  ReferralCustomerUnavailableError,
  listReferralCustomers,
  refreshReferralCustomer,
  type ReferralCustomer,
} from "../services/crmReferralCustomers";

const monthInput = z.object({
  month: z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/, "Selecione um mês válido."),
});
const customerInput = monthInput.extend({ customerKey: z.string().min(1).max(540) });

const referralsProcedure = protectedProcedure.use(async ({ ctx, next }) => {
  if (!(await canRoleAccessPage(ctx.user.role, "comercial-crm"))) {
    throw new TRPCError({ code: "FORBIDDEN", message: "Você não tem acesso ao CRM." });
  }
  const result = await next();
  if (!result.ok && result.error.code === "INTERNAL_SERVER_ERROR") {
    console.error("[CRM Indicações]", safeErrorType(result.error.cause ?? result.error));
    throw new TRPCError({
      code: "INTERNAL_SERVER_ERROR",
      message: "Não foi possível concluir a operação de indicações. Tente novamente.",
    });
  }
  return result;
});

async function database() {
  const db = await getDb();
  if (!db) {
    throw new TRPCError({ code: "INTERNAL_SERVER_ERROR", message: "Banco indisponível." });
  }
  return db;
}

type ReferralRequest = typeof crmReferralRequests.$inferSelect;

function savedCustomer(request: ReferralRequest): ReferralCustomer {
  return {
    key: request.customerKey,
    aliases: [],
    company: request.company,
    contactName: request.contactName,
    lastSeller: null,
    phone: request.phone,
    kind: request.kind,
    eventDate: request.eventDate,
    mubiCustomerId: request.mubiCustomerId,
    reference: null,
  };
}

async function loadMonth(month: string, includeLastSeller = false) {
  const db = await database();
  const [customers, requests] = await Promise.all([
    listReferralCustomers(month, includeLastSeller),
    db.select().from(crmReferralRequests).where(eq(crmReferralRequests.month, month)),
  ]);
  const requestsByKey = new Map(requests.map(request => [request.customerKey, request]));
  const matched = new Set<number>();
  const rows = customers.map(customer => {
    const request = [customer.key, ...(customer.aliases ?? [])]
      .map(key => requestsByKey.get(key))
      .find(entry => entry && !matched.has(entry.id)) ?? null;
    if (request) matched.add(request.id);
    return { customer, request };
  });
  for (const request of requests) {
    if (!matched.has(request.id)) rows.push({ customer: savedCustomer(request), request });
  }
  return { db, rows, requests };
}

async function findCustomer(month: string, key: string) {
  const { db, rows } = await loadMonth(month);
  const row = rows.find(({ customer }) => customer.key === key)
    ?? rows.find(({ customer }) => customer.aliases?.includes(key));
  if (!row) {
    throw new TRPCError({ code: "NOT_FOUND", message: "Esse cliente não aparece no mês selecionado." });
  }
  return { db, ...row };
}

export const crmReferralsRouter = router({
  list: referralsProcedure.input(monthInput).query(async ({ input }) => {
    const { db, rows, requests } = await loadMonth(input.month, true);
    const [referrals, sync] = await Promise.all([
      requests.length === 0 ? [] : db.select({
        id: crmReferrals.id,
        requestId: crmReferrals.requestId,
        phone: crmReferrals.phone,
        customerName: crmReferrals.customerName,
        quoteAt: crmReferrals.quoteAt,
        purchaseAt: crmReferrals.purchaseAt,
      })
        .from(crmReferrals)
        .where(inArray(crmReferrals.requestId, requests.map(request => request.id)))
        .orderBy(crmReferrals.id),
      db.select({ lastSyncAt: crmReferralSync.lastSyncAt })
        .from(crmReferralSync).where(eq(crmReferralSync.id, 1)),
    ]);
    const referralsByRequest = new Map<number, Omit<(typeof referrals)[number], "requestId">[]>();
    for (const { requestId, ...referral } of referrals) {
      const entries = referralsByRequest.get(requestId) ?? [];
      entries.push(referral);
      referralsByRequest.set(requestId, entries);
    }
    return {
      customers: rows.map(({ customer, request }) => ({
        key: customer.key,
        company: customer.company,
        contactName: customer.contactName,
        lastSeller: customer.lastSeller,
        phone: customer.phone,
        kind: customer.kind,
        eventDate: customer.eventDate,
        request: request ? {
          id: request.id,
          requestedAt: request.requestedAt,
          outcome: request.outcome,
          referrals: referralsByRequest.get(request.id) ?? [],
        } : null,
      })),
      metrics: {
        requests: requests.length,
        referrals: referrals.length,
        quoted: referrals.filter(referral => referral.quoteAt != null).length,
        purchased: referrals.filter(referral => referral.purchaseAt != null).length,
      },
      lastSyncAt: sync[0]?.lastSyncAt ?? null,
    };
  }),

  record: referralsProcedure.input(customerInput.extend({
    outcome: z.enum(["pending", "none", "received"]),
    phone: z.string().trim().min(1).max(40).optional(),
  })).mutation(async ({ ctx, input }) => {
    const phone = input.phone ? normalizeReferralPhone(input.phone) : null;
    if (input.outcome === "received" && !phone) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Informe um telefone válido do indicado, com DDD." });
    }
    if (input.outcome !== "received" && input.phone) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Selecione Recebeu indicação para cadastrar um telefone." });
    }
    const { db, customer, request } = await findCustomer(input.month, input.customerKey);
    if (phone && customer.phone && phone === normalizeReferralPhone(customer.phone)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Informe o telefone do indicado, diferente do telefone de quem indicou." });
    }

    await db.transaction(async tx => {
      const customerKey = request?.customerKey ?? customer.key;
      await tx.insert(crmReferralRequests).values({
        month: input.month,
        customerKey,
        company: customer.company,
        contactName: customer.contactName,
        phone: customer.phone,
        kind: customer.kind,
        eventDate: customer.eventDate,
        mubiCustomerId: customer.mubiCustomerId,
        requestedBy: ctx.user.id,
        outcome: input.outcome,
      }).onConflictDoNothing({
        target: [crmReferralRequests.month, crmReferralRequests.customerKey],
      });

      const [stored] = await tx.select().from(crmReferralRequests).where(and(
        eq(crmReferralRequests.month, input.month),
        eq(crmReferralRequests.customerKey, customerKey),
      )).for("update");
      if (!stored) throw new Error("Referral request disappeared.");
      if (stored.outcome === "received" && input.outcome !== "received") {
        throw new TRPCError({ code: "CONFLICT", message: "Este pedido já tem uma indicação registrada." });
      }
      if (phone) {
        const [inserted] = await tx.insert(crmReferrals).values({
          requestId: stored.id,
          phone,
        }).onConflictDoNothing({ target: crmReferrals.phone }).returning({ id: crmReferrals.id });
        if (!inserted) {
          const [existing] = await tx.select({ requestId: crmReferrals.requestId }).from(crmReferrals)
            .where(eq(crmReferrals.phone, phone));
          if (existing?.requestId !== stored.id) {
            throw new TRPCError({ code: "CONFLICT", message: "Esse telefone já foi registrado em outro pedido de indicação." });
          }
        }
      }
      if (stored.outcome !== input.outcome) {
        await tx.update(crmReferralRequests).set({ outcome: input.outcome, updatedAt: new Date() })
          .where(eq(crmReferralRequests.id, stored.id));
      }
    });
    return { ok: true };
  }),

  refreshCustomer: referralsProcedure.input(customerInput).mutation(async ({ input }) => {
    const { db, customer, request } = await findCustomer(input.month, input.customerKey);
    try {
      const updated = await refreshReferralCustomer(customer);
      if (request) {
        await db.update(crmReferralRequests).set({
          company: updated.company,
          contactName: updated.contactName,
          phone: updated.phone,
          mubiCustomerId: updated.mubiCustomerId,
        }).where(eq(crmReferralRequests.id, request.id));
      }
    } catch (error) {
      if (error instanceof ReferralCustomerUnavailableError) {
        throw new TRPCError({ code: "NOT_FOUND", message: error.message });
      }
      throw error;
    }
    return { ok: true };
  }),
});
