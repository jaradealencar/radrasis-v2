/**
 * Espelho local do cadastro de clientes do MubiSys (`mubisys_clientes_cache`).
 *
 * Por que existe: `historico_os.telefone` só foi gravado a partir de 21/09/2026 e `historico_orcamentos` nunca teve
 * telefone, mas o cadastro de clientes tem o número de quase todos. A listagem paginada da API (100 por página, ~1s)
 * traz a base inteira em ~1 minuto — bem mais barato que uma consulta por cliente. O espelho guarda telefone e dados
 * cadastrais usados pelo Guia; as campanhas completam o telefone em memória a partir daqui (ver `carregarContextoErp`),
 * sem alterar o histórico.
 *
 * A sincronização é retomável e idempotente: cada chamada processa até `maxPaginas` páginas e devolve a próxima, para
 * caber no limite de tempo do servidor. Falha de API numa página lança erro (não grava página parcial como completa).
 */
import { count, isNotNull, min, sql } from "drizzle-orm";
import { getDb } from "../db/db";
import { mubisysClientesCache } from "../../drizzle/schema";
import { listarClientesPagina } from "../integrations/mubisys-client";
import { normalizarTelefone } from "../../shared/campanhas-whatsapp";
import { normalizeEmpresaKey } from "../services/probabilidadeCompra";

export const MAX_PAGINAS_POR_LOTE = 20;
/** Orçamento de tempo de um lote: para antes dos 60s da Vercel (retentativas de 429 podem alongar as páginas). */
export const ORCAMENTO_LOTE_MS = 40_000;
/** Depois disso o espelho é considerado velho e a tela o atualiza sozinha. */
export const CACHE_CLIENTES_VALIDADE_HORAS = 24;

/** Melhor número de WhatsApp do cadastro: celular de contato ativo, depois os telefones do cliente e, por último,
 * qualquer contato. Só vale número que `normalizarTelefone` aceita; devolve já normalizado (ou null). */
export function escolherTelefoneCliente(cliente: any): string | null {
  const contatos: any[] = Array.isArray(cliente?.contatos) ? cliente.contatos : [];
  const ativo = (c: any) => String(c?.status ?? "").toLowerCase() !== "inativo";
  const candidatos = [
    ...contatos.filter(ativo).map(c => c?.celular),
    cliente?.telefone_pri,
    cliente?.telefone_sec,
    ...contatos.filter(ativo).map(c => c?.telefone),
    ...contatos.filter(c => !ativo(c)).map(c => c?.celular),
  ];
  for (const bruto of candidatos) {
    const n = normalizarTelefone(bruto);
    if (n) return n;
  }
  return null;
}

function textoCadastro(valor: unknown, limite: number): string | null {
  if (typeof valor !== "string" && typeof valor !== "number") return null;
  const texto = String(valor).trim();
  return texto ? texto.slice(0, limite) : null;
}

function primeiroTextoCadastro(limite: number, ...valores: unknown[]): string | null {
  for (const valor of valores) {
    const texto = textoCadastro(valor, limite);
    if (texto) return texto;
  }
  return null;
}

function contatosCliente(cliente: any): any[] {
  if (Array.isArray(cliente?.contatos)) return cliente.contatos;
  if (Array.isArray(cliente?.cliente_contato)) return cliente.cliente_contato;
  return [];
}

function primeiroEnderecoCliente(cliente: any): any {
  const bruto = cliente?.cliente_endereco
    ?? cliente?.enderecos
    ?? cliente?.endereco_principal
    ?? cliente?.endereco;
  const enderecos = Array.isArray(bruto) ? bruto : bruto == null ? [] : [bruto];
  return enderecos.find(endereco => endereco && typeof endereco === "object" && [
    endereco.logradouro, endereco.endereco, endereco.rua, endereco.cep, endereco.cidade, endereco.estado, endereco.uf,
  ].some(valor => textoCadastro(valor, 256))) ?? enderecos[0] ?? null;
}

/** Campos cadastrais disponibilizados pelo registro do cliente no MubiSys. */
export function extrairDadosCadastraisCliente(cliente: any): {
  cnpjCpf: string | null;
  email: string | null;
  logradouro: string | null;
  numero: string | null;
  complemento: string | null;
  bairro: string | null;
  cep: string | null;
  cidade: string | null;
  estado: string | null;
} {
  const contatos = contatosCliente(cliente);
  const contatoAtivo = contatos.find(contato => String(contato?.status ?? "").toLowerCase() !== "inativo" && contato?.email);
  const endereco = primeiroEnderecoCliente(cliente);
  const logradouro = typeof endereco === "string"
    ? endereco
    : primeiroTextoCadastro(256, endereco?.logradouro, endereco?.endereco, endereco?.rua, cliente?.logradouro, cliente?.endereco);
  const estado = primeiroTextoCadastro(2, endereco?.estado, endereco?.uf, cliente?.estado, cliente?.uf)?.toUpperCase() ?? null;

  return {
    cnpjCpf: primeiroTextoCadastro(32, cliente?.cnpj_cpf, cliente?.cliente_cnpj_cpf, cliente?.cnpj, cliente?.cpf_cnpj),
    email: primeiroTextoCadastro(320, cliente?.email, cliente?.email_pri, contatoAtivo?.email, contatos.find(contato => contato?.email)?.email),
    logradouro: textoCadastro(logradouro, 256),
    numero: primeiroTextoCadastro(64, endereco?.numero, endereco?.numero_endereco, cliente?.numero_endereco, cliente?.endereco_numero),
    complemento: primeiroTextoCadastro(256, endereco?.complemento, cliente?.complemento),
    bairro: primeiroTextoCadastro(128, endereco?.bairro, cliente?.bairro),
    cep: primeiroTextoCadastro(16, endereco?.cep, cliente?.cep),
    cidade: primeiroTextoCadastro(128, endereco?.cidade, cliente?.cidade),
    estado,
  };
}

export interface LoteClientes {
  paginaInicial: number; paginasProcessadas: number; ultimaPagina: number;
  /** `null` quando a base inteira foi lida. */
  proximaPagina: number | null; clientes: number; comTelefone: number;
}

export async function sincronizarClientesLote(paginaInicial = 1, maxPaginas = MAX_PAGINAS_POR_LOTE): Promise<LoteClientes> {
  if (!Number.isInteger(paginaInicial) || paginaInicial < 1) throw new Error("A página inicial deve ser um inteiro positivo.");
  const db = await getDb();
  if (!db) throw new Error("Banco de dados indisponível para sincronizar clientes.");

  const inicio = Date.now();
  let pagina = paginaInicial, ultimaPagina = paginaInicial, clientes = 0, comTelefone = 0, processadas = 0;
  while (processadas < maxPaginas && pagina <= ultimaPagina && Date.now() - inicio < ORCAMENTO_LOTE_MS) {
    let resposta;
    try {
      resposta = await listarClientesPagina(pagina);
    } catch (erro) {
      const detalhe = erro instanceof Error ? erro.message : String(erro);
      console.error(`[CLIENTES-MUBISYS] página ${pagina}:`, erro);
      throw new Error(`Falha ao ler a página ${pagina} do cadastro de clientes do MubiSys: ${detalhe}`);
    }
    ultimaPagina = resposta.pagination?.last_page ?? pagina;
    const linhas = resposta.data
      .filter(c => Number.isInteger(c?.id) && c.id > 0)
      .map(c => ({
        id: c.id as number,
        nomeFantasia: textoCadastro(c.nome_fantasia, 256),
        razaoSocial: textoCadastro(c.razao_social, 256),
        telefone: escolherTelefoneCliente(c),
        ...extrairDadosCadastraisCliente(c),
      }));
    if (linhas.length > 0) {
      await db.insert(mubisysClientesCache).values(linhas).onConflictDoUpdate({
        target: mubisysClientesCache.id,
        set: {
          nomeFantasia: sql`coalesce(excluded.nome_fantasia, ${mubisysClientesCache.nomeFantasia})`,
          razaoSocial: sql`coalesce(excluded.razao_social, ${mubisysClientesCache.razaoSocial})`,
          telefone: sql`excluded.telefone`, atualizadoEm: sql`now()`,
          cnpjCpf: sql`coalesce(excluded.cnpj_cpf, ${mubisysClientesCache.cnpjCpf})`,
          email: sql`coalesce(excluded.email, ${mubisysClientesCache.email})`,
          logradouro: sql`coalesce(excluded.logradouro, ${mubisysClientesCache.logradouro})`,
          numero: sql`coalesce(excluded.numero, ${mubisysClientesCache.numero})`,
          complemento: sql`coalesce(excluded.complemento, ${mubisysClientesCache.complemento})`,
          bairro: sql`coalesce(excluded.bairro, ${mubisysClientesCache.bairro})`,
          cep: sql`coalesce(excluded.cep, ${mubisysClientesCache.cep})`,
          cidade: sql`coalesce(excluded.cidade, ${mubisysClientesCache.cidade})`,
          estado: sql`coalesce(excluded.estado, ${mubisysClientesCache.estado})`,
        },
      });
    }
    clientes += linhas.length;
    comTelefone += linhas.filter(l => l.telefone).length;
    processadas++;
    pagina++;
  }
  return { paginaInicial, paginasProcessadas: processadas, ultimaPagina, proximaPagina: pagina <= ultimaPagina ? pagina : null, clientes, comTelefone };
}

export interface StatusCacheClientes { total: number; comTelefone: number; atualizadoEm: Date | null; obsoleto: boolean }

export async function statusCacheClientes(agora: Date = new Date()): Promise<StatusCacheClientes> {
  const db = await getDb();
  if (!db) throw new Error("Banco de dados indisponível.");
  const [r] = await db.select({
    total: count(), comTelefone: count(mubisysClientesCache.telefone), ultima: min(mubisysClientesCache.atualizadoEm),
  }).from(mubisysClientesCache);
  const atualizadoEm = r?.ultima ? new Date(r.ultima) : null;
  const idadeH = atualizadoEm ? (agora.getTime() - atualizadoEm.getTime()) / 3_600_000 : Infinity;
  const total = Number(r?.total ?? 0);
  // Cache parcial recente (varredura interrompida) não é "velho" pela data: compara com o total que a API informa.
  let incompleto = false;
  if (idadeH <= CACHE_CLIENTES_VALIDADE_HORAS) {
    try { incompleto = total < ((await listarClientesPagina(1)).pagination?.total ?? 0); } catch { /* sem API: confia na data */ }
  }
  return { total, comTelefone: Number(r?.comTelefone ?? 0), atualizadoEm, obsoleto: idadeH > CACHE_CLIENTES_VALIDADE_HORAS || incompleto };
}

export interface TelefonesClientes { porId: Map<number, string>; porNome: Map<string, string> }

/** Telefones do espelho indexados por id do cliente e por nome normalizado (fantasia e razão social). Nome repetido
 * entre clientes diferentes: vale o de menor id, de forma determinística. */
export async function carregarTelefonesClientes(): Promise<TelefonesClientes> {
  const db = await getDb();
  if (!db) throw new Error("Banco de dados indisponível.");
  const rows = await db.select({
    id: mubisysClientesCache.id, nomeFantasia: mubisysClientesCache.nomeFantasia,
    razaoSocial: mubisysClientesCache.razaoSocial, telefone: mubisysClientesCache.telefone,
  }).from(mubisysClientesCache).where(isNotNull(mubisysClientesCache.telefone)).orderBy(mubisysClientesCache.id);
  return indexarTelefonesClientes(rows);
}

export function indexarTelefonesClientes(
  rows: Array<{ id: number; nomeFantasia: string | null; razaoSocial: string | null; telefone: string | null }>,
): TelefonesClientes {
  const porId = new Map<number, string>(), porNome = new Map<string, string>();
  for (const r of rows) {
    if (!r.telefone) continue;
    porId.set(r.id, r.telefone);
    for (const nome of [r.nomeFantasia, r.razaoSocial]) {
      const chave = normalizeEmpresaKey(nome ?? "");
      if (chave && !porNome.has(chave)) porNome.set(chave, r.telefone);
    }
  }
  return { porId, porNome };
}

/** Preenche (em memória) o telefone que falta: por id do cliente quando a linha o traz, senão pelo nome da empresa.
 * Nunca sobrescreve um telefone já gravado. Devolve quantas linhas foram completadas. */
export function completarTelefonesPeloCadastro<T extends { empresa: string | null; telefone: string | null; clienteId?: number | null }>(
  linhas: T[], cadastro: TelefonesClientes,
): number {
  let completadas = 0;
  for (const l of linhas) {
    if (l.telefone && l.telefone.trim()) continue;
    const doCadastro = (l.clienteId != null ? cadastro.porId.get(l.clienteId) : undefined)
      ?? cadastro.porNome.get(normalizeEmpresaKey(l.empresa ?? ""));
    if (doCadastro) { l.telefone = doCadastro; completadas++; }
  }
  return completadas;
}
