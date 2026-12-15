import { TRPCError } from "@trpc/server";
import { and, count, eq, inArray, isNull, max, sql } from "drizzle-orm";
import { z } from "zod";
import { crmReferralRequests, crmReferrals, crmReferralSync, crmScripts } from "../../drizzle/schema";
import { REFERRAL_SCRIPT_MAX_LENGTH, referralScriptDefaults } from "../../shared/crm-referral-scripts";
import { normalizeReferralPhone, REFERRAL_NAME_MAX_LENGTH } from "../../shared/crm-referrals";
import { protectedProcedure, requireRole, router } from "../_core/trpc";
import { canRoleAccessPage, getDb } from "../db/db";
import { safeErrorType } from "../db/db-connection";
import {
  ReferralCustomerUnavailableError,
  listReferralCustomers,
  referralRequestBlockedUntil,
  refreshReferralCustomer,
  summarizeReferralHistory,
  type ReferralCustomer,
} from "../services/crmReferralCustomers";

const monthInput = z.object({
  month: z.string().regex(/^20\d{2}-(0[1-9]|1[0-2])$/, "Selecione um mês válido."),
});
const customerInput = monthInput.extend({ customerKey: z.string().min(1).max(540) });
const recordInput = z.discriminatedUnion("outcome", [
  customerInput.extend({
    outcome: z.enum(["pending", "none"]),
    phone: z.never().optional(),
    customerName: z.never().optional(),
  }),
  customerInput.extend({
    outcome: z.literal("received"),
    phone: z.string().trim().max(40),
    customerName: z.string().trim().min(1, "Informe o nome do indicado.").max(REFERRAL_NAME_MAX_LENGTH),
  }),
]);
const scriptKinds = Object.keys(referralScriptDefaults) as (keyof typeof referralScriptDefaults)[];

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
const outcomePriority: Record<ReferralRequest["outcome"], number> = {
  received: 2,
  none: 1,
  pending: 0,
};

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
  const requests = await db.select().from(crmReferralRequests)
    .where(eq(crmReferralRequests.month, month));
  const savedCustomers = requests.map(savedCustomer).sort((a, b) =>
    Number(b.kind === "purchase") - Number(a.kind === "purchase") || b.eventDate.localeCompare(a.eventDate),
  );
  const customers = await listReferralCustomers(month, savedCustomers, includeLastSeller);
  const requestsByKey = new Map(requests.map(request => [request.customerKey, request]));
  const rows = customers.map(customer => {
    const customerRequests = [customer.key, ...(customer.aliases ?? [])]
      .flatMap(key => requestsByKey.get(key) ?? [])
      .sort((a, b) => outcomePriority[b.outcome] - outcomePriority[a.outcome] || a.id - b.id);
    return { customer, request: customerRequests[0] ?? null, customerRequests };
  });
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

async function loadReferralHistory(
  db: Pick<Awaited<ReturnType<typeof database>>, "select">,
  customers: ReferralCustomer[],
) {
  if (!customers.length) return summarizeReferralHistory([], []);
  const history = await db.select({
    key: crmReferralRequests.customerKey,
    mubiCustomerId: crmReferralRequests.mubiCustomerId,
    company: crmReferralRequests.company,
    phone: crmReferralRequests.phone,
    count: count(),
    lastReferralAt: max(crmReferrals.createdAt),
  }).from(crmReferrals)
    .innerJoin(crmReferralRequests, eq(crmReferrals.requestId, crmReferralRequests.id))
    .groupBy(crmReferralRequests.customerKey, crmReferralRequests.mubiCustomerId,
      crmReferralRequests.company, crmReferralRequests.phone);
  return summarizeReferralHistory(customers, history.flatMap(entry =>
    entry.lastReferralAt ? [{ ...entry, lastReferralAt: entry.lastReferralAt }] : [],
  ));
}

export const crmReferralsRouter = router({
  listScripts: referralsProcedure.query(async ({ ctx }) => {
    const db = await database();
    const stored = await db.select({
      faixa: crmScripts.faixa, title: crmScripts.titulo, content: crmScripts.conteudo,
    }).from(crmScripts).where(and(
      inArray(crmScripts.faixa, scriptKinds.map(kind => referralScriptDefaults[kind].faixa)),
      eq(crmScripts.ativo, true),
    )).orderBy(crmScripts.id);
    return {
      canEdit: ctx.user.role === "admin" || ctx.user.role === "master",
      scripts: scriptKinds.map(kind => {
        const script = referralScriptDefaults[kind];
        const saved = stored.find(row => row.faixa === script.faixa);
        return { kind, title: saved?.title ?? script.title, content: saved?.content ?? script.content };
      }),
    };
  }),

  saveScript: referralsProcedure.use(requireRole("admin", "master")).input(z.object({
    kind: z.enum(scriptKinds),
    title: z.string().trim().min(1, "Informe o título do roteiro.").max(128),
    content: z.string().trim().min(1, "Informe o texto do roteiro.").max(REFERRAL_SCRIPT_MAX_LENGTH),
  })).mutation(async ({ input }) => {
    const db = await database();
    const { kind, title, content } = input;
    const { faixa } = referralScriptDefaults[kind];
    await db.transaction(async tx => {
      // Evita criar dois roteiros para o mesmo cenário em primeiros salvamentos simultâneos.
      await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`crm_referral_script:${kind}`}))`);
      const [existing] = await tx.select({ id: crmScripts.id }).from(crmScripts)
        .where(and(eq(crmScripts.faixa, faixa), eq(crmScripts.ativo, true)))
        .orderBy(crmScripts.id).limit(1);
      if (existing) {
        await tx.update(crmScripts).set({ titulo: title, conteudo: content })
          .where(eq(crmScripts.id, existing.id));
      } else {
        await tx.insert(crmScripts).values({ faixa, titulo: title, conteudo: content });
      }
    });
    return { kind, title, content };
  }),

  list: referralsProcedure.input(monthInput).query(async ({ input }) => {
    const { db, rows, requests } = await loadMonth(input.month, true);
    const [referrals, sync, historyByCustomer] = await Promise.all([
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
      loadReferralHistory(db, rows.map(row => row.customer)),
    ]);
    const referralsByRequest = new Map<number, Omit<(typeof referrals)[number], "requestId">[]>();
    for (const { requestId, ...referral } of referrals) {
      const entries = referralsByRequest.get(requestId) ?? [];
      entries.push(referral);
      referralsByRequest.set(requestId, entries);
    }
    const now = new Date();
    const customers = rows.map(({ customer, request, customerRequests }) => {
      const history = historyByCustomer.get(customer.key);
      return {
        key: customer.key,
        company: customer.company,
        contactName: customer.contactName,
        lastSeller: customer.lastSeller,
        phone: customer.phone,
        kind: customer.kind,
        eventDate: customer.eventDate,
        referralHistory: history ? {
          ...history,
          blockedUntil: referralRequestBlockedUntil(history, now),
        } : null,
        request: request ? {
          id: request.id,
          requestedAt: request.requestedAt,
          outcome: request.outcome,
          referrals: customerRequests.flatMap(item => referralsByRequest.get(item.id) ?? [])
            .sort((a, b) => a.id - b.id),
        } : null,
      };
    });
    return {
      customers,
      metrics: {
        requests: customers.filter(customer => customer.request != null).length,
        requestsWithReferrals: customers.filter(customer => customer.request?.referrals.length).length,
        referrals: referrals.length,
        quoted: referrals.filter(referral => referral.quoteAt != null).length,
        purchased: referrals.filter(referral => referral.purchaseAt != null).length,
      },
      lastSyncAt: sync[0]?.lastSyncAt ?? null,
    };
  }),

  record: referralsProcedure.input(recordInput).mutation(async ({ ctx, input }) => {
    const phone = input.outcome === "received" ? normalizeReferralPhone(input.phone) : null;
    if (input.outcome === "received" && !phone) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Informe um telefone válido do indicado, com DDD." });
    }
    const { db, customer, request, customerRequests } = await findCustomer(input.month, input.customerKey);
    if (phone && customer.phone && phone === normalizeReferralPhone(customer.phone)) {
      throw new TRPCError({ code: "BAD_REQUEST", message: "Informe o telefone do indicado, diferente do telefone de quem indicou." });
    }

    await db.transaction(async tx => {
      if (input.outcome === "pending" && request?.outcome !== "pending") {
        const history = await loadReferralHistory(tx, [customer]);
        if (referralRequestBlockedUntil(history.get(customer.key), new Date())) {
          throw new TRPCError({
            code: "CONFLICT",
            message: "Este cliente fez uma indicação nos últimos 30 dias. Aguarde a data indicada no cadastro para pedir novamente.",
          });
        }
      }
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
      if (input.outcome === "received" && phone) {
        const [inserted] = await tx.insert(crmReferrals).values({
          requestId: stored.id,
          phone,
          customerName: input.customerName,
        }).onConflictDoNothing({ target: crmReferrals.phone }).returning({ id: crmReferrals.id });
        if (!inserted) {
          const [existing] = await tx.select({ id: crmReferrals.id, requestId: crmReferrals.requestId }).from(crmReferrals)
            .where(eq(crmReferrals.phone, phone));
          if (!existing || (existing.requestId !== stored.id && !customerRequests.some(item => item.id === existing.requestId))) {
            throw new TRPCError({ code: "CONFLICT", message: "Esse telefone já foi registrado em outro pedido de indicação." });
          }
          await tx.update(crmReferrals).set({ customerName: input.customerName })
            .where(and(eq(crmReferrals.id, existing.id), isNull(crmReferrals.customerName)));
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
    const { db, customer, customerRequests } = await findCustomer(input.month, input.customerKey);
    try {
      const updated = await refreshReferralCustomer(customer);
      const request = customerRequests.find(item => item.customerKey === customer.key)
        ?? customerRequests.find(item => item.mubiCustomerId === updated.mubiCustomerId)
        ?? customerRequests.find(item => item.mubiCustomerId == null);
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
