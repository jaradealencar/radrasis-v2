import { and, eq, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import type { AnyPgColumn } from "drizzle-orm/pg-core";
import { historicoOrcamentos, historicoOs, mubisysClientesCache } from "../../drizzle/schema";
import { normalizarTelefone } from "../../shared/campanhas-whatsapp";
import { getDb } from "../db/db";
import { buscarClientePorId, buscarOrcamentoPorNumero, buscarOSPorNumero } from "../integrations/mubisys-client";
import { selectReferralContact } from "../sync/clientes-mubisys";
import { CACHE_KEY_ABERTOS_PADRAO, CACHE_KEY_FECHADOS, getCrmAbertosCache } from "../sync/crm-abertos-cache";
import { isOsNormalDb } from "../utils/os-valida";
import { parseDataFlexivel } from "./inteligenciaClientes";
import { normalizeEmpresaKey } from "./probabilidadeCompra";

type ReferralKind = "purchase" | "quote";

interface EventReference {
  kind: ReferralKind;
  number: string;
  directCustomerId: number | null;
}

export interface ReferralCustomer {
  key: string;
  aliases?: string[];
  company: string;
  contactName: string | null;
  lastSeller: string | null;
  phone: string | null;
  kind: ReferralKind;
  eventDate: string;
  mubiCustomerId: number | null;
  reference: EventReference | null;
}

interface CommercialEvent {
  company: string | null;
  phone: string | null;
  contactName: string | null;
  kind: ReferralKind;
  eventDate: string;
  number: string;
  customerId: number | null;
}

type SellerEvent = Pick<CommercialEvent, "kind" | "customerId" | "company"> & {
  seller: string | null;
  date: string | null;
  number: string;
};

function clean(value: unknown): string | null {
  return typeof value === "string" ? value.trim() || null : null;
}

function validCustomerId(value: unknown): number | null {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 && id <= 2_147_483_647 ? id : null;
}

function dateInMonth(raw: string | null, month: string): string | null {
  const date = parseDataFlexivel(raw);
  if (!date) return null;
  const dateMonth = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}`;
  if (dateMonth !== month) return null;
  return `${dateMonth}-${String(date.getDate()).padStart(2, "0")}`;
}

type CachedQuote = {
  id?: unknown;
  sequencial_orcamento?: unknown;
  cliente?: string | { nome?: unknown; razao_social?: unknown };
  cliente_id?: unknown;
  cliente_contato?: unknown;
  data_cadastro?: string | null;
  vendedor?: unknown;
};

function cachedQuoteEvent(raw: CachedQuote, month: string): CommercialEvent | null {
  const number = String(raw.sequencial_orcamento || raw.id || "").trim();
  const eventDate = dateInMonth(clean(raw.data_cadastro), month);
  if (!number || !eventDate) return null;
  const company = typeof raw.cliente === "string" ? clean(raw.cliente)
    : clean(raw.cliente?.nome) ?? clean(raw.cliente?.razao_social);
  const contacts = Array.isArray(raw.cliente_contato) ? raw.cliente_contato
    : raw.cliente_contato ? [raw.cliente_contato] : [];
  const { phone, name: contactName } = selectReferralContact({ contatos: contacts });
  return {
    company, phone, contactName, kind: "quote", eventDate, number,
    customerId: validCustomerId(raw.cliente_id),
  };
}

function addIdentity(index: Map<string, Set<number>>, key: string, id: number) {
  const ids = index.get(key) ?? new Set<number>();
  ids.add(id);
  index.set(key, ids);
}

function onlyId(ids?: Set<number>): number | null {
  return ids?.size === 1 ? ids.values().next().value ?? null : null;
}

type ReferralCustomerIdentity = Pick<ReferralCustomer, "key" | "aliases" | "company" | "phone" | "mubiCustomerId">;

export function groupReferralCustomers<T extends ReferralCustomerIdentity>(customers: T[]) {
  const parents = new Map<string, string>();
  function findKey(key: string) {
    let parent = parents.get(key);
    while (parent !== undefined) {
      key = parent;
      parent = parents.get(key);
    }
    return key;
  }

  const keysByContact = new Map<string, string>();
  const keysForCustomer = new Map<string, Set<string>>();
  for (const customer of customers) {
    const keys = keysForCustomer.get(customer.key) ?? new Set([customer.key]);
    for (const alias of customer.aliases ?? []) keys.add(alias);
    if (customer.mubiCustomerId != null) keys.add(`mubisys:${customer.mubiCustomerId}`);
    keysForCustomer.set(customer.key, keys);

    const name = normalizeEmpresaKey(customer.company).replace(/ +/g, " ");
    const phone = normalizarTelefone(customer.phone);
    const contact = name && phone ? `${name}:${phone}` : null;
    const matchingKey = contact ? keysByContact.get(contact) : undefined;
    const root = findKey(customer.key);
    for (const key of [...keys, ...(matchingKey ? [matchingKey] : [])]) {
      const other = findKey(key);
      if (other !== root) parents.set(other, root);
    }
    if (contact) keysByContact.set(contact, root);
  }

  // A primeira linha é a operação mais relevante do mês. As demais chaves
  // continuam válidas para localizar os pedidos registrados antes do agrupamento.
  const groups = new Map<string, { customer: T; keys: Set<string> }>();
  for (const customer of customers) {
    const root = findKey(customer.key);
    const group = groups.get(root) ?? { customer, keys: new Set<string>() };
    for (const key of keysForCustomer.get(customer.key) ?? []) group.keys.add(key);
    groups.set(root, group);
  }
  return [...groups.values()].map(({ customer, keys }) => ({
    ...customer,
    aliases: [...keys].filter(key => key !== customer.key),
  }));
}

type ReferralHistory = { count: number; lastReferralAt: Date };

export function summarizeReferralHistory(
  customers: ReferralCustomerIdentity[],
  history: (ReferralCustomerIdentity & ReferralHistory)[],
) {
  const groups = groupReferralCustomers([...customers, ...history]);
  const groupByKey = new Map(groups.flatMap(group =>
    [group.key, ...group.aliases].map(key => [key, group.key] as const),
  ));
  const totalsByGroup = new Map<string, ReferralHistory>();
  for (const { key, count, lastReferralAt } of history) {
    const group = groupByKey.get(key) ?? key;
    const total = totalsByGroup.get(group);
    totalsByGroup.set(group, {
      count: (total?.count ?? 0) + count,
      lastReferralAt: total && total.lastReferralAt > lastReferralAt ? total.lastReferralAt : lastReferralAt,
    });
  }
  return new Map(customers.map(({ key }) => [key, totalsByGroup.get(groupByKey.get(key) ?? key)]));
}

const referralCooldownMs = 30 * 24 * 60 * 60 * 1000;

export function referralRequestBlockedUntil(history: ReferralHistory | undefined, now: Date): Date | null {
  if (!history) return null;
  const availableAt = new Date(history.lastReferralAt.getTime() + referralCooldownMs);
  return availableAt > now ? availableAt : null;
}

async function lastSellers(
  db: NonNullable<Awaited<ReturnType<typeof getDb>>>,
  customers: ReferralCustomer[],
  keysByName: Map<string, string>,
  cachedQuotes: Iterable<SellerEvent>,
) {
  if (!customers.length) return;
  const keysById = new Map<number, string>();
  for (const customer of customers) {
    for (const key of [customer.key, ...(customer.aliases ?? [])]) {
      if (key.startsWith("mubisys:")) keysById.set(Number(key.slice("mubisys:".length)), customer.key);
    }
  }
  const matchesCustomer = (id: AnyPgColumn, company: AnyPgColumn) => or(
    inArray(id, [...keysById.keys()]),
    and(isNull(id), inArray(
      sql<string>`btrim(regexp_replace(normalize(lower(${company}), NFD), '[^a-z0-9 ]', '', 'g'))`,
      [...keysByName.keys()],
    )),
  );
  const [orders, quotes] = await Promise.all([
    db.select({
      number: historicoOs.osNumero, company: historicoOs.empresa, date: historicoOs.dataAprovacao,
      customerId: historicoOs.clienteId, seller: historicoOs.vendedor,
      tipoOs: historicoOs.tipoOs, status: historicoOs.status,
    }).from(historicoOs).where(and(
      matchesCustomer(historicoOs.clienteId, historicoOs.empresa), isNotNull(historicoOs.vendedor),
    )),
    db.select({
      number: historicoOrcamentos.orcNumero, company: historicoOrcamentos.empresa, date: historicoOrcamentos.dataCadastro,
      customerId: historicoOrcamentos.clienteId, seller: historicoOrcamentos.vendedor,
    }).from(historicoOrcamentos).where(and(
      matchesCustomer(historicoOrcamentos.clienteId, historicoOrcamentos.empresa), isNotNull(historicoOrcamentos.vendedor),
    )),
  ]);

  const latest = new Map<string, SellerEvent & { time: number; seller: string }>();
  function consider(event: SellerEvent) {
    const seller = clean(event.seller);
    const time = parseDataFlexivel(event.date)?.getTime();
    if (!seller || seller.toLowerCase() === "sem vendedor" || time == null) return;
    const key = event.customerId != null
      ? keysById.get(event.customerId)
      : keysByName.get(normalizeEmpresaKey(event.company ?? ""));
    if (!key) return;
    const previous = latest.get(key);
    // Os sequenciais de O.S. e cotação pertencem a séries diferentes.
    const winsTie = previous && (event.kind === previous.kind
      ? event.number.localeCompare(previous.number, undefined, { numeric: true }) >= 0
      : event.kind === "quote");
    if (!previous || time > previous.time || (time === previous.time && winsTie)) {
      latest.set(key, { ...event, seller, time });
    }
  }
  for (const order of orders) {
    if (order.number && isOsNormalDb(order)) consider({ ...order, number: order.number, kind: "purchase" });
  }
  for (const quote of quotes) {
    if (quote.number) consider({ ...quote, number: quote.number, kind: "quote" });
  }
  for (const quote of cachedQuotes) consider(quote);
  for (const customer of customers) customer.lastSeller = latest.get(customer.key)?.seller ?? null;
}

export async function listReferralCustomers(
  month: string,
  savedCustomers: ReferralCustomer[],
  includeLastSeller = false,
): Promise<ReferralCustomer[]> {
  if (!/^\d{4}-(?:0[1-9]|1[0-2])$/.test(month)) throw new Error("Mês inválido.");
  const [year, monthNumber] = month.split("-").map(Number);
  const db = await getDb();
  if (!db) throw new Error("Banco de dados indisponível.");

  const [orders, quotes, customerCache, openQuotes, closedQuotes] = await Promise.all([
    db.select({
      number: historicoOs.osNumero, company: historicoOs.empresa, date: historicoOs.dataAprovacao,
      customerId: historicoOs.clienteId, phone: historicoOs.telefone,
      tipoOs: historicoOs.tipoOs, status: historicoOs.status,
    }).from(historicoOs).where(and(eq(historicoOs.ano, year), eq(historicoOs.mes, monthNumber))),
    db.select({
      number: historicoOrcamentos.orcNumero, company: historicoOrcamentos.empresa,
      date: historicoOrcamentos.dataCadastro, customerId: historicoOrcamentos.clienteId,
      phone: historicoOrcamentos.telefone,
    }).from(historicoOrcamentos).where(and(eq(historicoOrcamentos.ano, year), eq(historicoOrcamentos.mes, monthNumber))),
    db.select({
      id: mubisysClientesCache.id, fantasyName: mubisysClientesCache.nomeFantasia,
      legalName: mubisysClientesCache.razaoSocial, phone: mubisysClientesCache.telefone,
      contactName: mubisysClientesCache.referralContactName,
      contactPhone: mubisysClientesCache.referralContactPhone,
    }).from(mubisysClientesCache),
    getCrmAbertosCache(CACHE_KEY_ABERTOS_PADRAO),
    getCrmAbertosCache(CACHE_KEY_FECHADOS),
  ]);

  // O histórico dá alcance mensal. O cache recente também traz cotações feitas
  // depois da última atualização do histórico e o contato da própria cotação.
  const cachedQuotes = new Map<string, CommercialEvent>();
  const recentSellerEvents = new Map<string, SellerEvent>();
  const quoteCaches = [openQuotes, closedQuotes].sort((a, b) =>
    (a?.fetchedAt.getTime() ?? 0) - (b?.fetchedAt.getTime() ?? 0));
  for (const cache of quoteCaches) {
    if (!Array.isArray(cache?.itens)) continue;
    for (const raw of cache.itens as CachedQuote[]) {
      if (!raw || typeof raw !== "object") continue;
      const event = cachedQuoteEvent(raw, month);
      if (event) cachedQuotes.set(event.number, event);
      if (includeLastSeller) {
        const number = String(raw.sequencial_orcamento || raw.id || "").trim();
        if (!number) continue;
        recentSellerEvents.set(number, {
          number, kind: "quote", customerId: validCustomerId(raw.cliente_id),
          company: typeof raw.cliente === "string" ? clean(raw.cliente)
            : clean(raw.cliente?.nome) ?? clean(raw.cliente?.razao_social),
          date: clean(raw.data_cadastro), seller: clean(raw.vendedor),
        });
      }
    }
  }

  const events: CommercialEvent[] = [];
  for (const order of orders) {
    const eventDate = dateInMonth(order.date, month);
    if (!eventDate || !order.number || !isOsNormalDb(order)) continue;
    events.push({
      ...order, number: order.number, eventDate, kind: "purchase", contactName: null,
      customerId: validCustomerId(order.customerId),
    });
  }
  for (const quote of quotes) {
    const eventDate = dateInMonth(quote.date, month);
    if (!eventDate || !quote.number) continue;
    const cached = cachedQuotes.get(quote.number);
    const historicalCustomerId = validCustomerId(quote.customerId);
    const customerId = historicalCustomerId ?? cached?.customerId ?? null;
    const phone = cached?.phone ?? normalizarTelefone(quote.phone);
    // Uma cotação movida para outro cadastro entre dois espelhos não deve herdar
    // o telefone do cliente antigo.
    const compatible = !historicalCustomerId || !cached?.customerId || historicalCustomerId === cached.customerId;
    cachedQuotes.delete(quote.number);
    events.push({
      ...quote, number: quote.number, eventDate, customerId, kind: "quote",
      phone: compatible ? phone : normalizarTelefone(quote.phone),
      contactName: compatible ? cached?.contactName ?? null : null,
    });
  }
  events.push(...cachedQuotes.values());

  const cachedById = new Map(customerCache.map(customer => [customer.id, customer]));
  const idsByName = new Map<string, Set<number>>();
  const idsByNameAndPhone = new Map<string, Set<number>>();
  const index = (names: (string | null)[], phone: string | null, id: number) => {
    for (const name of names) {
      const nameKey = normalizeEmpresaKey(name ?? "");
      if (!nameKey) continue;
      addIdentity(idsByName, nameKey, id);
      if (phone) addIdentity(idsByNameAndPhone, `${nameKey}:${phone}`, id);
    }
  };
  for (const customer of customerCache) {
    index([customer.fantasyName, customer.legalName], normalizarTelefone(customer.phone), customer.id);
  }
  for (const event of events) {
    if (event.customerId) index([event.company], normalizarTelefone(event.phone), event.customerId);
  }

  // Seleciona a compra mais recente no mês ou, se não houver compra, a cotação
  // mais recente. As outras linhas só ajudam a resolver identidade e contato.
  events.sort((a, b) => Number(b.kind === "purchase") - Number(a.kind === "purchase")
    || b.eventDate.localeCompare(a.eventDate) || b.number.localeCompare(a.number, undefined, { numeric: true }));
  const result = new Map<string, ReferralCustomer>();
  const sellerKeysByName = new Map<string, string>();
  for (const event of events) {
    const company = clean(event.company);
    const nameKey = normalizeEmpresaKey(company ?? "");
    const eventPhone = normalizarTelefone(event.phone);
    const withPhone = eventPhone ? `${nameKey}:${eventPhone}` : null;
    const idsForName = idsByName.get(nameKey);
    const matchedId = event.customerId ?? (withPhone ? onlyId(idsByNameAndPhone.get(withPhone)) : null) ?? onlyId(idsForName);
    const ambiguous = (idsForName?.size ?? 0) > 1;
    const cache = matchedId ? cachedById.get(matchedId) : undefined;
    const displayName = clean(cache?.fantasyName) ?? clean(cache?.legalName) ?? company;
    if (!displayName || (!nameKey && !matchedId)) continue;

    const fallback = `company:${nameKey}`;
    const distinctFallback = withPhone ? `company:${withPhone}` : `${event.kind}:${event.number}`;
    const key = matchedId ? `mubisys:${matchedId}` : ambiguous ? distinctFallback : fallback;
    if (includeLastSeller && nameKey && !ambiguous) sellerKeysByName.set(nameKey, key);
    const aliases = new Set<string>();
    if (matchedId && nameKey && !ambiguous) aliases.add(fallback);
    if (matchedId && withPhone && onlyId(idsByNameAndPhone.get(withPhone)) === matchedId) aliases.add(distinctFallback);
    if (event.customerId) aliases.add(`${event.kind}:${event.number}`);

    const cachedPhone = normalizarTelefone(cache?.phone);
    // Se o espelho tem o cadastro, um telefone removido no MubiSys não pode
    // reaparecer na lista por causa da cópia antiga gravada numa venda.
    const phone = cache ? cachedPhone : eventPhone;
    const cachedName = cache && cachedPhone === normalizarTelefone(cache.contactPhone) && cachedPhone === phone
      ? clean(cache.contactName) : null;
    const contactName = cachedName ?? (phone === eventPhone ? clean(event.contactName) : null);
    const current = result.get(key);
    if (current) {
      current.aliases = [...new Set([...(current.aliases ?? []), ...aliases])];
      if (phone && !current.phone) {
        current.phone = phone;
        current.contactName = contactName;
      } else if (current.phone === phone) {
        current.contactName ??= contactName;
      }
      continue;
    }
    result.set(key, {
      key, aliases: [...aliases], company: displayName, contactName, phone, kind: event.kind, eventDate: event.eventDate,
      mubiCustomerId: matchedId, lastSeller: null,
      reference: { kind: event.kind, number: event.number, directCustomerId: event.customerId },
    });
  }

  const customers = groupReferralCustomers([...result.values(), ...savedCustomers]);
  if (includeLastSeller) {
    const groupedKeys = new Map(customers.flatMap(customer =>
      [customer.key, ...customer.aliases].map(key => [key, customer.key] as const),
    ));
    for (const [name, key] of sellerKeysByName) {
      sellerKeysByName.set(name, groupedKeys.get(key) ?? key);
    }
    // A razão social e o nome fantasia podem aparecer em documentos diferentes.
    // O histórico legado sem ID só entra quando o nome aponta para um cliente.
    for (const [name, ids] of idsByName) {
      const keys = new Set([...ids].map(id => groupedKeys.get(`mubisys:${id}`)));
      const key = keys.size === 1 ? keys.values().next().value : undefined;
      if (key) sellerKeysByName.set(name, key);
    }
    await lastSellers(db, customers, sellerKeysByName, recentSellerEvents.values());
  }
  return customers;
}

export class ReferralCustomerUnavailableError extends Error {}

export async function refreshReferralCustomer(customer: ReferralCustomer): Promise<ReferralCustomer> {
  const db = await getDb();
  if (!db) throw new Error("Banco de dados indisponível.");
  const reference = customer.reference;
  let id = reference ? reference.directCustomerId : customer.mubiCustomerId;
  if (id === null && reference) {
    const { kind, number } = reference;
    if (kind === "purchase") {
      const order = await buscarOSPorNumero(number);
      if (order && String(order.sequencial_ordem) === number) id = validCustomerId(order.cliente_id);
    } else {
      const quote = await buscarOrcamentoPorNumero(number);
      if (quote && String(quote.sequencial_orcamento) === number) id = validCustomerId(quote.cliente_id);
    }
  }
  if (id === null) throw new ReferralCustomerUnavailableError("Não foi possível confirmar o cadastro pelo registro de origem no MubiSys.");

  const data = await buscarClientePorId(id);
  if (!data || validCustomerId(data.id) !== id) {
    throw new ReferralCustomerUnavailableError("Cadastro do cliente não encontrado no MubiSys.");
  }

  const contact = selectReferralContact(data);
  const values = {
    nomeFantasia: clean(data.nome_fantasia)?.slice(0, 256) ?? null,
    razaoSocial: clean(data.razao_social)?.slice(0, 256) ?? null,
    telefone: contact.phone,
    referralContactName: contact.name,
    referralContactPhone: contact.phone,
    atualizadoEm: new Date(),
  };
  await db.transaction(async tx => {
    await tx.insert(mubisysClientesCache).values({ id, ...values }).onConflictDoUpdate({
      target: mubisysClientesCache.id, set: values,
    });
    if (!reference || reference.directCustomerId !== null) return;
    if (reference.kind === "purchase") {
      await tx.update(historicoOs).set({ clienteId: id })
        .where(and(eq(historicoOs.osNumero, reference.number), isNull(historicoOs.clienteId)));
    } else {
      await tx.update(historicoOrcamentos).set({ clienteId: id })
        .where(and(eq(historicoOrcamentos.orcNumero, reference.number), isNull(historicoOrcamentos.clienteId)));
    }
  });

  return {
    ...customer, company: values.nomeFantasia ?? values.razaoSocial ?? customer.company,
    mubiCustomerId: id, phone: contact.phone, contactName: contact.name,
  };
}
