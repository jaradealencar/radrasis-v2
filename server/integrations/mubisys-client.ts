/**
 * Cliente HTTP para a API MubiSys Open v1.0.0
 * Documentação: https://api.mubisys.com/api/documentation
 *
 * Autenticação: header Access-Token
 * Base URL: https://api.mubisys.com/api/{publicKey}/...
 */
import { ENV } from "../_core/env";

const BASE_URL = "https://api.mubisys.com/api";

/** Tela do orçamento no sistema web do MubiSys (o que o usuário abre no navegador, não a API).
 * `id` é o id INTERNO do orçamento na API (ex.: 34709), não o `sequencial_orcamento` exibido
 * (ex.: 28775) — validado em 19/09/2026 com o orçamento 28775 → item=34709. */
export function urlOrcamentoMubiSys(id: number): string {
  return `https://mubisys.com/index.php?modulo=NovosOrcamentos&item=${id}`;
}

/** URL da tela web da O.S.; usa o ID interno devolvido pela API do MubiSys. */
export function urlOrdemServicoMubiSys(id: number): string {
  return `https://mubisys.com/index.php?modulo=NovasOrdensdeServicos&item=${id}`;
}

// ─── Tipos da API MubiSys ────────────────────────────────────────────────────

export interface MubiSysOSItem {
  id: number;
  item?: string | null;
  modelo?: string | null;
  modelo_id?: number | string | null;
  modeloId?: number | string | null;
  id_modelo?: number | string | null;
  variacao?: string | null;
  variacao_id?: number | string | null;
  variacaoId?: number | string | null;
  id_variacao?: number | string | null;
  descricao?: string | null;
  quantidade?: number | string | null;
  unidade?: string | null;
  [campo: string]: unknown;
}

export interface MubiSysOS {
  id: number;
  empresa: string;
  cliente: string;
  cliente_id: number;
  cliente_cnpj_cpf: string;
  cliente_contato: Array<{
    id: number;
    nome_contato: string;
    celular: string;
    email: string;
    departamento: string;
    status: string;
  }>;
  cliente_endereco: Array<{
    cep: string;
    logradouro: string;
    numero: string;
    bairro: string;
    cidade: string;
    estado: string;
  }>;
  sequencial_ordem: number;
  numero_pedido_compra: string;
  status: string;
  status_financeiro: string;
  nome_trabalho: string;
  tipo: string;
  logistica: string;
  prazo: string;
  data_entrega: string | null;
  data_cadastro: string;
  data_aprovacao: string | null;
  data_faturamento: string | null;
  data_cancelamento: string | null;
  motivo_cancelamento: string | null;
  observacao_geral: string;
  observacao_producao: string;
  valor_total: number;
  valor_custo: number;
  valor_margem: number;
  processos_previstos: string;
  tempo_total_previsto: number;
  vendedor: string;
  atendente: string;
  itens: MubiSysOSItem[];
  imagens: string[];
}

export interface MubiSysListResponse<T> {
  pagination: {
    current_page: number;
    last_page: number;
    per_page: number;
    total: number;
  };
  data: T[];
}

/** Campos de contas a pagar/receber usados na conferência mensal de caixa. */
export interface MubiSysContaFinanceira {
  id: number;
  centro_custo?: string | null;
  tipo?: string | null;
  compoe_dre?: string | null;
  plano_contas?: string | null;
  data_pagamento?: string | null;
  valor_pagamento?: number | string | null;
  pagamentos?: Array<{
    data_pagamento?: string | null;
    data_credito?: string | null;
    valor?: number | string | null;
  }>;
}

export interface MubiSysOrcamento {
  id: number;
  sequencial_orcamento: number;
  cliente: string;
  cliente_id: number;
  status: string;
  nome_trabalho: string;
  data_cadastro: string;
  data_aprovacao: string | null;
  valor_total: number;
  /** Campos usados para recompor o valor comercial de orçamentos em aberto. */
  valor_custo?: number | string | null;
  valor_margem?: number | string | null;
  vendedor: string;
  itens?: Array<{
    item?: string | null;
    modelo?: string | null;
    variacao?: string | null;
    descricao?: string | null;
    quantidade?: number | null;
    valor_total?: number | null;
    [key: string]: unknown;
  }> | null;
}

export interface MubiSysCliente {
  id: number;
  razao_social: string;
  cnpj_cpf: string;
  [k: string]: unknown;
}

/** Modelo (variação) dentro de um produto — é a este id que a composição de
 *  matéria-prima se refere na tela do MubiSys (não ao id do produto). A API
 *  pública não expõe a composição em si, só este cadastro básico. */
export interface MubiSysProdutoModelo {
  id: number;
  nome: string;
  unidade_cobranca: string;
  status: string;
  variacoes?: MubiSysProdutoVariacao[];
  [k: string]: unknown;
}

/** Variação comercial do modelo, devolvida dentro de `modelos[]` pela API pública. */
export interface MubiSysProdutoVariacao {
  id: number;
  nome: string;
  descricao?: string;
  status?: string;
  padrao?: string | boolean;
  [k: string]: unknown;
}

export interface MubiSysProduto {
  id: number;
  categoria: string;
  nome: string;
  status: string;
  modelos: MubiSysProdutoModelo[];
  [k: string]: unknown;
}

/** GET /materia-prima — cada item já traz `valor_custo` (o que a empresa
 *  paga pela matéria-prima, controlado pelo MubiSys), `unidade_custo` e
 *  `unidade_movimentacao`. Não há vínculo aqui com quais produtos a usam. */
export interface MubiSysMateriaPrima {
  id: number;
  nome: string;
  categoria: string;
  tipo: string;
  unidade_custo: string;
  unidade_movimentacao: string;
  valor_custo: number;
  venda_direta?: number | string | boolean | null;
  valor_preco_final?: number | null;
  data_referencia: string;
  status: string;
  [k: string]: unknown;
}

// ─── Cliente HTTP ────────────────────────────────────────────────────────────

/** Erro de comunicação com o ERP. 404 NÃO produz erro — ver mubisysGetOrNull. */
export class MubiSysError extends Error {
  constructor(message: string, readonly status: number, readonly contexto?: string) {
    super(message);
    this.name = "MubiSysError";
  }
}

function obterAtrasoRetryAfter(response: Response): number | undefined {
  const valor = response.headers.get("retry-after")?.trim();
  if (!valor) return undefined;

  if (/^\d+(?:\.\d+)?$/.test(valor)) return Math.ceil(Number(valor) * 1000);
  const data = Date.parse(valor);
  return Number.isFinite(data) ? Math.max(0, data - Date.now()) : undefined;
}

function erroDeRedeRetentavel(erro: unknown): boolean {
  return erro instanceof TypeError || (erro instanceof Error && erro.name === "TimeoutError");
}

async function fetchMubiSysComRetry(url: string, token: string, timeoutMs: number): Promise<Response> {
  for (let tentativa = 0; ; tentativa++) {
    let response: Response;
    try {
      response = await fetch(url, {
        headers: { "Access-Token": token, Accept: "application/json" },
        signal: AbortSignal.timeout(timeoutMs),
      });
    } catch (erro) {
      if (!erroDeRedeRetentavel(erro) || tentativa >= 3) throw erro;
      const atraso = Math.min(2_000 * (tentativa + 1), 10_000);
      const variacao = Math.floor(Math.random() * 500);
      await new Promise((resolve) => setTimeout(resolve, atraso + variacao));
      continue;
    }
    const retentavel = [408, 425, 429, 500, 502, 503, 504].includes(response.status);
    if (!retentavel || tentativa >= 3) return response;

    const indicado = obterAtrasoRetryAfter(response);
    if (response.body) await response.body.cancel().catch(() => undefined);
    const atraso = Math.min(Math.max(indicado ?? 2_000 * (tentativa + 1), 1_000), 30_000);
    const variacao = Math.floor(Math.random() * 500);
    await new Promise((resolve) => setTimeout(resolve, atraso + variacao));
  }
}

/** Timeout padrão. A listagem de OS é lenta (~25 s/mês) — ver TIMEOUT_LISTA_MS. */
const TIMEOUT_PADRAO_MS = 30_000;

/** Consulta pontual (por número/id/cliente): rápida, ~0,2–1 s medidos. */
export const TIMEOUT_PONTUAL_MS = 10_000;
/** Listagem paginada: ~25 s por mês de janela, medido em 17/08/2026. */
export const TIMEOUT_LISTA_MS = 45_000;

/** O histórico importado pelo sistema começa em 01/01/2000. */
const DATA_MINIMA_HISTORICO_IMPORTADO = "2000-01-01";

// O MubiSys degrada quando recebe consultas simultâneas. Uma fila por processo
// cobre os schedulers, as páginas e as consultas pontuais que usam este cliente.
let filaRequisicoesMubiSys: Promise<void> = Promise.resolve();

async function executarNaFilaMubiSys<T>(operacao: () => Promise<T>): Promise<T> {
  const anterior = filaRequisicoesMubiSys;
  let liberar!: () => void;
  filaRequisicoesMubiSys = new Promise<void>((resolve) => {
    liberar = resolve;
  });
  await anterior;
  try {
    return await operacao();
  } finally {
    liberar();
  }
}

async function mubisysGet<T>(
  path: string,
  params?: Record<string, string>,
  opts?: { timeoutMs?: number },
): Promise<T> {
  const resultado = await mubisysGetOrNull<T>(path, params, opts);
  if (resultado === null) {
    throw new MubiSysError(`MubiSys: recurso não encontrado (${path})`, 404);
  }
  return resultado;
}

/** Igual a mubisysGet, mas devolve null em 404 em vez de lançar. */
async function mubisysGetOrNull<T>(
  path: string,
  params?: Record<string, string>,
  opts?: { timeoutMs?: number },
): Promise<T | null> {
  const token = ENV.MUBISYS_ACCESS_TOKEN;
  const publicKey = ENV.MUBISYS_PUBLIC_KEY;
  if (!token || !publicKey) {
    throw new MubiSysError(
      "Credenciais MubiSys não configuradas (MUBISYS_ACCESS_TOKEN e MUBISYS_PUBLIC_KEY)",
      0,
    );
  }

  const url = new URL(`${BASE_URL}/${publicKey}/${path}`);
  if (params) {
    Object.entries(params).forEach(([k, v]) => url.searchParams.set(k, v));
  }

  return executarNaFilaMubiSys(async () => {
    let response: Response;
    try {
      response = await fetchMubiSysComRetry(url.toString(), token, opts?.timeoutMs ?? TIMEOUT_PADRAO_MS);
    } catch (erro: any) {
      // AbortSignal.timeout() lança TimeoutError; falha de rede lança TypeError.
      throw new MubiSysError(`MubiSys inacessível (${erro?.name ?? "erro"}): ${path}`, 0);
    }

    // 404 = "não existe" ou "janela sem resultado". É resposta válida, não falha.
    if (response.status === 404) {
      if (response.body) await response.body.cancel().catch(() => undefined);
      return null;
    }

    // ⚠️ A API responde 201 em listagens e 200 em /cliente/{id}. Testar por
    // faixa, nunca por igualdade — ver docs/integracao-mubisys.md §1.
    if (response.status < 200 || response.status >= 300) {
      const body = await response.text().catch(() => "");
      const parametrosSeguros = new Set(["status", "filtrodata", "datainicial", "datafinal", "page", "per_page"]);
      const consulta = Object.entries(params ?? {})
        .filter(([nome]) => parametrosSeguros.has(nome))
        .map(([nome, valor]) => `${nome}=${valor}`)
        .join("&");
      throw new MubiSysError(
        `MubiSys API error ${response.status}: ${body.slice(0, 200)}`,
        response.status,
        consulta ? `${path}?${consulta}` : path,
      );
    }

    return (await response.json()) as T;
  });
}

/**
 * A API do MubiSys corta `datainicial`/`datafinal` de um jeito que perde
 * registros perto da borda do primeiro dia do período (155 vs 160 OS
 * aprovadas em um mês, medido em 01/09/2026 contra o painel web — ver
 * docs/integracao-mubisys.md §1 "datainicial/datafinal cortam a borda").
 * Contorno: pedir a API com 1 dia de folga em cada ponta e refiltrar aqui
 * pelo campo de data real (sem timezone, ex. "2026-08-03 08:38:30"),
 * comparando só a parte "YYYY-MM-DD" contra a janela pedida originalmente.
 */
function ajustarDias(dataISO: string, dias: number): string {
  const [ano, mes, dia] = dataISO.split("-").map(Number);
  const d = new Date(Date.UTC(ano, mes - 1, dia));
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

function refiltrarPorJanela<T>(
  itens: T[],
  campo: keyof T,
  datainicial: string,
  datafinal: string,
): T[] {
  return itens.filter((item) => {
    const valor = item[campo] as unknown as string | null;
    const dia = valor?.slice(0, 10);
    return !!dia && dia >= datainicial && dia <= datafinal;
  });
}

/** Percorre todas as páginas de um endpoint de lista do ERP. */
async function listarTudo<T>(
  path: string,
  params: Record<string, string>,
  opts?: { timeoutMs?: number; maxPaginas?: number; perPage?: number },
): Promise<{ itens: T[]; completo: boolean }> {
  const maxPaginas = opts?.maxPaginas ?? 50;
  const perPage = opts?.perPage ?? 500;
  const itens: T[] = [];
  let pagina = 1;

  while (pagina <= maxPaginas) {
    const resp = await mubisysGetOrNull<MubiSysListResponse<T>>(
      path,
      { ...params, page: String(pagina), per_page: String(perPage) },
      opts,
    );
    // 404 na primeira página = janela sem resultado. Não é erro.
    if (!resp) return { itens, completo: true };

    itens.push(...resp.data);
    const ultima = resp.pagination?.last_page ?? 1;
    if (pagina >= ultima || resp.data.length === 0) return { itens, completo: true };
    pagina++;
  }

  // Estourou o teto de páginas: o chamador precisa saber que os dados estão
  // incompletos (não gravar em cache persistente nesse caso).
  return { itens, completo: false };
}

/**
 * Busca lançamentos de caixa do MubiSys no período, incluindo baixas parciais.
 * `data_pagamento` do lançamento pode não coincidir com as datas dos eventos
 * em `pagamentos`; o chamador deve somar os eventos pela data individual.
 */
export async function listarContasFinanceirasMubiSys(opts: {
  recurso: "contas-pagar" | "contas-receber";
  datainicial: string;
  datafinal: string;
}): Promise<{ itens: MubiSysContaFinanceira[]; completo: boolean }> {
  const { itens, completo } = await listarTudo<MubiSysContaFinanceira>(
    opts.recurso,
    {
      status: "TODOS",
      filtrodata: "PAGAMENTO",
      datainicial: ajustarDias(opts.datainicial, -1),
      datafinal: ajustarDias(opts.datafinal, 1),
    },
    { timeoutMs: TIMEOUT_LISTA_MS },
  );

  const dataDentroDaJanela = (valor: string | null | undefined) => {
    const dia = valor?.slice(0, 10);
    return !!dia && dia >= opts.datainicial && dia <= opts.datafinal;
  };

  return {
    // A data do título pode refletir a última baixa; preserve-o se uma parcela
    // individual tiver sido paga dentro do mês consultado.
    itens: itens.filter(linha =>
      dataDentroDaJanela(linha.data_pagamento)
      || linha.pagamentos?.some(pagamento => dataDentroDaJanela(pagamento.data_pagamento)),
    ),
    completo,
  };
}

// ─── Ordens de Serviço ───────────────────────────────────────────────────────

export type OSStatus =
  | "TODOS"
  | "PENDENTE"
  | "PRODUCAO"
  | "CANCELADO"
  | "CONCLUIDO"
  | "PAUSADO"
  | "ENTREGUE";

export type OSFiltroDatas =
  | "CADASTRO"
  | "PREV_ENTREGA"
  | "APROVACAO"
  | "ENTREGA"
  | "FATURAMENTO"
  | "CANCELAMENTO";

/** Campo de data em MubiSysOS correspondente a cada valor de `filtrodata`.
 *  `PREV_ENTREGA` não tem entrada: `prazo` é texto livre ("02 dias úteis"),
 *  não há data para refiltrar — esse modo não recebe o contorno de borda. */
const CAMPO_DATA_OS: Partial<Record<OSFiltroDatas, keyof MubiSysOS>> = {
  CADASTRO: "data_cadastro",
  APROVACAO: "data_aprovacao",
  ENTREGA: "data_entrega",
  FATURAMENTO: "data_faturamento",
  CANCELAMENTO: "data_cancelamento",
};

export async function listarOSMubiSys(opts: {
  status?: OSStatus;
  filtrodata?: OSFiltroDatas;
  datainicial: string;
  datafinal: string;
}): Promise<{ itens: MubiSysOS[]; completo: boolean }> {
  const filtrodata = opts.filtrodata ?? "CADASTRO";
  const campo = CAMPO_DATA_OS[filtrodata];
  const dataInicialComMargem = campo ? ajustarDias(opts.datainicial, -1) : opts.datainicial;
  const datainicialBusca = campo && dataInicialComMargem < DATA_MINIMA_HISTORICO_IMPORTADO
    ? DATA_MINIMA_HISTORICO_IMPORTADO
    : dataInicialComMargem;

  const { itens, completo } = await listarTudo<MubiSysOS>(
    "ordem-servico",
    {
      status: opts.status ?? "TODOS",
      filtrodata,
      datainicial: datainicialBusca,
      datafinal: campo ? ajustarDias(opts.datafinal, 1) : opts.datafinal,
    },
    { timeoutMs: TIMEOUT_LISTA_MS },
  );

  if (!campo) return { itens, completo };
  return { itens: refiltrarPorJanela(itens, campo, opts.datainicial, opts.datafinal), completo };
}

export async function buscarOSPorId(id: number): Promise<MubiSysOS | null> {
  return mubisysGetOrNull<MubiSysOS>(`ordem-servico/${id}`, undefined, {
    timeoutMs: TIMEOUT_PONTUAL_MS,
  });
}

/**
 * Busca uma OS pelo número visível (sequencial_ordem).
 * Endpoint não documentado na coleção Postman, mas em produção e rápido
 * (~0,2 s). Devolve null quando a OS não existe (404).
 */
export async function buscarOSPorNumero(numero: string): Promise<MubiSysOS | null> {
  return mubisysGetOrNull<MubiSysOS>(
    `ordem-servico/numero/${encodeURIComponent(numero)}`,
    undefined,
    { timeoutMs: TIMEOUT_PONTUAL_MS },
  );
}

// ─── Orçamentos ──────────────────────────────────────────────────────────────

export async function listarOrcamentosMubiSys(opts: {
  status?: "TODOS" | "ABERTO" | "CANCELADO" | "APROVADO";
  datainicial: string;
  datafinal: string;
  /** Itens por página. Padrão 200 — ver nota abaixo sobre degradação não-linear com per_page maior. */
  perPage?: number;
}): Promise<{ itens: MubiSysOrcamento[]; completo: boolean }> {
  const { itens, completo } = await listarTudo<MubiSysOrcamento>(
    "orcamento",
    {
      status: opts.status ?? "TODOS",
      filtrodata: "CADASTRO",
      datainicial: ajustarDias(opts.datainicial, -1),
      datafinal: ajustarDias(opts.datafinal, 1),
    },
    // per_page=500 (padrão de listarTudo) estoura TIMEOUT_LISTA_MS em janelas de
    // mês cheio (~800 orçamentos) — medido em 17/08/2026. 200 reduz o payload por
    // página o bastante para caber no orçamento de tempo sem precisar de retry.
    // Medido em 12/09/2026: o tempo por página NÃO escala linear com per_page — com
    // per_page=200 a API degrada a cada página (21s, 24s, >45s/timeout na 3ª), enquanto
    // per_page=50 fica estável em ~3,5-4,7s por página. Chamadores sensíveis a esse
    // limite (ex.: CRM) devem passar um perPage menor.
    { timeoutMs: TIMEOUT_LISTA_MS, perPage: opts.perPage ?? 200 },
  );
  return {
    itens: refiltrarPorJanela(itens, "data_cadastro", opts.datainicial, opts.datafinal),
    completo,
  };
}

/**
 * Busca um orçamento pelo número visível (`sequencial_orcamento`, ex.: 28775) — ~1 s por
 * chamada, medido em 19/09/2026. Devolve o orçamento completo, com `id` interno (para o
 * link do MubiSys) e `cliente_contato` (telefone). Devolve null se não existir (404).
 *
 * ⚠️ Use SEMPRE o caminho `/numero/`: `GET /orcamento/28775` interpreta o valor como id
 * INTERNO e devolve OUTRO orçamento (o de id 28775, que tem sequencial 24827). Por isso
 * o chamador deve conferir que `sequencial_orcamento` volta igual ao número pedido.
 */
export async function buscarOrcamentoPorNumero(numero: string): Promise<MubiSysOrcamento | null> {
  return mubisysGetOrNull<MubiSysOrcamento>(
    `orcamento/numero/${encodeURIComponent(numero)}`,
    undefined,
    { timeoutMs: TIMEOUT_PONTUAL_MS },
  );
}

// ─── Clientes ────────────────────────────────────────────────────────────────

/** GET /cliente/{id} — responde 200 (não 201). Use SEMPRE o `cliente_id` da
 *  OS, nunca o id de `cliente_endereco[0]`: são tabelas diferentes e a API
 *  aceita os dois, devolvendo clientes distintos (ver achado A1). */
export async function buscarClientePorId(clienteId: number): Promise<MubiSysCliente | null> {
  return mubisysGetOrNull<MubiSysCliente>(`cliente/${clienteId}`, undefined, {
    timeoutMs: TIMEOUT_PONTUAL_MS,
  });
}

/** GET /produto — o parâmetro `search` da API é ignorado (verificado); filtre
 *  em memória no chamador. */
export async function listarProdutos(): Promise<MubiSysProduto[]> {
  const { itens } = await listarTudo<MubiSysProduto>("produto", {}, { timeoutMs: TIMEOUT_PONTUAL_MS });
  return itens;
}

/** GET /materia-prima — mesmo padrão de listarProdutos (sem busca por texto
 *  na API, filtrar em memória no chamador). ~350 itens medido em 28/09/2026,
 *  cabe numa página só (per_page alto) sem precisar de listarTudo paginado. */
export async function listarMateriasPrimas(): Promise<MubiSysMateriaPrima[]> {
  const { itens } = await listarTudo<MubiSysMateriaPrima>(
    "materia-prima",
    {},
    { timeoutMs: TIMEOUT_PONTUAL_MS, perPage: 1000 },
  );
  return itens;
}

// ─── Token: aviso de expiração ───────────────────────────────────────────────

/** Decodifica o `exp` (epoch em segundos) do JWT em MUBISYS_ACCESS_TOKEN, sem
 *  validar assinatura — só para diagnóstico, não para autenticação. */
function decodificarExpToken(): number | undefined {
  const token = ENV.MUBISYS_ACCESS_TOKEN;
  if (!token) return undefined;
  try {
    const payload = JSON.parse(Buffer.from(token.split(".")[1], "base64").toString());
    return typeof payload?.exp === "number" ? payload.exp : undefined;
  } catch {
    // Token não-JWT ou formato inesperado: não é motivo para derrubar nada.
    return undefined;
  }
}

function expDoToken(): string | undefined {
  const exp = decodificarExpToken();
  return exp ? new Date(exp * 1000).toISOString() : undefined;
}

/** Avisa se o token está vencido. A API hoje não valida `exp` — se um dia
 *  validar, toda a integração cai de uma vez e este log é a única pista. */
function avisarSeTokenVencido(): void {
  const exp = decodificarExpToken();
  if (exp && exp * 1000 < Date.now()) {
    console.warn(
      `⚠️ [MubiSys] Token com exp vencido em ${new Date(exp * 1000).toISOString()}. ` +
        `A API ainda aceita, mas isso pode mudar sem aviso — renove no painel do ERP.`,
    );
  }
}
avisarSeTokenVencido();

// ─── Verificar conectividade ─────────────────────────────────────────────────

/**
 * Health check barato: uma consulta pontual (`buscarClientePorId`), não a
 * listagem de OS (~25 s/mês). 404 conta como saudável — a autenticação
 * funcionou, só o cliente 1 não existe. Só falha de rede/timeout ou erro de
 * autorização (`MubiSysError`) marca `ok: false`.
 */
export async function verificarConexaoMubiSys(): Promise<{
  ok: boolean;
  tokenExpiradoEm?: string;
  latenciaMs?: number;
  erro?: string;
}> {
  const inicio = Date.now();
  try {
    await buscarClientePorId(1);
    return { ok: true, latenciaMs: Date.now() - inicio, tokenExpiradoEm: expDoToken() };
  } catch (erro: any) {
    return { ok: false, latenciaMs: Date.now() - inicio, erro: erro?.message, tokenExpiradoEm: expDoToken() };
  }
}

export interface MubiSysClientePagina {
  pagination: { current_page: number; last_page: number; per_page: number; total: number };
  data: Array<Record<string, any>>;
}

/** GET /cliente?page=N — 100 por página, ~1s cada (5,5 mil clientes = 56 páginas). */
export async function listarClientesPagina(pagina: number): Promise<MubiSysClientePagina> {
  const r = await mubisysGetOrNull<MubiSysClientePagina>("cliente", { page: String(pagina) }, { timeoutMs: TIMEOUT_PONTUAL_MS * 2 });
  return r ?? { pagination: { current_page: pagina, last_page: pagina, per_page: 100, total: 0 }, data: [] };
}
