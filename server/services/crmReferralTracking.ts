import { and, asc, eq, gt, gte, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import {
  crmReferrals,
  crmReferralRequests,
  crmReferralSync,
  historicoOrcamentos,
  historicoOs,
} from "../../drizzle/schema";
import { dataIsoValida, FUSO_CAMPANHAS, hojeCampoGrande } from "../../shared/campanhas-whatsapp";
import { normalizeReferralPhone } from "../../shared/crm-referrals";
import { ENV } from "../_core/env";
import { getDb } from "../db/db";
import { safeErrorType } from "../db/db-connection";
import { MAX_PAGINAS_POR_LOTE, sincronizarClientesLote } from "../sync/clientes-mubisys";
import { isOsNormalDb } from "../utils/os-valida";
import { normalizeEmpresaKey } from "./probabilidadeCompra";

const SYNC_INTERVAL_MS = 72 * 60 * 60_000;
const RETRY_INTERVAL_MS = 15 * 60_000;
const SYNC_ID = 1;

const erpOffset = new Intl.DateTimeFormat("en-US", {
  timeZone: FUSO_CAMPANHAS,
  timeZoneName: "longOffset",
});

/** O MubiSys retorna horários locais sem offset. Importações antigas podem ter
 * só o dia, sem uma hora que permita atribuir um evento no mesmo dia. */
export function parseReferralEvent(value: string | null, registeredAt: Date, now: Date): Date | null {
  const raw = value?.trim();
  if (!raw) return null;
  const br = /^(\d{2})\/(\d{2})\/(\d{4})(.*)$/.exec(raw);
  const text = br ? `${br[3]}-${br[2]}-${br[1]}${br[4]}` : raw;
  const match = /^(\d{4}-\d{2}-\d{2})(?:[T ]([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d)(\.\d{1,3})?)?(Z|[+-]\d{2}:?\d{2})?)?$/.exec(text);
  if (!match || !dataIsoValida(match[1])) return null;

  const [, day, hour, minute, second = "00", fractional = "", suppliedOffset] = match;
  if (!hour && day <= hojeCampoGrande(registeredAt)) return null;
  const localTime = `${day}T${hour ?? "00"}:${minute ?? "00"}:${second}${fractional}`;
  const inferredOffset = erpOffset.formatToParts(new Date(`${localTime}Z`))
    .find(part => part.type === "timeZoneName")?.value.slice(3);
  const date = new Date(`${localTime}${suppliedOffset || inferredOffset || "Z"}`);
  return date > registeredAt && date <= now ? date : null;
}

type Database = NonNullable<Awaited<ReturnType<typeof getDb>>>;
type PendingReferral = typeof crmReferrals.$inferSelect & { referringCustomerId: number | null };

type MatchedCustomer = {
  id: number;
  name: string | null;
  names: Set<string>;
};

function textField(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim().slice(0, 256) : null;
}

function customerPhones(customer: Record<string, unknown>): Set<string> {
  const numbers = [customer.telefone_pri, customer.telefone_sec];
  if (Array.isArray(customer.contatos)) {
    for (const contact of customer.contatos) {
      if (!contact || typeof contact !== "object") continue;
      if (String(contact.status ?? "").trim().toLowerCase() === "inativo") continue;
      numbers.push(contact.celular, contact.telefone, contact.fone);
    }
  }
  const phones = new Set<string>();
  for (const number of numbers) {
    for (const item of String(number ?? "").split(/[/;,|]|\s+e\s+/i)) {
      const phone = normalizeReferralPhone(item.trim());
      if (phone) phones.add(phone);
    }
  }
  return phones;
}

async function scanCustomerDirectory(pending: PendingReferral[]) {
  const trackedPhones = new Set(pending.map(referral => referral.phone));
  const linkedIds = new Set(pending.flatMap(referral => referral.mubiCustomerId == null ? [] : [referral.mubiCustomerId]));
  const idsByPhone = new Map<string, Set<number>>();
  const customers = new Map<number, MatchedCustomer>();
  let page = 1;
  let lastExpectedPage = 1;
  let checkedPage = 0;

  // A listagem do ERP é paginada e não oferece filtro por data de cadastro.
  // A mesma varredura mantém atualizado o espelho usado pela fila do CRM.
  for (;;) {
    const batch = await sincronizarClientesLote(page, MAX_PAGINAS_POR_LOTE, response => {
      checkedPage++;
      if (response.pagination?.current_page != null && Number(response.pagination.current_page) !== checkedPage) {
        throw new Error("O MubiSys retornou uma página de cadastros diferente da solicitada.");
      }
      if (!response.data.length && checkedPage <= lastExpectedPage) {
        throw new Error("O MubiSys retornou uma página vazia antes de concluir a leitura dos cadastros.");
      }
      lastExpectedPage = Math.max(lastExpectedPage, response.pagination?.last_page ?? checkedPage);
      for (const raw of response.data) {
        const id = Number(raw?.id);
        if (!Number.isInteger(id) || id <= 0) continue;
        const phones = [...customerPhones(raw)].filter(phone => trackedPhones.has(phone));
        if (!phones.length && !linkedIds.has(id)) continue;
        const tradeName = textField(raw.nome_fantasia);
        const legalName = textField(raw.razao_social);
        customers.set(id, {
          id,
          name: tradeName ?? legalName,
          names: new Set([tradeName, legalName].map(name => normalizeEmpresaKey(name ?? "")).filter(Boolean)),
        });
        for (const phone of phones) {
          const ids = idsByPhone.get(phone) ?? new Set<number>();
          ids.add(id);
          idsByPhone.set(phone, ids);
        }
      }
    });
    if (batch.proximaPagina == null) break;
    if (batch.proximaPagina <= page) throw new Error("A leitura do cadastro do MubiSys não avançou.");
    page = batch.proximaPagina;
  }
  if (checkedPage < lastExpectedPage) throw new Error("A leitura dos cadastros do MubiSys ficou incompleta.");
  return { customers, idsByPhone };
}

type Activity = {
  customerId: number | null;
  company: string | null;
  phone: string | null;
  date: string | null;
};

function indexActivity(rows: Activity[]) {
  const byId = new Map<number, Activity[]>();
  const byPhone = new Map<string, Activity[]>();
  for (const row of rows) {
    if (row.customerId != null) {
      const events = byId.get(row.customerId) ?? [];
      events.push(row);
      byId.set(row.customerId, events);
    } else {
      const phone = row.phone ? normalizeReferralPhone(row.phone) : null;
      if (!phone) continue;
      const events = byPhone.get(phone) ?? [];
      events.push(row);
      byPhone.set(phone, events);
    }
  }
  return { byId, byPhone };
}

async function loadActivity(db: Database, customerIds: number[], firstDay: string) {
  const [year, month] = firstDay.split("-").map(Number);
  const [quotes, orders] = await Promise.all([
    db.select({
      customerId: historicoOrcamentos.clienteId,
      company: historicoOrcamentos.empresa,
      phone: historicoOrcamentos.telefone,
      date: historicoOrcamentos.dataCadastro,
    }).from(historicoOrcamentos).where(and(
      or(gt(historicoOrcamentos.ano, year), and(eq(historicoOrcamentos.ano, year), gte(historicoOrcamentos.mes, month))),
      isNotNull(historicoOrcamentos.orcNumero),
      or(inArray(historicoOrcamentos.clienteId, customerIds),
        and(isNull(historicoOrcamentos.clienteId), isNotNull(historicoOrcamentos.telefone))),
    )),
    db.select({
      customerId: historicoOs.clienteId,
      company: historicoOs.empresa,
      phone: historicoOs.telefone,
      date: historicoOs.dataAprovacao,
      status: historicoOs.status,
      tipoOs: historicoOs.tipoOs,
    }).from(historicoOs).where(and(
      or(gt(historicoOs.ano, year), and(eq(historicoOs.ano, year), gte(historicoOs.mes, month))),
      isNotNull(historicoOs.osNumero),
      or(inArray(historicoOs.clienteId, customerIds),
        and(isNull(historicoOs.clienteId), isNotNull(historicoOs.telefone))),
    )),
  ]);
  return { quotes: indexActivity(quotes), purchases: indexActivity(orders.filter(isOsNormalDb)) };
}

function firstEvent(
  index: ReturnType<typeof indexActivity>,
  match: { referral: PendingReferral; customer: MatchedCustomer; uniquePhone: boolean },
  now: Date,
): Date | null {
  const { referral, customer, uniquePhone } = match;
  const byId = index.byId.get(customer.id) ?? [];
  // Um registro antigo sem ID exige o mesmo número e um nome do cadastro.
  // Só usamos esse caminho quando o número pertence a um único cadastro.
  const legacy = uniquePhone
    ? (index.byPhone.get(referral.phone) ?? []).filter(row => customer.names.has(normalizeEmpresaKey(row.company ?? "")))
    : [];
  let first: Date | null = null;
  for (const row of [...byId, ...legacy]) {
    const date = parseReferralEvent(row.date, referral.createdAt, now);
    if (date && (!first || date < first)) first = date;
  }
  return first;
}

async function reconcilePending(db: Database, pending: PendingReferral[]) {
  const { customers, idsByPhone } = await scanCustomerDirectory(pending);
  const candidateIds = [...new Set([...customers.keys(), ...pending.flatMap(referral =>
    referral.mubiCustomerId == null ? [] : [referral.mubiCustomerId],
  )])];
  if (candidateIds.length === 0) return;

  const owners = await db.select({ id: crmReferrals.id, customerId: crmReferrals.mubiCustomerId })
    .from(crmReferrals).where(inArray(crmReferrals.mubiCustomerId, candidateIds));
  const ownerByCustomer = new Map(owners.map(owner => [owner.customerId, owner.id]));
  const matches = [];
  for (const referral of pending) {
    const idHits = idsByPhone.get(referral.phone);
    const onlyHit = idHits?.size === 1 ? idHits.values().next().value : undefined;
    const id = referral.mubiCustomerId ?? onlyHit;
    if (id == null || id === referral.referringCustomerId) continue;
    const owner = ownerByCustomer.get(id);
    if (owner != null && owner !== referral.id) continue;
    const customer = customers.get(id) ?? { id, name: referral.customerName, names: new Set<string>() };
    ownerByCustomer.set(id, referral.id);
    matches.push({ referral, customer, uniquePhone: onlyHit === id });
  }
  if (matches.length === 0) return;

  const firstDay = hojeCampoGrande(matches[0].referral.createdAt);
  const activity = await loadActivity(db, [...new Set(matches.map(match => match.customer.id))], firstDay);
  const now = new Date();
  for (const match of matches) {
    const { referral, customer } = match;
    const customerName = referral.customerName ?? customer.name;
    const quoteAt = referral.quoteAt ?? firstEvent(activity.quotes, match, now);
    const purchaseAt = referral.purchaseAt ?? firstEvent(activity.purchases, match, now);
    if (referral.mubiCustomerId === customer.id && referral.customerName === customerName
      && referral.quoteAt === quoteAt && referral.purchaseAt === purchaseAt) continue;
    await db.update(crmReferrals).set({
      mubiCustomerId: customer.id,
      customerName: sql`coalesce(${crmReferrals.customerName}, ${customerName}::text)`,
      quoteAt: sql`coalesce(${crmReferrals.quoteAt}, ${quoteAt?.toISOString() ?? null}::timestamptz)`,
      purchaseAt: sql`coalesce(${crmReferrals.purchaseAt}, ${purchaseAt?.toISOString() ?? null}::timestamptz)`,
    }).where(and(eq(crmReferrals.id, referral.id), or(
      isNull(crmReferrals.mubiCustomerId),
      eq(crmReferrals.mubiCustomerId, customer.id),
    )));
  }
}

async function runWhenDue(): Promise<number> {
  const db = await getDb();
  if (!db) return RETRY_INTERVAL_MS;
  const [state] = await db.select({ lastSyncAt: crmReferralSync.lastSyncAt })
    .from(crmReferralSync).where(eq(crmReferralSync.id, SYNC_ID));
  const remaining = state?.lastSyncAt ? state.lastSyncAt.getTime() + SYNC_INTERVAL_MS - Date.now() : 0;
  if (remaining > 0) return Math.min(remaining, SYNC_INTERVAL_MS);

  const pending = await db.select({
    referral: crmReferrals,
    referringCustomerId: crmReferralRequests.mubiCustomerId,
  }).from(crmReferrals)
    .innerJoin(crmReferralRequests, eq(crmReferrals.requestId, crmReferralRequests.id))
    .where(or(isNull(crmReferrals.quoteAt), isNull(crmReferrals.purchaseAt)))
    .orderBy(asc(crmReferrals.createdAt), asc(crmReferrals.id));
  if (!pending.length) return RETRY_INTERVAL_MS;
  await reconcilePending(db, pending.map(({ referral, referringCustomerId }) => ({ ...referral, referringCustomerId })));

  const lastSyncAt = new Date();
  await db.insert(crmReferralSync).values({ id: SYNC_ID, lastSyncAt })
    .onConflictDoUpdate({ target: crmReferralSync.id, set: { lastSyncAt } });
  return SYNC_INTERVAL_MS;
}

/** Coolify executa um único processo Node. O próximo ciclo só é armado
 * depois do anterior, e reinícios leem a última conclusão do Postgres. */
export function startCrmReferralTracking(): void {
  if (!ENV.MUBISYS_ACCESS_TOKEN || !ENV.MUBISYS_PUBLIC_KEY) return;
  const tick = async () => {
    let delay = RETRY_INTERVAL_MS;
    try {
      delay = await runWhenDue();
    } catch (error) {
      console.error("[CRM-INDICACOES] Falha na atualização:", safeErrorType(error));
    } finally {
      setTimeout(tick, delay).unref();
    }
  };
  setTimeout(tick, 60_000).unref();
}
