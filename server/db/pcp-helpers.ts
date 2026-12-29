import { and, asc, eq, gte, gt, lte, desc, inArray, isNull, isNotNull, ne, or } from "drizzle-orm";
import { getDb as getApplicationDb } from "./db";
import { safeErrorType } from "./db-connection";
import {
  producaoOrdens,
  producaoSetores,
  producaoAlertas,
  producaoHistoricoAltracoes,
  producaoCapacidadesSetor,
  pcpProcessos,
  pcpProcessosPrecificacao,
  estudioCotacaoSnapshots,
  composicoesVariacoes,
  materiasPrimas,
  mubisysVariacoes,
  feriados,
  motivosAtraso,
  erpOsCache,
  estudioConfiguracoes,
  InsertProducaoOrdem,
  InsertProducaoSetor,
  InsertProducaoAlerta,
  InsertProducaoHistoricoAlteracao,
  ProducaoOrdem,
  ProducaoSetor,
  PcpProcesso,
} from "../../drizzle/schema";
import { ESTUDIO_CONFIGURACAO_ID } from "../services/estudioConfigCompartilhada";
import {
  lerRegistroPrecificacaoCompartilhada,
  listarColaboradoresAtivosPrecificacao,
} from "../services/precificacaoCompartilhada";

async function getDb() {
  const db = await getApplicationDb();
  if (!db) throw new Error("DATABASE_URL not set");
  return db;
}

// ─── Feriados (Cálculo de Dias Úteis) ────────────────────────────────────────

export async function listarProcessosPcp(): Promise<Array<PcpProcesso & { vinculos: Array<{
  precificacaoCentro: string;
  precificacaoProcesso: string;
  sequencia: number;
}> }>> {
  const db = await getDb();
  const [processos, vinculos] = await Promise.all([
    db.select().from(pcpProcessos).orderBy(asc(pcpProcessos.sequencia), asc(pcpProcessos.id)),
    db.select({
      pcpProcessoId: pcpProcessosPrecificacao.pcpProcessoId,
      precificacaoCentro: pcpProcessosPrecificacao.precificacaoCentro,
      precificacaoProcesso: pcpProcessosPrecificacao.precificacaoProcesso,
      sequencia: pcpProcessosPrecificacao.sequencia,
    }).from(pcpProcessosPrecificacao).orderBy(asc(pcpProcessosPrecificacao.sequencia), asc(pcpProcessosPrecificacao.id)),
  ]);
  const porProcesso = new Map<number, typeof vinculos>();
  for (const vinculo of vinculos) {
    porProcesso.set(vinculo.pcpProcessoId, [...(porProcesso.get(vinculo.pcpProcessoId) ?? []), vinculo]);
  }
  return processos.map(processo => ({
    ...processo,
    vinculos: (porProcesso.get(processo.id) ?? []).map(({ precificacaoCentro, precificacaoProcesso, sequencia }) => ({
      precificacaoCentro,
      precificacaoProcesso,
      sequencia,
    })),
  }));
}

function normalizarNomeProcessoPcp(nome: string): string {
  return nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .trim()
    .replace(/\s+/g, " ");
}

export async function criarProcessoPcp(nomeRecebido: string, criadoPor: string): Promise<PcpProcesso> {
  const db = await getDb();
  const nome = nomeRecebido.trim().replace(/\s+/g, " ");
  const existentes = await db.select().from(pcpProcessos);
  const normalizado = normalizarNomeProcessoPcp(nome);
  if (existentes.some((processo) => normalizarNomeProcessoPcp(processo.nome) === normalizado)) {
    throw new Error("Já existe um processo do PCP com esse nome.");
  }

  const slug = nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 96) || "processo";
  const chaves = new Set(existentes.map((processo) => processo.chave));
  let chave = `personalizado_${slug}`;
  let sufixo = 2;
  while (chaves.has(chave)) {
    chave = `personalizado_${slug.slice(0, 96 - String(sufixo).length - 1)}_${sufixo}`;
    sufixo++;
  }

  const sequencia = Math.max(0, ...existentes.map((processo) => processo.sequencia)) + 1;
  const [criado] = await db.insert(pcpProcessos).values({
    chave,
    nome,
    sequencia,
    padrao: false,
    criadoPor,
  }).returning();
  if (!criado) throw new Error("Não foi possível cadastrar o processo no PCP.");
  return criado;
}

export async function salvarVinculosProcessoPcp(
  id: number,
  vinculosRecebidos: Array<{ precificacaoCentro: string; precificacaoProcesso: string }>,
): Promise<PcpProcesso> {
  const vinculos = vinculosRecebidos.map(vinculo => ({
    precificacaoCentro: vinculo.precificacaoCentro.trim(),
    precificacaoProcesso: vinculo.precificacaoProcesso.trim(),
  }));
  if (vinculos.some(vinculo => !vinculo.precificacaoCentro || !vinculo.precificacaoProcesso)) {
    throw new Error("Cada vínculo precisa ter um centro e um processo da Precificação.");
  }
  const chaves = vinculos.map(vinculo => JSON.stringify([vinculo.precificacaoCentro, vinculo.precificacaoProcesso]));
  if (new Set(chaves).size !== chaves.length) throw new Error("O mesmo processo da Precificação não pode ser vinculado duas vezes.");

  const db = await getDb();
  return db.transaction(async tx => {
    const [existente] = await tx.select({ id: pcpProcessos.id }).from(pcpProcessos).where(eq(pcpProcessos.id, id)).limit(1);
    if (!existente) throw new Error("Processo do PCP não encontrado.");

    await tx.delete(pcpProcessosPrecificacao).where(eq(pcpProcessosPrecificacao.pcpProcessoId, id));
    if (vinculos.length > 0) {
      await tx.insert(pcpProcessosPrecificacao).values(vinculos.map((vinculo, sequencia) => ({
        pcpProcessoId: id,
        ...vinculo,
        sequencia,
      })));
    }
    const primeiroVinculo = vinculos[0] ?? null;
    const [atualizado] = await tx.update(pcpProcessos).set({
      precificacaoCentro: primeiroVinculo?.precificacaoCentro ?? null,
      precificacaoProcesso: primeiroVinculo?.precificacaoProcesso ?? null,
      atualizadoEm: new Date(),
    }).where(eq(pcpProcessos.id, id)).returning();
    if (!atualizado) throw new Error("Processo do PCP não encontrado.");
    return atualizado;
  });
}

function pascoaUtc(year: number): Date {
  const a = year % 19;
  const b = Math.floor(year / 100);
  const c = year % 100;
  const d = Math.floor(b / 4);
  const e = b % 4;
  const f = Math.floor((b + 8) / 25);
  const g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4);
  const k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31);
  const day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(Date.UTC(year, month - 1, day));
}

function dataUtcComDeslocamento(date: Date, days: number): Date {
  const result = new Date(date);
  result.setUTCDate(result.getUTCDate() + days);
  return result;
}

export async function seedFeriados() {
  const db = await getDb();
  const anoAtual = new Date().getFullYear();
  const feriadosParaCriar: Array<{ data: Date; descricao: string }> = [];

  for (let year = anoAtual; year <= anoAtual + 5; year++) {
    const pascoa = pascoaUtc(year);
    const fixos = [
      [1, 1, "Ano Novo"],
      [4, 21, "Tiradentes"],
      [5, 1, "Dia do Trabalho"],
      [9, 7, "Independência"],
      [10, 12, "Nossa Senhora Aparecida"],
      [11, 2, "Finados"],
      [11, 15, "Proclamação da República"],
      [11, 20, "Consciência Negra"],
      [12, 25, "Natal"],
    ] as const;

    for (const [month, day, descricao] of fixos) {
      feriadosParaCriar.push({ data: new Date(Date.UTC(year, month - 1, day)), descricao });
    }
    feriadosParaCriar.push({ data: dataUtcComDeslocamento(pascoa, -47), descricao: "Carnaval" });
    feriadosParaCriar.push({ data: dataUtcComDeslocamento(pascoa, 60), descricao: "Corpus Christi" });
  }

  await db.insert(feriados).values(feriadosParaCriar).onConflictDoNothing({ target: feriados.data });
}

export async function calcularDiasUteis(dataInicio: Date, dataFim: Date): Promise<number> {
  const db = await getDb();
  let diasUteis = 0;
  const data = new Date(dataInicio);

  // Buscar todos os feriados entre as datas
  const feriadosRange = await db
    .select()
    .from(feriados)
    .where(and(gte(feriados.data, dataInicio), lte(feriados.data, dataFim)));

  const feriadosSet = new Set(feriadosRange.map(f => f.data.toISOString().split("T")[0]));

  while (data <= dataFim) {
    const diaSemana = data.getDay();
    const dataStr = data.toISOString().split("T")[0];

    // Contar apenas seg-sex (1-5) e que não seja feriado
    if (diaSemana >= 1 && diaSemana <= 5 && !feriadosSet.has(dataStr)) {
      diasUteis++;
    }

    data.setDate(data.getDate() + 1);
  }

  return diasUteis;
}

export async function adicionarDiasUteis(dataInicio: Date, diasUteis: number): Promise<Date> {
  const db = await getDb();
  const data = new Date(dataInicio);
  let diasAdicionados = 0;

  // Buscar feriados para o próximo ano
  const feriadosRange = await db.select().from(feriados);
  const feriadosSet = new Set(feriadosRange.map(f => f.data.toISOString().split("T")[0]));

  while (diasAdicionados < diasUteis) {
    data.setDate(data.getDate() + 1);
    const diaSemana = data.getDay();
    const dataStr = data.toISOString().split("T")[0];

    if (diaSemana >= 1 && diaSemana <= 5 && !feriadosSet.has(dataStr)) {
      diasAdicionados++;
    }
  }

  return data;
}

// ─── Integração MubiSys ──────────────────────────────────────────────────────

interface MubiSysOS {
  id: string;
  numero: string;
  cliente: {
    nome: string;
    id: string;
  };
  descricao?: string;
  dataCriacao: string;
  dataEntrega?: Date | null;
  dataFaturamento?: string | null;
  itens?: Array<{
    descricao: string;
    material?: string;
    modelo?: string;
    variacao?: string;
    textosComposicao?: string[];
  }>;
}

export async function buscarOSMubiSys(osNumero: string): Promise<MubiSysOS | null> {
  try {
    const os = await buscarOSPorNumero(osNumero);
    if (!os) {
      console.warn("[PCP] MubiSys did not return the requested order.");
      return null;
    }
    return {
      id: String(os.id),
      numero: String(os.sequencial_ordem),
      cliente: { nome: os.cliente, id: String(os.cliente_id) },
      descricao: os.nome_trabalho || os.observacao_geral || "",
      dataCriacao: os.data_cadastro,
      dataEntrega: dataErp(os.data_entrega),
      dataFaturamento: os.data_faturamento,
      itens: (os.itens || []).map((item) => ({
        descricao: item.descricao || item.item || "",
        material: item.item || undefined,
        modelo: item.modelo || undefined,
        variacao: item.variacao || undefined,
        textosComposicao: textosComposicaoMubiSysItem(item),
      })),
    };
  } catch (error) {
    console.error("[PCP] Erro ao buscar OS no MubiSys:", safeErrorType(error));
    return null;
  }
}

// ─── Identificação de Setores ────────────────────────────────────────────────

interface SetoresConfig {
  temProjeto: boolean;
  temCorteLaser: boolean;
  temCorteRouter: boolean;
  temImpressaoAdesivo: boolean;
  temImpressaoGabarito: boolean;
  temImpressao3D: boolean;
  temDobra: boolean;
  temSolda: boolean;
  temPintura: boolean;
  temMontagem: boolean;
  temExpedicao: boolean;
  temCorteLaserCO2: boolean;
  temPvcExpandido?: boolean;
  temAcrilico?: boolean;
  temGalvanizado?: boolean;
  temInox?: boolean;
  temPerfil?: boolean;
  temLed?: boolean;
  temAdesivo?: boolean;
  temGabarito?: boolean;
  materiaisSolda?: string[];
  perimetroSoldaM?: number | null;
}

type SetorCorte = "corte_router" | "corte_laser_co2" | "corte_laser";

function normalizarTextoPcp(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/₂/g, "2")
    .replace(/²/g, "2")
    .toLowerCase();
}

function setorCortePorMaterial(value: string): SetorCorte | null {
  const texto = normalizarTextoPcp(value);
  if (/galvaniz|latao|inox|laser\s*fibra|corte\s*fibra/.test(texto)) return "corte_laser";
  const perfil = /\bperfil\b/.test(texto);
  if (perfil) {
    if (/\bacm\b/.test(texto)) return "corte_router";
    if (/acril/.test(texto)) return "corte_laser_co2";
    return null;
  }
  if (/\bacm\b|\bpvc\b|policarbonato|policabornato|router/.test(texto)) return "corte_router";
  if (/acril|papelao|eucadur|laser\s*co2|corte\s*co2/.test(texto)) return "corte_laser_co2";
  return null;
}

function textoPositivoPcp(value: string): string {
  return normalizarTextoPcp(value).replace(
    /\b(?:nao\s+(?:esta\s+)?inclus[oa]|nao\s+inclui)\b\s*:?[^.;\n]*/g,
    " ",
  );
}

function textosComposicaoMubiSysItem(item: unknown): string[] {
  const encontrados = new Set<string>();
  const ignorarChave = /(?:^id$|sku|imagem|arquivo|url|cliente|contato|telefone|email|cnpj|cpf|data|preco|valor|status|codigo|posicao|largura|altura|espessura|peso|vendedor|atendente)/i;
  const visitar = (valor: unknown, profundidade: number) => {
    if (profundidade > 8 || valor == null) return;
    if (typeof valor === "string") {
      const texto = valor.trim();
      if (texto) encontrados.add(texto);
      return;
    }
    if (Array.isArray(valor)) {
      for (const filho of valor) visitar(filho, profundidade + 1);
      return;
    }
    if (typeof valor !== "object") return;
    for (const [chave, filho] of Object.entries(valor)) {
      if (ignorarChave.test(chave)) continue;
      visitar(filho, profundidade + 1);
    }
  };
  visitar(item, 0);
  return [...encontrados];
}

function registrosComposicaoMubiSys(itens: unknown[]): Array<Record<string, unknown>> {
  const registros: Array<Record<string, unknown>> = [];
  const vistos = new Set<object>();
  const visitar = (valor: unknown, profundidade: number) => {
    if (profundidade > 8 || valor == null) return;
    if (Array.isArray(valor)) {
      for (const filho of valor) visitar(filho, profundidade + 1);
      return;
    }
    if (typeof valor !== "object") return;
    if (vistos.has(valor)) return;
    vistos.add(valor);
    const registro = valor as Record<string, unknown>;
    registros.push(registro);
    for (const filho of Object.values(registro)) visitar(filho, profundidade + 1);
  };
  visitar(itens, 0);
  return registros;
}

function textoRegistroComposicao(registro: Record<string, unknown>, chaves: string[]): string {
  return chaves
    .map((chave) => registro[chave])
    .filter((valor): valor is string => typeof valor === "string")
    .join(" ");
}

function perimetroSoldaMubiSys(itens: unknown[]): number | null {
  const somas = new Map<object, number>();
  const chavesQuantidade = /^(?:perimetro(?:_m)?|perimetrom|quantidade|qtd|consumo_quantidade|quantidade_consumo)$/i;
  const chavesUnidade = /^(?:unidade|unidade_consumo|unidadeconsumo|unid|unidade_medida)$/i;
  type RegistroPercorrido = { registro: Record<string, unknown>; textoDireto: string };
  const textoDireto = (registro: Record<string, unknown>) => Object.entries(registro)
    .filter(([, valor]) => typeof valor === "string")
    .map(([, valor]) => valor as string)
    .join(" ");
  const acharMedida = (registro: Record<string, unknown>) => {
    const unidades = Object.entries(registro).filter(([chave, valor]) => chavesUnidade.test(chave) && typeof valor === "string");
    const unidadeMetro = unidades.some(([, valor]) => /^(?:m|metros?)$/i.test(String(valor).trim()));
    const quantidades = Object.entries(registro).filter(([chave, valor]) => chavesQuantidade.test(chave)
      && (typeof valor === "number" || typeof valor === "string"));
    for (const [chave, bruto] of quantidades) {
      const numero = typeof bruto === "number"
        ? bruto
        : typeof bruto === "string" ? Number(bruto.trim().replace(",", ".")) : NaN;
      if (Number.isFinite(numero) && numero > 0 && (unidadeMetro || /perimetro/i.test(chave))) return numero;
    }
    return null;
  };
  const percorrer = (valor: unknown, ancestrais: RegistroPercorrido[], profundidade: number) => {
    if (profundidade > 8 || valor == null) return;
    if (Array.isArray(valor)) {
      for (const filho of valor) percorrer(filho, ancestrais, profundidade + 1);
      return;
    }
    if (typeof valor !== "object") return;
    const registro = valor as Record<string, unknown>;
    const atual = { registro, textoDireto: textoDireto(registro) };
    const cadeia = [...ancestrais, atual];
    if (/produtividade\s+solda/i.test(normalizarTextoPcp(atual.textoDireto))) {
      for (const candidato of [...cadeia].reverse()) {
        const medida = acharMedida(candidato.registro);
        if (medida === null) continue;
        somas.set(candidato.registro, medida);
        break;
      }
    }
    for (const filho of Object.values(registro)) percorrer(filho, cadeia, profundidade + 1);
  };
  percorrer(itens, [], 0);
  const valores = [...somas.values()];
  return valores.length > 0 ? valores.reduce((total, valor) => total + valor, 0) : null;
}

export function identificarSetores(os: MubiSysOS, materiaisComposicao: string[] = []): SetoresConfig {
  const descricao = textoPositivoPcp(os.descricao || "");
  const itens = [
    ...(os.itens || []).flatMap((item) => [item.material, item.modelo, item.variacao, item.descricao, ...(item.textosComposicao ?? [])]
      .filter((texto): texto is string => typeof texto === "string")
      .map(textoPositivoPcp)),
    ...materiaisComposicao.map(textoPositivoPcp),
  ];
  const texto = `${descricao} ${itens.join(" ")}`;
  const textoParaImpressao3D = `${texto} ${(os.itens || []).map((item) => item.material || "").join(" ")}`
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  const temRotaMaterial = (setor: SetorCorte) => (value: string) => setorCortePorMaterial(value) === setor;
  const temMaterialRouter = temRotaMaterial("corte_router");
  const temMaterialCo2 = temRotaMaterial("corte_laser_co2");
  const temMaterialFibra = temRotaMaterial("corte_laser");
  const dobraParaMaterial = (value: string) => /\bperfil\b/.test(value);
  const temSolda = /solda/.test(texto);
  const textosSolda = temSolda ? itens.filter((item) => /produtividade\s+solda/.test(item)) : [];
  const textosMetalSolda = textosSolda.length > 0 ? textosSolda : (temSolda ? itens : []);
  const materiaisSolda = [...new Set(textosMetalSolda.flatMap((item) => {
    const metais: string[] = [];
    if (/galvaniz|\bgal\b/.test(item)) metais.push("Galvanizado");
    if (/inox/.test(item)) metais.push("Inox");
    if (/latao/.test(item)) metais.push("Latão");
    return metais;
  }))];

  return {
    temProjeto: true, // Todos têm projeto
    temCorteLaser: itens.some(temMaterialFibra) || temMaterialFibra(descricao),
    temCorteRouter: itens.some(temMaterialRouter) || temMaterialRouter(descricao),
    temImpressaoAdesivo: /adesivo/.test(texto),
    temImpressaoGabarito: /gabarito/.test(texto),
    temImpressao3D: /impress.{0,16}3d|imprimir.{0,16}3d|3d.{0,16}(?:impress|print)/.test(textoParaImpressao3D),
    temDobra: itens.some(dobraParaMaterial) || /dobradeira|dobra(?:r)?\s+(?:de\s+)?perfil/.test(descricao),
    // Chapa de inox/galvanizado passa na fibra; isso, por si sÃ³, nÃ£o significa solda.
    // A etapa sÃ³ entra quando o pedido/composiÃ§Ã£o identifica solda explicitamente.
    temSolda,
    temPintura: /pintura|pintado|pintar/.test(texto),
    temMontagem: /led|montagem|montar/.test(texto),
    temExpedicao: true, // Todos têm expedição
    temCorteLaserCO2: itens.some(temMaterialCo2) || temMaterialCo2(descricao),
    temPvcExpandido: /pvc expandido/.test(texto),
    temAcrilico: /acril|\bacr\b/.test(texto),
    temGalvanizado: /galvaniz/.test(texto),
    temInox: /inox/.test(texto),
    temPerfil: /perfil/.test(texto),
    temLed: /led/.test(texto),
    temAdesivo: /adesivo/.test(texto),
    temGabarito: /gabarito/.test(texto),
    materiaisSolda,
    perimetroSoldaM: perimetroSoldaMubiSys(os.itens ?? []),
  };
}

// ─── Cálculo de Prazos ───────────────────────────────────────────────────────

export async function calcularPrazoEntrega(
  dataEntrada: Date,
  temPintura: boolean,
  temPvcExpandido: boolean,
  temAcrilico: boolean
): Promise<{ dataPrazo: Date; diasUteisTotais: number }> {
  let diasUteisTotais = 0;

  if (temPvcExpandido || temAcrilico) {
    diasUteisTotais = 3;
  } else if (temPintura) {
    diasUteisTotais = 10;
  } else {
    diasUteisTotais = 7;
  }

  // Começar contando um dia útil após entrada
  const dataInicio = new Date(dataEntrada);
  dataInicio.setDate(dataInicio.getDate() + 1);

  const dataPrazo = await adicionarDiasUteis(dataInicio, diasUteisTotais);

  return { dataPrazo, diasUteisTotais };
}

// ─── Configuração de Setores por Tipo ────────────────────────────────────────

const SETORES_CONFIG: Record<string, { dias: number; dependeDe: string[] }> = {
  projeto: { dias: 1, dependeDe: [] },
  corte_laser: { dias: 1, dependeDe: ["projeto"] },
  corte_router: { dias: 1, dependeDe: ["projeto"] },
  corte_laser_co2: { dias: 1, dependeDe: ["projeto"] },
  impressao_adesivo: { dias: 1, dependeDe: ["projeto"] },
  impressao_gabarito: { dias: 1, dependeDe: ["projeto"] },
  impressao_3d: { dias: 1, dependeDe: ["projeto"] },
  dobra_perfil: { dias: 1, dependeDe: ["projeto"] },
  solda: { dias: 1, dependeDe: ["dobra_perfil", "corte_laser"] },
  pintura: { dias: 2, dependeDe: ["solda", "dobra_perfil"] },
  montagem: { dias: 2, dependeDe: ["projeto", "corte_laser", "corte_laser_co2", "corte_router", "impressao_adesivo", "impressao_gabarito", "impressao_3d", "dobra_perfil", "solda", "pintura"] },
  expedicao: {
    dias: 2,
    dependeDe: ["projeto", "corte_laser", "corte_router", "corte_laser_co2", "impressao_adesivo", "impressao_gabarito", "impressao_3d", "dobra_perfil", "solda", "pintura", "montagem"],
  },
};

export const PCP_SETOR_MEDIDAS: Record<string, { rotulo: string; unidade: string }> = {
  projeto: { rotulo: "Projeto", unidade: "projeto" },
  corte_router: { rotulo: "Corte Router", unidade: "m²" },
  corte_laser_co2: { rotulo: "Corte CO₂", unidade: "m²" },
  corte_laser: { rotulo: "Laser Fibra", unidade: "m²" },
  dobra_perfil: { rotulo: "Dobra de perfil", unidade: "m" },
  solda: { rotulo: "Solda", unidade: "m" },
  pintura: { rotulo: "Pintura", unidade: "peças" },
  expedicao: { rotulo: "Expedição", unidade: "caixas" },
  impressao_gabarito: { rotulo: "Impressão de gabarito", unidade: "m²" },
  impressao_3d: { rotulo: "Impressão 3D", unidade: "OS" },
  impressao_adesivo: { rotulo: "Impressão de adesivo", unidade: "m²" },
  montagem: { rotulo: "Montagem", unidade: "OS" },
};

async function recalcularCronogramaPcp(ordemId: number, dataEntrada: Date): Promise<void> {
  const db = await getDb();
  const todosSetores = await db.select().from(producaoSetores).where(eq(producaoSetores.ordemId, ordemId));
  const ativos = todosSetores.filter((setor) => setor.ativo);
  const porNome = new Map(ativos.map((setor) => [setor.setorNome, setor]));
  const datas = new Map<string, Date>();
  const inicioBase = new Date(dataEntrada);
  inicioBase.setDate(inicioBase.getDate() + 1);

  for (const nome of Object.keys(SETORES_CONFIG)) {
    const setor = porNome.get(nome);
    if (!setor) continue;
    const dependencias = SETORES_CONFIG[nome].dependeDe.filter((dependencia) => porNome.has(dependencia));
    let inicio = new Date(inicioBase);
    for (const dependencia of dependencias) {
      const fimDependencia = datas.get(dependencia);
      if (fimDependencia && fimDependencia > inicio) inicio = new Date(fimDependencia);
    }
    let fim = setor.dataFimPrevista;
    if (setor.status === "nao_iniciado" && !setor.cronogramaManual) {
      fim = await adicionarDiasUteis(inicio, Math.max(1, setor.diasAlocados));
      await db.update(producaoSetores).set({
        dataInicio: inicio,
        dataFimPrevista: fim,
        dependeDe: dependencias.length > 0 ? JSON.stringify(dependencias) : null,
        atualizadoEm: new Date(),
      }).where(eq(producaoSetores.id, setor.id));
    } else {
      await db.update(producaoSetores).set({
        dependeDe: dependencias.length > 0 ? JSON.stringify(dependencias) : null,
      }).where(eq(producaoSetores.id, setor.id));
      inicio = setor.dataInicio ?? inicio;
    }
    datas.set(nome, fim);
  }
}

type CargaCalculada = { valor: number; fonte: "cpq" | "regra_os" | "pendente" };
type SnapshotCarga = {
  areaTotalNestingM2?: unknown;
  areaGeralM2?: unknown;
  areaM2?: unknown;
  perimExtM?: unknown;
  perimTotalM?: unknown;
  pinturaPecas?: { pecasPintadas?: unknown };
  soldaProdutividade?: { faixas?: Array<{ perimetroM?: unknown }> };
  materiais?: Array<{
    nome?: unknown;
    papel?: unknown;
    unidade?: unknown;
    quantidade?: unknown;
    variacaoMaterial?: { materiaPrimaNome?: unknown } | null;
    nesting?: { areaUtilizadaM2?: unknown } | null;
  }>;
};

async function snapshotsPcpDaOS(mubisysOsId: number | null | undefined): Promise<SnapshotCarga[]> {
  if (!mubisysOsId) return [];
  const db = await getDb();
  const linhas = await db.select({
    propostaId: estudioCotacaoSnapshots.propostaId,
    revisao: estudioCotacaoSnapshots.revisao,
    snapshotJson: estudioCotacaoSnapshots.snapshotJson,
  }).from(estudioCotacaoSnapshots)
    .where(eq(estudioCotacaoSnapshots.mubisysOsId, mubisysOsId))
    .orderBy(desc(estudioCotacaoSnapshots.revisao));

  const snapshotsPorProposta = new Map<number, SnapshotCarga>();
  for (const linha of linhas) {
    if (snapshotsPorProposta.has(linha.propostaId)) continue;
    try {
      const snapshot = JSON.parse(linha.snapshotJson) as SnapshotCarga;
      if (snapshot && typeof snapshot === "object" && !Array.isArray(snapshot)) {
        snapshotsPorProposta.set(linha.propostaId, snapshot);
      }
    } catch {
      // Uma revisão antiga inválida não impede a leitura das outras cotações vinculadas.
    }
  }
  return [...snapshotsPorProposta.values()];
}

function nomesMateriaisSnapshot(snapshots: SnapshotCarga[]): string[] {
  return snapshots.flatMap((snapshot) => (Array.isArray(snapshot.materiais) ? snapshot.materiais : [])
    .flatMap((material) => [material.nome, material.variacaoMaterial?.materiaPrimaNome]
      .filter((nome): nome is string => typeof nome === "string")));
}

/**
 * O endpoint de O.S. do MubiSys informa produto/modelo/variaÃ§Ã£o, mas nÃ£o expÃµe
 * as matÃ©rias-primas usadas na composiÃ§Ã£o. Cruza esses nomes com o espelho local
 * do catÃ¡logo CPQ; quando a correspondÃªncia nÃ£o Ã© inequÃ­voca, nÃ£o inventa uma rota.
 */
async function nomesMateriaisComposicaoOS(itensOS: unknown[]): Promise<string[]> {
  const lerTexto = (registro: Record<string, unknown>, chaves: string[]) => {
    for (const chave of chaves) if (typeof registro[chave] === "string") return registro[chave] as string;
    return "";
  };
  const lerId = (registro: Record<string, unknown>, chaves: string[]) => {
    for (const chave of chaves) {
      const valor = registro[chave];
      const numero = typeof valor === "number" ? valor : typeof valor === "string" ? Number(valor) : NaN;
      if (Number.isInteger(numero) && numero > 0) return numero;
    }
    return null;
  };
  const itens = registrosComposicaoMubiSys(itensOS).map((registro) => ({
    registro,
    item: lerTexto(registro, ["item", "produto", "nome"]),
    modelo: lerTexto(registro, ["modelo", "modelo_nome", "modeloNome"]),
    variacao: lerTexto(registro, ["variacao", "variação", "variacao_nome", "variacaoNome"]),
    modeloId: lerId(registro, ["modelo_id", "modeloId", "id_modelo", "model_id"]),
    variacaoId: lerId(registro, ["variacao_id", "variacaoId", "id_variacao", "variant_id"]),
  })).filter((item) => item.modeloId !== null || item.modelo.trim().length > 0);
  const nomesModelo = [...new Set(itens.map((item) => item.modelo.trim()).filter(Boolean))];
  const modelosId = [...new Set(itens.map((item) => item.modeloId).filter((id): id is number => id !== null))];
  const filtros = [
    ...(nomesModelo.length > 0 ? [inArray(mubisysVariacoes.modeloNome, nomesModelo)] : []),
    ...(modelosId.length > 0 ? [inArray(mubisysVariacoes.mubisysModeloId, modelosId)] : []),
  ];
  if (filtros.length === 0) return [];

  const db = await getDb();
  const catalogo = await db.select({
    skuErp: mubisysVariacoes.skuErp,
    tipo: mubisysVariacoes.tipo,
    produtoNome: mubisysVariacoes.produtoNome,
    modeloNome: mubisysVariacoes.modeloNome,
    variacaoNome: mubisysVariacoes.variacaoNome,
    modeloId: mubisysVariacoes.mubisysModeloId,
    variacaoId: mubisysVariacoes.mubisysVariacaoId,
  }).from(mubisysVariacoes).where(filtros.length === 1 ? filtros[0] : or(...filtros));

  const normalizar = (value: string | null | undefined) => value ? normalizarTextoPcp(value).trim().replace(/\s+/g, " ") : "";
  const selecionadas = new Map<string, { modeloId: number; variacaoId: number | null }>();
  for (const item of itens) {
    let candidatas = catalogo.filter((linha) => item.modeloId !== null
      ? linha.modeloId === item.modeloId
      : normalizar(linha.modeloNome) === normalizar(item.modelo));
    const produto = normalizar(item.item);
    if (produto) {
      const exatas = candidatas.filter((linha) => normalizar(linha.produtoNome) === produto);
      if (exatas.length > 0) candidatas = exatas;
      else if (new Set(candidatas.map((linha) => normalizar(linha.produtoNome))).size > 1) continue;
    } else if (new Set(candidatas.map((linha) => normalizar(linha.produtoNome))).size > 1) {
      continue;
    }

    const variacao = normalizar(item.variacao);
    if (item.variacaoId !== null || variacao) {
      const exatas = candidatas.filter((linha) => linha.variacaoId !== null && (item.variacaoId !== null
        ? linha.variacaoId === item.variacaoId
        : normalizar(linha.variacaoNome) === variacao));
      if (exatas.length > 0) candidatas = exatas;
      else candidatas = candidatas.filter((linha) => linha.tipo === "modelo");
    } else {
      candidatas = candidatas.filter((linha) => linha.tipo === "modelo");
    }

    const modelosEncontrados = new Set(candidatas.map((linha) => linha.modeloId));
    const variacoesEncontradas = new Set(candidatas.map((linha) => linha.variacaoId));
    if (modelosEncontrados.size !== 1 || variacoesEncontradas.size !== 1 || candidatas.length === 0) continue;
    const primeira = candidatas[0];
    selecionadas.set(`${primeira.modeloId}:${primeira.variacaoId ?? "modelo"}`, {
      modeloId: primeira.modeloId,
      variacaoId: primeira.variacaoId,
    });
  }
  if (selecionadas.size === 0) return [];

  const modeloIds = [...new Set([...selecionadas.values()].map((item) => item.modeloId))];
  const composicoes = await db.select({
    modeloId: composicoesVariacoes.mubisysModeloId,
    variacaoId: composicoesVariacoes.mubisysVariacaoId,
    materiaPrimaNome: materiasPrimas.nome,
    descritivo: composicoesVariacoes.descritivoComposicao,
  }).from(composicoesVariacoes)
    .innerJoin(materiasPrimas, eq(materiasPrimas.skuErp, composicoesVariacoes.materiaPrimaSkuErp))
    .where(inArray(composicoesVariacoes.mubisysModeloId, modeloIds));

  return [...new Set([...selecionadas.values()].flatMap((selecionada) => composicoes
    .filter((linha) => linha.modeloId === selecionada.modeloId
      && (linha.variacaoId === null || linha.variacaoId === selecionada.variacaoId))
    .flatMap((linha) => [linha.materiaPrimaNome, linha.descritivo ?? ""])
    .filter((nome) => nome.trim().length > 0)))];
}

function numeroFinito(value: unknown): number | null {
  const parsed = typeof value === "number" ? value : typeof value === "string" ? Number(value) : NaN;
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
}

async function cargasDaOS(
  mubisysOsId: number | null | undefined,
  setoresAtivos: string[],
  snapshotsDaOS?: SnapshotCarga[],
): Promise<Record<string, CargaCalculada>> {
  const pendente = (): CargaCalculada => ({ valor: 0, fonte: "pendente" });
  const cargas: Record<string, CargaCalculada> = Object.fromEntries(
    Object.keys(PCP_SETOR_MEDIDAS).map((setor) => [setor, pendente()]),
  );
  // Projeto e expedição são medidas definidas pela regra operacional informada.
  cargas.projeto = { valor: 1, fonte: "regra_os" };
  cargas.expedicao = { valor: 2, fonte: "regra_os" };
  if (!mubisysOsId) return cargas;

  const snapshots = snapshotsDaOS ?? await snapshotsPcpDaOS(mubisysOsId);
  if (snapshots.length === 0) return cargas;

  const somaCompleta = (valores: Array<number | null>) => valores.length > 0 && valores.every((valor) => valor !== null)
    ? valores.reduce<number>((total, valor) => total + (valor ?? 0), 0)
    : null;
  const perimetrosSolda = snapshots.map((snapshot) => {
    const faixas = Array.isArray(snapshot.soldaProdutividade?.faixas) ? snapshot.soldaProdutividade?.faixas ?? [] : [];
    return faixas.length > 0 ? somaCompleta(faixas.map((faixa) => numeroFinito(faixa.perimetroM))) : null;
  });
  const perimetroSolda = somaCompleta(perimetrosSolda);
  const perimetro = perimetroSolda ?? somaCompleta(snapshots.map((snapshot) =>
    numeroFinito(snapshot.perimExtM) ?? numeroFinito(snapshot.perimTotalM),
  ));
  const area = somaCompleta(snapshots.map((snapshot) =>
    numeroFinito(snapshot.areaTotalNestingM2) ?? numeroFinito(snapshot.areaGeralM2) ?? numeroFinito(snapshot.areaM2),
  ));
  const setoresCorteAtivos = ["corte_router", "corte_laser_co2", "corte_laser"].filter((setor) => setoresAtivos.includes(setor));
  const materiaisSnapshot = snapshots.flatMap((snapshot) => Array.isArray(snapshot.materiais) ? snapshot.materiais : []);
  const materiaisComRota = materiaisSnapshot.flatMap((material) => {
    const texto = [material.nome, material.variacaoMaterial?.materiaPrimaNome]
      .filter((item): item is string => typeof item === "string")
      .join(" ");
    const setor = setorCortePorMaterial(texto);
    return setor ? [{ material, setor }] : [];
  });
  const pintura = snapshots.reduce((total, snapshot) => total + (numeroFinito(snapshot.pinturaPecas?.pecasPintadas) ?? 0), 0);
  const temPintura = snapshots.some((snapshot) => numeroFinito(snapshot.pinturaPecas?.pecasPintadas) !== null);
  const gabaritosM2 = materiaisSnapshot.filter((material) => {
    const nome = typeof material.nome === "string" ? normalizarTextoPcp(material.nome) : "";
    const unidade = typeof material.unidade === "string" ? normalizarTextoPcp(material.unidade).replace(/\s/g, "") : "";
    return nome.includes("gabarito") && ["m2", "metroquadrado"].includes(unidade);
  });
  const gabaritoM2 = gabaritosM2.reduce((total, material) => {
    const nome = typeof material.nome === "string" ? normalizarTextoPcp(material.nome) : "";
    if (!nome.includes("gabarito")) return total;
    return total + (numeroFinito(material.quantidade) ?? 0);
  }, 0);
  const temGabaritoM2 = gabaritosM2.length > 0;

  if (perimetro !== null) {
    cargas.solda = { valor: perimetro, fonte: "cpq" };
    cargas.dobra_perfil = { valor: perimetro, fonte: "cpq" };
  }
  const areaDeMaterial = (material: NonNullable<SnapshotCarga["materiais"]>[number]): number | null => {
    const areaNesting = numeroFinito(material.nesting?.areaUtilizadaM2);
    if (areaNesting !== null) return areaNesting;
    const unidade = typeof material.unidade === "string" ? normalizarTextoPcp(material.unidade).replace(/\s/g, "") : "";
    return ["m2", "metroquadrado"].includes(unidade) ? numeroFinito(material.quantidade) : null;
  };
  for (const setor of setoresCorteAtivos) {
    const linhasDoSetor = materiaisComRota.filter((linha) => linha.setor === setor);
    const cargaDoSetor = somaCompleta(linhasDoSetor.map((linha) => areaDeMaterial(linha.material)));
    if (cargaDoSetor !== null) {
      cargas[setor] = { valor: cargaDoSetor, fonte: "cpq" };
    } else if (setoresCorteAtivos.length === 1 && materiaisComRota.length === 0 && area !== null) {
      // Só usamos a área geral quando a O.S. tem uma única máquina de corte e
      // o CPQ não trouxe nomes de materiais para fazer o rateio por máquina.
      cargas[setor] = { valor: area, fonte: "cpq" };
    }
  }
  if (temPintura) cargas.pintura = { valor: pintura, fonte: "cpq" };
  if (temGabaritoM2) cargas.impressao_gabarito = { valor: gabaritoM2, fonte: "cpq" };
  for (const setor of ["impressao_3d", "montagem"]) {
    cargas[setor] = { valor: 1, fonte: "regra_os" };
  }
  return cargas;
}

async function atualizarCargasSetores(
  ordemId: number,
  mubisysOsId: number | null | undefined,
  snapshotsDaOS?: SnapshotCarga[],
  perimetroSoldaMubiSys?: number | null,
): Promise<void> {
  const db = await getDb();
  const setores = (await db.select().from(producaoSetores).where(eq(producaoSetores.ordemId, ordemId))).filter((setor) => setor.ativo);
  const cargas = await cargasDaOS(mubisysOsId, setores.map((setor) => setor.setorNome), snapshotsDaOS);
  for (const setor of setores) {
    if (setor.cargaManual) continue;
    const medida = PCP_SETOR_MEDIDAS[setor.setorNome];
    if (!medida) continue;
    const carga = setor.setorNome === "solda" && perimetroSoldaMubiSys && perimetroSoldaMubiSys > 0
      ? { valor: perimetroSoldaMubiSys, fonte: "mubisys" }
      : cargas[setor.setorNome] ?? { valor: 0, fonte: "pendente" as const };
    await db.update(producaoSetores).set({
      cargaPrevista: carga.valor.toFixed(4),
      cargaUnidade: medida.unidade,
      cargaFonte: carga.fonte,
      atualizadoEm: new Date(),
    }).where(eq(producaoSetores.id, setor.id));
  }
}

export async function criarSetoresOrdem(
  ordemId: number,
  setoresConfig: SetoresConfig,
  dataPrazoFinal: Date,
  diasUteisTotais: number,
  dataEntrada: Date,
  opcoes: { setoresForcados?: string[]; reconciliarAutomaticos?: boolean } = {},
): Promise<ProducaoSetor[]> {
  const db = await getDb();
  const setoresAtivosCandidatos: string[] = [];

  // Determinar quais setores serão criados
  if (setoresConfig.temProjeto) setoresAtivosCandidatos.push("projeto");
  if (setoresConfig.temCorteLaser) setoresAtivosCandidatos.push("corte_laser");
  if (setoresConfig.temCorteRouter) setoresAtivosCandidatos.push("corte_router");
  if (setoresConfig.temCorteLaserCO2) setoresAtivosCandidatos.push("corte_laser_co2");
  if (setoresConfig.temImpressaoAdesivo) setoresAtivosCandidatos.push("impressao_adesivo");
  if (setoresConfig.temImpressaoGabarito) setoresAtivosCandidatos.push("impressao_gabarito");
  if (setoresConfig.temImpressao3D) setoresAtivosCandidatos.push("impressao_3d");
  if (setoresConfig.temDobra) setoresAtivosCandidatos.push("dobra_perfil");
  if (setoresConfig.temSolda) setoresAtivosCandidatos.push("solda");
  if (setoresConfig.temPintura) setoresAtivosCandidatos.push("pintura");
  if (setoresConfig.temMontagem) setoresAtivosCandidatos.push("montagem");
  if (setoresConfig.temExpedicao) setoresAtivosCandidatos.push("expedicao");
  for (const setor of opcoes.setoresForcados ?? []) {
    if (SETORES_CONFIG[setor] && !setoresAtivosCandidatos.includes(setor)) setoresAtivosCandidatos.push(setor);
  }

  let existentes = await db.select().from(producaoSetores).where(eq(producaoSetores.ordemId, ordemId));
  if (opcoes.reconciliarAutomaticos) {
    const candidatos = new Set(setoresAtivosCandidatos);
    const desativados = new Set<number>();
    for (const setor of existentes) {
      if (!setor.configManual && setor.ativo && !candidatos.has(setor.setorNome)) {
        await db.update(producaoSetores).set({ ativo: false, atualizadoEm: new Date() })
          .where(eq(producaoSetores.id, setor.id));
        desativados.add(setor.id);
      }
    }
    if (desativados.size > 0) {
      existentes = existentes.map((setor) => desativados.has(setor.id) ? { ...setor, ativo: false } : setor);
    }
  }
  const existentesPorNome = new Map(existentes.map((setor) => [setor.setorNome, setor]));
  const forcados = new Set(opcoes.setoresForcados ?? []);
  const setoresAtivosValidos = setoresAtivosCandidatos.filter((nome) => {
    const existente = existentesPorNome.get(nome);
    return !existente || existente.ativo || !existente.configManual || forcados.has(nome);
  });
  const setoresAtivos = setoresAtivosValidos.filter((nome) => !existentesPorNome.has(nome));
  const nomesAtivos = new Set([
    ...existentes.filter((setor) => setor.ativo).map((setor) => setor.setorNome),
    ...setoresAtivos,
  ]);
  for (const setor of existentes) {
    if (setoresAtivosValidos.includes(setor.setorNome) && !setor.ativo) {
      await db.update(producaoSetores).set({ ativo: true, atualizadoEm: new Date() }).where(eq(producaoSetores.id, setor.id));
    }
    if (setor.ativo || setoresAtivosValidos.includes(setor.setorNome)) {
      const dependencias = (SETORES_CONFIG[setor.setorNome]?.dependeDe ?? []).filter((nome) => nomesAtivos.has(nome));
      await db.update(producaoSetores).set({
        dependeDe: dependencias.length > 0 ? JSON.stringify(dependencias) : null,
      }).where(eq(producaoSetores.id, setor.id));
    }
  }

  // Distribuir dias úteis entre setores
  // Começar um dia após entrada
  let dataAtual = new Date(dataEntrada);
  dataAtual.setDate(dataAtual.getDate() + 1);
  
  let sequencia = Math.max(0, ...existentes.map((setor) => setor.sequencia)) + 1;
  const setoresMap: Record<string, { dataInicio: Date; dataFim: Date; dias: number }> = {};

  for (const setor of existentes.filter((item) => item.ativo || forcados.has(item.setorNome))) {
    setoresMap[setor.setorNome] = {
      dataInicio: setor.dataInicio ?? new Date(dataAtual),
      dataFim: setor.dataFimPrevista,
      dias: setor.diasAlocados,
    };
  }

  // Primeira passada: calcular datas respeitando dependências
  for (const setor of setoresAtivos) {
    const config = SETORES_CONFIG[setor];
    if (!config) continue;

    let dataInicio = new Date(dataAtual);

    // Se tem dependências, começar após a maior data de fim das dependências
    if (config.dependeDe.length > 0) {
      let maiorDataFim = new Date(dataAtual);
      for (const dep of config.dependeDe) {
        if (setoresMap[dep] && setoresMap[dep].dataFim > maiorDataFim) {
          maiorDataFim = new Date(setoresMap[dep].dataFim);
        }
      }
      dataInicio = new Date(maiorDataFim);
    }

    const dataFim = await adicionarDiasUteis(dataInicio, config.dias);
    setoresMap[setor] = { dataInicio, dataFim, dias: config.dias };
  }

  // Segunda passada: inserir todos os setores novos em uma chamada.
  const valoresSetores: InsertProducaoSetor[] = [];
  for (const setor of setoresAtivos) {
    const config = SETORES_CONFIG[setor];
    if (!config || !setoresMap[setor]) continue;

    const { dataInicio, dataFim, dias } = setoresMap[setor];

    valoresSetores.push({
      ordemId,
      setorNome: setor,
      sequencia,
      status: "nao_iniciado",
      diasAlocados: dias,
      dataInicio,
      dataFimPrevista: dataFim,
      cargaPrevista: setor === "projeto" ? "1.0000" : setor === "expedicao" ? "2.0000" : ["impressao_3d", "montagem"].includes(setor) ? "1.0000" : "0.0000",
      cargaUnidade: PCP_SETOR_MEDIDAS[setor]?.unidade ?? "un",
      cargaFonte: ["projeto", "expedicao", "impressao_3d", "montagem"].includes(setor) ? "regra_os" : "pendente",
      ativo: true,
      configManual: false,
      cronogramaManual: false,
      dependeDe: config.dependeDe.filter((nome) => nomesAtivos.has(nome)).length > 0
        ? JSON.stringify(config.dependeDe.filter((nome) => nomesAtivos.has(nome)))
        : null,
    });

    sequencia++;
  }

  if (valoresSetores.length === 0) return [];
  const colaboradoresAtivos = new Set(
    (await listarColaboradoresAtivosPcp()).map(colaborador => colaborador.id)
  );
  const colaboradoresPadrao = await db
    .select({
      setorNome: producaoCapacidadesSetor.setorNome,
      colaboradorId: producaoCapacidadesSetor.colaboradorPadraoId,
      colaboradorNome: producaoCapacidadesSetor.colaboradorPadraoNome,
    })
    .from(producaoCapacidadesSetor)
    .where(inArray(producaoCapacidadesSetor.setorNome, valoresSetores.map(setor => setor.setorNome)));
  const padraoPorSetor = new Map(colaboradoresPadrao.map(item => [item.setorNome, item]));
  const inseridos = await db.insert(producaoSetores).values(valoresSetores.map(setor => {
    const padrao = padraoPorSetor.get(setor.setorNome);
    const padraoAtivo = Boolean(padrao?.colaboradorId && colaboradoresAtivos.has(padrao.colaboradorId));
    return {
      ...setor,
      colaboradorId: padraoAtivo ? padrao?.colaboradorId ?? null : null,
      colaboradorNome: padraoAtivo ? padrao?.colaboradorNome ?? null : null,
    };
  })).returning();
  const historicoAtribuicoes = inseridos
    .filter(setor => setor.colaboradorId && setor.colaboradorNome)
    .map(setor => ({
      ordemId,
      setorId: setor.id,
      tipoAlteracao: "colaborador_setor",
      valorNovo: setor.colaboradorNome,
      motivo: "Colaborador padrão do processo aplicado automaticamente",
      alteradoPor: "Sistema do PCP",
    } satisfies InsertProducaoHistoricoAlteracao));
  if (historicoAtribuicoes.length > 0) {
    await db.insert(producaoHistoricoAltracoes).values(historicoAtribuicoes);
  }
  await recalcularCronogramaPcp(ordemId, dataEntrada);
  return inseridos;
}

// ─── CRUD de Ordens ─────────────────────────────────────────────────────────

function dataErp(data: string | Date | null | undefined): Date | null {
  if (data instanceof Date) {
    if (!Number.isFinite(data.getTime())) return null;
    return new Date(Date.UTC(data.getUTCFullYear(), data.getUTCMonth(), data.getUTCDate(), 12));
  }
  const match = data?.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!match) return null;
  const [, ano, mes, dia] = match;
  const year = Number(ano);
  const month = Number(mes);
  const day = Number(dia);
  if (year < 1000 || month < 1 || month > 12 || day < 1 || day > 31) return null;
  const parsed = new Date(Date.UTC(year, month - 1, day, 12));
  if (
    parsed.getUTCFullYear() !== year ||
    parsed.getUTCMonth() !== month - 1 ||
    parsed.getUTCDate() !== day
  ) return null;
  return parsed;
}

async function salvarPrazoMubiSysCache(osNumero: string, dataEntrega: string | Date | null | undefined): Promise<void> {
  const normalizada = dataErp(dataEntrega);
  if (!normalizada) return;
  const db = await getDb();
  await db.insert(erpOsCache).values({
    numeroOs: osNumero,
    dataEntregaPrevista: normalizada.toISOString().slice(0, 10),
    status: "ativa",
    sincronizadoEm: new Date(),
  }).onConflictDoUpdate({
    target: erpOsCache.numeroOs,
    set: {
      dataEntregaPrevista: normalizada.toISOString().slice(0, 10),
      sincronizadoEm: new Date(),
    },
  });
}

async function buscarPrazoMubiSysCache(osNumero: string): Promise<Date | null> {
  const db = await getDb();
  const [cache] = await db.select({ dataEntregaPrevista: erpOsCache.dataEntregaPrevista })
    .from(erpOsCache)
    .where(eq(erpOsCache.numeroOs, osNumero))
    .limit(1);
  return dataErp(cache?.dataEntregaPrevista);
}

async function calcularAtrasoEntregaMubiSys(
  dataEntregaMubiSys: Date,
  dataConclusao: Date,
): Promise<number> {
  const partesDataConclusao = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Campo_Grande",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(dataConclusao);
  const parte = (tipo: string) => partesDataConclusao.find(item => item.type === tipo)?.value ?? "0";
  const diaDepoisDoPrazo = new Date(Date.UTC(
    dataEntregaMubiSys.getUTCFullYear(),
    dataEntregaMubiSys.getUTCMonth(),
    dataEntregaMubiSys.getUTCDate() + 1,
    12,
  ));
  const diaConclusao = new Date(Date.UTC(
    Number(parte("year")),
    Number(parte("month")) - 1,
    Number(parte("day")),
    12,
  ));
  return calcularDiasUteis(diaDepoisDoPrazo, diaConclusao);
}

type StatusLiberacaoPcp = "aguardando_revisao" | "liberada";

async function salvarEstadoLiberacaoPcp(
  ordemId: number,
  status: StatusLiberacaoPcp,
  usuario: string,
  motivo: string,
): Promise<void> {
  const db = await getDb();
  await db.insert(producaoHistoricoAltracoes).values({
    ordemId,
    setorId: null,
    tipoAlteracao: "pcp_liberacao_producao",
    valorNovo: status,
    motivo,
    alteradoPor: usuario,
  });
}

async function registrarFechamentoPorFaturamento(
  ordemId: number,
  osNumero: string,
  dataFaturamento: Date,
): Promise<void> {
  const db = await getDb();
  const dataFaturamentoIso = dataFaturamento.toISOString().slice(0, 10);
  const [ultimoFechamento] = await db.select({ valorNovo: producaoHistoricoAltracoes.valorNovo })
    .from(producaoHistoricoAltracoes)
    .where(and(
      eq(producaoHistoricoAltracoes.ordemId, ordemId),
      eq(producaoHistoricoAltracoes.tipoAlteracao, "entrega_mubisys_fechada"),
    ))
    .orderBy(desc(producaoHistoricoAltracoes.criadoEm))
    .limit(1);
  if (ultimoFechamento?.valorNovo) {
    try {
      const snapshot = JSON.parse(ultimoFechamento.valorNovo) as { dataFaturamento?: unknown };
      if (snapshot.dataFaturamento === dataFaturamentoIso) return;
    } catch {
      // Substitui snapshots antigos ou inválidos pela data oficial da NF.
    }
  }

  const dataEntregaMubiSys = await buscarPrazoMubiSysCache(osNumero);
  const diasUteisAtrasoEntrega = dataEntregaMubiSys
    ? await calcularAtrasoEntregaMubiSys(dataEntregaMubiSys, dataFaturamento)
    : null;
  await db.insert(producaoHistoricoAltracoes).values({
    ordemId,
    setorId: null,
    tipoAlteracao: "entrega_mubisys_fechada",
    valorNovo: JSON.stringify({
      dataEntregaMubiSys: dataEntregaMubiSys?.toISOString().slice(0, 10) ?? null,
      dataFaturamento: dataFaturamentoIso,
      diasUteisAtrasoEntrega,
    }),
    motivo: "Prazo MubiSys comparado com a data de emissão da NF",
    alteradoPor: "sistema (MubiSys)",
    criadoEm: new Date(),
  });
}

export async function liberarOrdemPcp(
  ordemId: number,
  usuario: { id: string; nome: string },
): Promise<void> {
  const db = await getDb();
  const [ordem] = await db.select().from(producaoOrdens)
    .where(eq(producaoOrdens.id, ordemId))
    .limit(1);
  if (!ordem) throw new Error("O.S. não encontrada no PCP.");
  if (ordem.dataFaturamento || ordem.despachoStatus === "despachado") {
    throw new Error("Esta O.S. já foi concluída pela emissão da NF.");
  }
  const [ultimoEstado] = await db.select({ valorNovo: producaoHistoricoAltracoes.valorNovo })
    .from(producaoHistoricoAltracoes)
    .where(and(
      eq(producaoHistoricoAltracoes.ordemId, ordemId),
      eq(producaoHistoricoAltracoes.tipoAlteracao, "pcp_liberacao_producao"),
    ))
    .orderBy(desc(producaoHistoricoAltracoes.criadoEm))
    .limit(1);
  if (ultimoEstado?.valorNovo === "liberada" || !ultimoEstado) {
    throw new Error("Esta O.S. já está liberada para produção.");
  }
  await recalcularCronogramaPcp(ordemId, new Date());
  await salvarEstadoLiberacaoPcp(
    ordemId,
    "liberada",
    `${usuario.nome} (${usuario.id})`,
    "Supervisor liberou a O.S. após a revisão no PCP",
  );
}

function ordemPcpInput(os: MubiSysOSReal) {
  const descricao = os.nome_trabalho || os.observacao_geral || "";
  return {
    id: String(os.id),
    numero: String(os.sequencial_ordem),
    cliente: { nome: os.cliente || "Cliente Desconhecido", id: String(os.cliente_id) },
    descricao,
    dataCriacao: os.data_cadastro,
    itens: (os.itens || []).map((item) => ({
      descricao: [item.item, item.modelo, item.variacao, item.descricao].filter(Boolean).join(" "),
      material: item.item || undefined,
      modelo: item.modelo || undefined,
      variacao: item.variacao || undefined,
      textosComposicao: textosComposicaoMubiSysItem(item),
    })),
  };
}

async function atualizarSetorExpedicao(
  ordemId: number,
  concluido: boolean,
  dataReferencia: Date,
  usarDataReferenciaComoFim = false,
): Promise<void> {
  const db = await getDb();
  const [expedicao] = await db.select().from(producaoSetores).where(and(
    eq(producaoSetores.ordemId, ordemId),
    eq(producaoSetores.setorNome, "expedicao"),
  )).limit(1);
  if (!expedicao) return;

  const finalizado = expedicao.status === "concluido" || concluido;
  const inicioDespacho = expedicao.cronogramaManual ? (expedicao.dataInicio ?? dataReferencia) : dataReferencia;
  const inicioContagem = new Date(inicioDespacho);
  inicioContagem.setUTCDate(inicioContagem.getUTCDate() - 1);
  const fimPrevistoDespacho = !finalizado && !expedicao.cronogramaManual
    ? await adicionarDiasUteis(inicioContagem, Math.max(1, expedicao.diasAlocados))
    : expedicao.dataFimPrevista;
  await db.update(producaoSetores).set({
    status: finalizado ? "concluido" : "em_andamento",
    dataInicio: inicioDespacho,
    dataFim: finalizado ? (usarDataReferenciaComoFim ? dataReferencia : expedicao.dataFim ?? dataReferencia) : null,
    dataFimPrevista: fimPrevistoDespacho,
    atualizadoEm: new Date(),
  }).where(eq(producaoSetores.id, expedicao.id));
}

/** Cria ou reconcilia uma OS do MubiSys sem duplicar centros ou apagar andamento. */
export async function sincronizarOrdemPcp(
  os: MubiSysOSReal,
  implantadoEm: Date,
  criadoPor = "MubiSys",
): Promise<{ ordem: ProducaoOrdem | null; criada: boolean; ignorada: boolean }> {
  if (!os.sequencial_ordem || os.status?.toLowerCase().includes("cancel")) {
    return { ordem: null, criada: false, ignorada: true };
  }

  const db = await getDb();
  const osNumero = String(os.sequencial_ordem);
  const osInterna = ordemPcpInput(os);
  const snapshotsPcp = await snapshotsPcpDaOS(os.id);
  const materiaisComposicao = await nomesMateriaisComposicaoOS(os.itens ?? []);
  const setoresConfig = identificarSetores(osInterna, [
    ...nomesMateriaisSnapshot(snapshotsPcp),
    ...materiaisComposicao,
  ]);
  setoresConfig.perimetroSoldaM = perimetroSoldaMubiSys(os.itens ?? []) ?? setoresConfig.perimetroSoldaM;
  if (snapshotsPcp.some((snapshot) => (snapshot.soldaProdutividade?.faixas?.length ?? 0) > 0)) setoresConfig.temSolda = true;
  if (snapshotsPcp.some((snapshot) => (numeroFinito(snapshot.pinturaPecas?.pecasPintadas) ?? 0) > 0)) setoresConfig.temPintura = true;
  const dataEntrada = dataErp(os.data_cadastro) ?? dataErp(os.data_aprovacao) ?? new Date();
  const dataFaturamento = dataErp(os.data_faturamento);
  await salvarPrazoMubiSysCache(osNumero, os.data_entrega);
  const { dataPrazo, diasUteisTotais } = await calcularPrazoEntrega(
    dataEntrada,
    setoresConfig.temPintura,
    setoresConfig.temPvcExpandido ?? false,
    setoresConfig.temAcrilico ?? false,
  );
  const ordemAnterior = await getOrdemProducaoPorOS(osNumero);
  void implantadoEm;

  let ordem: ProducaoOrdem;
  let criada = false;
  if (ordemAnterior) {
    const despachoJaConcluido = ordemAnterior.despachoStatus === "despachado";
    const despachoStatus = dataFaturamento || despachoJaConcluido
      ? "despachado"
      : ordemAnterior.despachoStatus;
    const despachoAutomatico = dataFaturamento
      ? true
      : ordemAnterior.despachoAutomatico;

    await db.update(producaoOrdens).set({
      mubisysOsId: os.id,
      clienteNome: os.cliente || ordemAnterior.clienteNome,
      clienteId: String(os.cliente_id || ordemAnterior.clienteId || ""),
      descricaoPedido: os.nome_trabalho || os.observacao_geral || ordemAnterior.descricaoPedido,
      temPintura: setoresConfig.temPintura,
      temPvcExpandido: setoresConfig.temPvcExpandido ?? false,
      temAcrilico: setoresConfig.temAcrilico ?? false,
      temGalvanizado: setoresConfig.temGalvanizado ?? false,
      temInox: setoresConfig.temInox ?? false,
      temPerfil: setoresConfig.temPerfil ?? false,
      temLed: setoresConfig.temLed ?? false,
      temAdesivo: setoresConfig.temAdesivo ?? false,
      temGabarito: setoresConfig.temGabarito ?? false,
      materiaisSolda: setoresConfig.materiaisSolda ?? [],
      dataFaturamento: dataFaturamento ?? ordemAnterior.dataFaturamento,
      despachoStatus,
      despachoAutomatico,
      despachadoEm: dataFaturamento ?? ordemAnterior.despachadoEm,
      atualizadoEm: new Date(),
    }).where(eq(producaoOrdens.id, ordemAnterior.id));
    await criarSetoresOrdem(ordemAnterior.id, setoresConfig, ordemAnterior.dataPrazo, ordemAnterior.diasUteisTotais, ordemAnterior.dataEntrada, {
      reconciliarAutomaticos: true,
    });
    await atualizarCargasSetores(ordemAnterior.id, os.id, snapshotsPcp, setoresConfig.perimetroSoldaM);
    ordem = (await getOrdemProducaoById(ordemAnterior.id)) ?? ordemAnterior;
  } else {
    const despachoStatus = dataFaturamento ? "despachado" : "aguardando_nf";
    const [inserida] = await db.insert(producaoOrdens).values({
      osNumero,
      mubisysOsId: os.id,
      clienteNome: os.cliente || "Cliente Desconhecido",
      clienteId: os.cliente_id ? String(os.cliente_id) : null,
      descricaoPedido: os.nome_trabalho || os.observacao_geral || null,
      dataEntrada,
      dataPrazo,
      diasUteisTotais,
      statusGeral: "nao_iniciado",
      temPintura: setoresConfig.temPintura,
      temPvcExpandido: setoresConfig.temPvcExpandido ?? false,
      temAcrilico: setoresConfig.temAcrilico ?? false,
      temGalvanizado: setoresConfig.temGalvanizado ?? false,
      temInox: setoresConfig.temInox ?? false,
      temPerfil: setoresConfig.temPerfil ?? false,
      temLed: setoresConfig.temLed ?? false,
      temAdesivo: setoresConfig.temAdesivo ?? false,
      temGabarito: setoresConfig.temGabarito ?? false,
      materiaisSolda: setoresConfig.materiaisSolda ?? [],
      dataFaturamento,
      despachoStatus,
      despachoAutomatico: Boolean(dataFaturamento),
      despachadoEm: dataFaturamento,
      criadoPor,
    }).onConflictDoNothing({ target: producaoOrdens.osNumero }).returning();

    if (!inserida) {
      // Outra execução/importação ganhou a corrida pela chave única da OS.
      const concorrente = await getOrdemProducaoPorOS(osNumero);
      if (!concorrente) throw new Error("Não foi possível gravar a OS sincronizada no PCP");
      return sincronizarOrdemPcp(os, implantadoEm, criadoPor);
    }

    criada = true;
    if (!dataFaturamento) {
      await salvarEstadoLiberacaoPcp(
        inserida.id,
        "aguardando_revisao",
        "sistema (MubiSys)",
        "O.S. entrou automaticamente no PCP e aguarda revisão do supervisor",
      );
    }
    await criarSetoresOrdem(inserida.id, setoresConfig, dataPrazo, diasUteisTotais, dataEntrada, {
      reconciliarAutomaticos: true,
    });
    await atualizarCargasSetores(inserida.id, os.id, snapshotsPcp, setoresConfig.perimetroSoldaM);
    ordem = (await getOrdemProducaoById(inserida.id)) ?? inserida;
  }

  if (dataFaturamento) {
    await atualizarSetorExpedicao(ordem.id, true, dataFaturamento, true);
    await registrarFechamentoPorFaturamento(ordem.id, ordem.osNumero, dataFaturamento);
  }
  return { ordem, criada, ignorada: false };
}

export async function editarOrdemPcp(
  ordemId: number,
  dataPrazoIso: string,
  configuracaoSetores: Array<{
    setorNome: string;
    ativo: boolean;
    status: string;
    colaboradorId?: string | null;
    colaboradorNome?: string | null;
  }>,
  usuario: { id: string; nome: string },
): Promise<void> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataPrazoIso)) throw new Error("Informe um prazo de entrega válido.");
  const dataPrazo = new Date(`${dataPrazoIso}T12:00:00.000Z`);
  if (!Number.isFinite(dataPrazo.getTime()) || dataPrazo.toISOString().slice(0, 10) !== dataPrazoIso) {
    throw new Error("Informe um prazo de entrega válido.");
  }
  const nomesPermitidos = new Set(Object.keys(SETORES_CONFIG));
  const setoresPorNome = new Map(configuracaoSetores.map((setor) => [setor.setorNome, setor]));
  if (setoresPorNome.size !== configuracaoSetores.length
    || configuracaoSetores.some((setor) => !nomesPermitidos.has(setor.setorNome))
    || [...nomesPermitidos].some((nome) => !setoresPorNome.has(nome))) {
    throw new Error("A lista de setores está incompleta ou contém uma etapa inválida/duplicada.");
  }
  const setoresAtivos = configuracaoSetores.filter((setor) => setor.ativo).map((setor) => setor.setorNome);
  if (!setoresAtivos.includes("projeto") || !setoresAtivos.includes("expedicao")) {
    throw new Error("Projeto e expedição são etapas obrigatórias no PCP.");
  }
  const statusPermitidos = new Set(["nao_iniciado", "em_andamento", "concluido", "atrasado", "bloqueado"]);
  if (configuracaoSetores.some((setor) => !statusPermitidos.has(setor.status))) {
    throw new Error("O status de uma etapa não é reconhecido.");
  }

  const db = await getDb();
  const [ordem] = await db.select().from(producaoOrdens).where(eq(producaoOrdens.id, ordemId)).limit(1);
  if (!ordem) throw new Error("O.S. não encontrada.");
  if (ordem.despachoStatus === "despachado") throw new Error("Uma O.S. já despachada não pode ser editada no PCP.");

  const selecionados = new Set(setoresAtivos);
  const setoresConfig: SetoresConfig = {
    temProjeto: true,
    temCorteLaser: selecionados.has("corte_laser"),
    temCorteRouter: selecionados.has("corte_router"),
    temImpressaoAdesivo: selecionados.has("impressao_adesivo"),
    temImpressaoGabarito: selecionados.has("impressao_gabarito"),
    temImpressao3D: selecionados.has("impressao_3d"),
    temDobra: selecionados.has("dobra_perfil"),
    temSolda: selecionados.has("solda"),
    temPintura: selecionados.has("pintura"),
    temMontagem: selecionados.has("montagem"),
    temExpedicao: true,
    temCorteLaserCO2: selecionados.has("corte_laser_co2"),
    temPvcExpandido: false,
    temAcrilico: false,
    temGalvanizado: false,
    temInox: false,
    temPerfil: false,
    temLed: false,
    temAdesivo: selecionados.has("impressao_adesivo"),
    temGabarito: selecionados.has("impressao_gabarito"),
  };
  await criarSetoresOrdem(ordemId, setoresConfig, dataPrazo, Math.max(0, await calcularDiasUteis(ordem.dataEntrada, dataPrazo)), ordem.dataEntrada, {
    // Registra tambÃ©m as escolhas desmarcadas como inativas para que uma
    // sincronizaÃ§Ã£o futura nÃ£o as reative silenciosamente.
    setoresForcados: [...nomesPermitidos],
  });

  const setoresExistentes = await db.select().from(producaoSetores).where(eq(producaoSetores.ordemId, ordemId));
  const atualizacoesHistorico: InsertProducaoHistoricoAlteracao[] = [];
  for (const setor of setoresExistentes) {
    const configuracao = setoresPorNome.get(setor.setorNome);
    const ativo = selecionados.has(setor.setorNome);
    const temAtribuicaoEnviada = configuracao != null && Object.hasOwn(configuracao, "colaboradorId");
    const status = ativo ? (configuracao?.status as ProducaoSetor["status"] ?? setor.status) : setor.status;
    if (setor.ativo !== ativo) {
      atualizacoesHistorico.push({
        ordemId,
        setorId: setor.id,
        tipoAlteracao: "setor_ativo",
        valorAnterior: setor.ativo ? "incluído" : "fora do fluxo",
        valorNovo: ativo ? "incluído" : "fora do fluxo",
        motivo: "Ajuste manual dos setores da O.S. no PCP",
        alteradoPor: `${usuario.nome} (${usuario.id})`,
      });
    }
    if (ativo && setor.status !== status) {
      atualizacoesHistorico.push({
        ordemId,
        setorId: setor.id,
        tipoAlteracao: "status_setor",
        valorAnterior: setor.status,
        valorNovo: status,
        motivo: "Ajuste manual do andamento da etapa no PCP",
        alteradoPor: `${usuario.nome} (${usuario.id})`,
      });
    }
    if (ativo && temAtribuicaoEnviada && (setor.colaboradorId !== (configuracao?.colaboradorId ?? null)
      || setor.colaboradorNome !== (configuracao?.colaboradorNome ?? null))) {
      atualizacoesHistorico.push({
        ordemId,
        setorId: setor.id,
        tipoAlteracao: "colaborador_setor",
        valorAnterior: setor.colaboradorNome ?? setor.colaboradorId,
        valorNovo: configuracao?.colaboradorNome ?? configuracao?.colaboradorId ?? null,
        motivo: "Atribuição ou troca do colaborador responsável pelo processo no PCP",
        alteradoPor: `${usuario.nome} (${usuario.id})`,
      });
    }
    await db.update(producaoSetores).set({
      ativo,
      configManual: true,
      status,
      ...(ativo && temAtribuicaoEnviada ? {
        colaboradorId: configuracao?.colaboradorId ?? null,
        colaboradorNome: configuracao?.colaboradorNome ?? null,
      } : {}),
      dataFim: status === "concluido" ? (setor.dataFim ?? new Date()) : null,
      atualizadoEm: new Date(),
    }).where(eq(producaoSetores.id, setor.id));
  }
  const nomesAtivos = new Set(setoresAtivos);
  for (const setor of setoresExistentes) {
    const dependencias = (SETORES_CONFIG[setor.setorNome]?.dependeDe ?? []).filter((nome) => nomesAtivos.has(nome));
    await db.update(producaoSetores).set({ dependeDe: dependencias.length > 0 ? JSON.stringify(dependencias) : null })
      .where(eq(producaoSetores.id, setor.id));
  }
  await recalcularCronogramaPcp(ordemId, ordem.dataEntrada);

  const setoresSelecionados = configuracaoSetores.filter((setor) => setor.ativo);
  const statusGeral: ProducaoOrdem["statusGeral"] = setoresSelecionados.length > 0
    && setoresSelecionados.every((setor) => setor.status === "concluido")
    ? "concluido"
    : setoresSelecionados.some((setor) => setor.status === "atrasado")
      ? "atrasado"
      : setoresSelecionados.some((setor) => setor.status === "em_andamento" || setor.status === "bloqueado")
        ? "em_andamento"
        : "nao_iniciado";
  const diasUteisTotais = Math.max(0, await calcularDiasUteis(ordem.dataEntrada, dataPrazo));
  await db.update(producaoOrdens).set({
    dataPrazo,
    diasUteisTotais,
    statusGeral,
    atualizadoEm: new Date(),
  }).where(eq(producaoOrdens.id, ordemId));
  if (ordem.dataPrazo.toISOString().slice(0, 10) !== dataPrazoIso) {
    atualizacoesHistorico.push({
      ordemId,
      setorId: null,
      tipoAlteracao: "prazo_entrega",
      valorAnterior: ordem.dataPrazo.toISOString().slice(0, 10),
      valorNovo: dataPrazoIso,
      motivo: "Ajuste manual do prazo de entrega no PCP",
      alteradoPor: `${usuario.nome} (${usuario.id})`,
    });
  }
  if (atualizacoesHistorico.length > 0) await db.insert(producaoHistoricoAltracoes).values(atualizacoesHistorico);
}

/** Registra a saída do PCP com usuário e data; a autorização é imposta no router. */
export async function marcarOrdemComoDespachada(
  ordemId: number,
  usuario: { id: string; nome: string },
): Promise<ProducaoOrdem & { dataEntregaMubiSys: Date | null; diasUteisAtrasoEntrega: number | null }> {
  const db = await getDb();
  const ordem = await getOrdemProducaoById(ordemId);
  if (!ordem) throw new Error("Ordem de produção não encontrada");
  if (!ordem.dataFaturamento) throw new Error("A ordem só pode ser despachada após a emissão da NF");
  if (ordem.despachoStatus === "despachado") {
    const dataEntregaMubiSys = await buscarPrazoMubiSysCache(ordem.osNumero);
    return { ...ordem, dataEntregaMubiSys, diasUteisAtrasoEntrega: null };
  }

  const agora = ordem.dataFaturamento;
  const dataEntregaMubiSys = await buscarPrazoMubiSysCache(ordem.osNumero);
  const diasUteisAtrasoEntrega = dataEntregaMubiSys
    ? await calcularAtrasoEntregaMubiSys(dataEntregaMubiSys, agora)
    : null;
  await db.transaction(async (tx) => {
    await tx.update(producaoOrdens).set({
      despachoStatus: "despachado",
      despachoAutomatico: false,
      despachadoEm: agora,
      despachadoPorId: usuario.id,
      despachadoPorNome: usuario.nome,
      atualizadoEm: agora,
    }).where(eq(producaoOrdens.id, ordemId));
    await tx.insert(producaoHistoricoAltracoes).values({
      ordemId,
      setorId: null,
      tipoAlteracao: "entrega_mubisys_fechada",
      valorNovo: JSON.stringify({
        dataEntregaMubiSys: dataEntregaMubiSys?.toISOString().slice(0, 10) ?? null,
        dataFaturamento: agora.toISOString().slice(0, 10),
        diasUteisAtrasoEntrega,
      }),
      motivo: "Snapshot do prazo MubiSys na confirmação de despacho",
      alteradoPor: `${usuario.nome} (${usuario.id})`,
      criadoEm: agora,
    });
  });
  await atualizarSetorExpedicao(ordemId, true, agora, true);
  return {
    ...((await getOrdemProducaoById(ordemId)) ?? ordem),
    dataEntregaMubiSys,
    diasUteisAtrasoEntrega,
  };
}

/** Marca uma O.S. como concluída manualmente no PCP, mantendo seus dados e histórico. */
export async function concluirOrdemManualPcp(
  ordemId: number,
  usuario: { id: string; nome: string },
): Promise<{ osNumero: string; jaConcluida: boolean }> {
  const db = await getDb();
  return db.transaction(async (tx) => {
    const [ordem] = await tx.select({
      id: producaoOrdens.id,
      osNumero: producaoOrdens.osNumero,
      statusGeral: producaoOrdens.statusGeral,
    }).from(producaoOrdens).where(eq(producaoOrdens.id, ordemId)).limit(1);
    if (!ordem) throw new Error("O.S. não encontrada no PCP.");
    if (ordem.statusGeral === "concluido") {
      return { osNumero: ordem.osNumero, jaConcluida: true };
    }

    const agora = new Date();
    const [atualizada] = await tx.update(producaoOrdens).set({
      statusGeral: "concluido",
      atualizadoEm: agora,
    }).where(and(
      eq(producaoOrdens.id, ordemId),
      ne(producaoOrdens.statusGeral, "concluido"),
    )).returning({ id: producaoOrdens.id });
    if (!atualizada) return { osNumero: ordem.osNumero, jaConcluida: true };
    await tx.insert(producaoHistoricoAltracoes).values({
      ordemId,
      setorId: null,
      tipoAlteracao: "conclusao_manual",
      valorAnterior: ordem.statusGeral,
      valorNovo: "concluido",
      motivo: "Conclusão manual pelo calendário comparativo do PCP",
      alteradoPor: `${usuario.nome} (${usuario.id})`,
      criadoEm: agora,
    });
    return { osNumero: ordem.osNumero, jaConcluida: false };
  });
}

export async function criarOrdemProducao(input: InsertProducaoOrdem): Promise<ProducaoOrdem | null> {
  const db = await getDb();
  try {
    const [resultado] = await db.insert(producaoOrdens).values(input).returning({ id: producaoOrdens.id });
    if (!input.dataFaturamento) {
      await salvarEstadoLiberacaoPcp(
        resultado.id,
        "aguardando_revisao",
        input.criadoPor ? `sistema (${input.criadoPor})` : "sistema (PCP)",
        "O.S. entrou automaticamente no PCP e aguarda revisão do supervisor",
      );
    }
    return getOrdemProducaoById(resultado.id);
  } catch (error) {
    console.error("[PCP] Erro ao criar ordem:", safeErrorType(error));
    return null;
  }
}

export async function getOrdemProducaoById(id: number): Promise<ProducaoOrdem | null> {
  const db = await getDb();
  try {
    const resultado = await db.select().from(producaoOrdens).where(eq(producaoOrdens.id, id)).limit(1);
    return resultado[0] || null;
  } catch (error) {
    console.error("[PCP] Erro ao buscar ordem:", safeErrorType(error));
    return null;
  }
}

export async function getOrdemProducaoPorOS(osNumero: string): Promise<ProducaoOrdem | null> {
  const db = await getDb();
  try {
    const resultado = await db.select().from(producaoOrdens).where(eq(producaoOrdens.osNumero, osNumero)).limit(1);
    return resultado[0] || null;
  } catch (error) {
    console.error("[PCP] Erro ao buscar ordem por OS:", safeErrorType(error));
    return null;
  }
}

export async function listarOrdensProducao(filtro?: { status?: string; cliente?: string }): Promise<Array<ProducaoOrdem & {
  setores: ProducaoSetor[];
  dataEntregaMubiSys: Date | null;
  statusLiberacaoPcp: StatusLiberacaoPcp;
  liberadaEm: Date | null;
}>> {
  const db = await getDb();
  try {
    const conditions: any[] = [];
    if (filtro?.status) conditions.push(eq(producaoOrdens.statusGeral, filtro.status as any));
    if (filtro?.cliente) conditions.push(eq(producaoOrdens.clienteNome, filtro.cliente));
    conditions.push(isNull(producaoOrdens.dataFaturamento));
    if (!filtro?.status) conditions.push(ne(producaoOrdens.statusGeral, "concluido"));
    const ordens = await db.select().from(producaoOrdens).where(and(...conditions)).orderBy(desc(producaoOrdens.criadoEm));
    if (ordens.length === 0) return [];

    const [setores, prazos, historicosLiberacao] = await Promise.all([
      db.select().from(producaoSetores).where(inArray(producaoSetores.ordemId, ordens.map((ordem) => ordem.id))),
      db.select({ numeroOs: erpOsCache.numeroOs, dataEntregaPrevista: erpOsCache.dataEntregaPrevista })
        .from(erpOsCache)
        .where(inArray(erpOsCache.numeroOs, ordens.map((ordem) => ordem.osNumero))),
      db.select({
        ordemId: producaoHistoricoAltracoes.ordemId,
        valorNovo: producaoHistoricoAltracoes.valorNovo,
        criadoEm: producaoHistoricoAltracoes.criadoEm,
      }).from(producaoHistoricoAltracoes).where(and(
        inArray(producaoHistoricoAltracoes.ordemId, ordens.map((ordem) => ordem.id)),
        eq(producaoHistoricoAltracoes.tipoAlteracao, "pcp_liberacao_producao"),
      )).orderBy(desc(producaoHistoricoAltracoes.criadoEm)),
    ]);
    const prazoPorOs = new Map(prazos.map((prazo) => [prazo.numeroOs, dataErp(prazo.dataEntregaPrevista)]));
    const liberacaoPorOrdem = new Map<number, { status: StatusLiberacaoPcp; liberadaEm: Date | null }>();
    for (const historico of historicosLiberacao) {
      if (liberacaoPorOrdem.has(historico.ordemId)) continue;
      const status: StatusLiberacaoPcp = historico.valorNovo === "aguardando_revisao"
        ? "aguardando_revisao"
        : "liberada";
      liberacaoPorOrdem.set(historico.ordemId, {
        status,
        liberadaEm: status === "liberada" ? historico.criadoEm : null,
      });
    }
    const setoresPorOrdem = new Map<number, ProducaoSetor[]>();
    for (const setor of setores) {
      const lista = setoresPorOrdem.get(setor.ordemId) ?? [];
      lista.push(setor);
      setoresPorOrdem.set(setor.ordemId, lista);
    }
    return ordens.map((ordem) => ({
      ...ordem,
      setores: setoresPorOrdem.get(ordem.id) ?? [],
      dataEntregaMubiSys: prazoPorOs.get(ordem.osNumero) ?? null,
      statusLiberacaoPcp: liberacaoPorOrdem.get(ordem.id)?.status ?? "liberada",
      liberadaEm: liberacaoPorOrdem.get(ordem.id)?.liberadaEm ?? null,
    }));
  } catch (error) {
    console.error("[PCP] Erro ao listar ordens:", safeErrorType(error));
    return [];
  }
}

export async function atualizarDataEntregaMubiSysPcp(
  ordemId: number,
  dataEntrega: string | Date | null | undefined,
): Promise<boolean> {
  const db = await getDb();
  const [ordem] = await db.select({ osNumero: producaoOrdens.osNumero })
    .from(producaoOrdens)
    .where(and(
    eq(producaoOrdens.id, ordemId),
    ne(producaoOrdens.despachoStatus, "despachado"),
  )).limit(1);
  if (!ordem || !dataErp(dataEntrega)) return false;
  await salvarPrazoMubiSysCache(ordem.osNumero, dataEntrega);
  return true;
}

export type OrdemDespachadaPcp = ProducaoOrdem & {
  dataConclusaoPcp: Date | null;
  dataEntregaMubiSys: Date | null;
  diasUteisAtrasoEntrega: number | null;
  prazoHistoricoSalvo: boolean;
};

export async function listarOrdensDespachadas(
  dataInicial: Date,
  dataFinal: Date,
): Promise<OrdemDespachadaPcp[]> {
  const db = await getDb();
  const ordens = await db.select().from(producaoOrdens)
    .where(and(
      isNotNull(producaoOrdens.dataFaturamento),
      gte(producaoOrdens.dataFaturamento, dataInicial),
      lte(producaoOrdens.dataFaturamento, dataFinal),
    ))
    .orderBy(desc(producaoOrdens.dataFaturamento))
    .limit(1000);
  if (ordens.length === 0) return [];

  const numerosOs = ordens.map((ordem) => ordem.osNumero);
  const ids = ordens.map((ordem) => ordem.id);
  const [prazos, historicos] = await Promise.all([
    db.select({ numeroOs: erpOsCache.numeroOs, dataEntregaPrevista: erpOsCache.dataEntregaPrevista })
      .from(erpOsCache).where(inArray(erpOsCache.numeroOs, numerosOs)),
    db.select({ ordemId: producaoHistoricoAltracoes.ordemId, valorNovo: producaoHistoricoAltracoes.valorNovo })
      .from(producaoHistoricoAltracoes)
      .where(and(
        inArray(producaoHistoricoAltracoes.ordemId, ids),
        eq(producaoHistoricoAltracoes.tipoAlteracao, "entrega_mubisys_fechada"),
      ))
      .orderBy(desc(producaoHistoricoAltracoes.criadoEm)),
  ]);
  const prazoAtualPorOs = new Map(prazos.map((prazo) => [prazo.numeroOs, dataErp(prazo.dataEntregaPrevista)]));
  const dataConclusaoPorOrdem = new Map(ordens.map((ordem) => [ordem.id, ordem.dataFaturamento]));
  const snapshotPorOrdem = new Map<number, { dataEntregaMubiSys: Date | null; diasUteisAtrasoEntrega: number | null }>();
  for (const historico of historicos) {
    if (snapshotPorOrdem.has(historico.ordemId) || !historico.valorNovo) continue;
    try {
      const valor = JSON.parse(historico.valorNovo) as {
        dataEntregaMubiSys?: unknown;
        dataFaturamento?: unknown;
        diasUteisAtrasoEntrega?: unknown;
      };
      const dataConclusao = dataConclusaoPorOrdem.get(historico.ordemId);
      if (!dataConclusao || valor.dataFaturamento !== dataConclusao.toISOString().slice(0, 10)) continue;
      const data = typeof valor.dataEntregaMubiSys === "string" ? dataErp(valor.dataEntregaMubiSys) : null;
      const atraso = typeof valor.diasUteisAtrasoEntrega === "number" && Number.isFinite(valor.diasUteisAtrasoEntrega)
        ? valor.diasUteisAtrasoEntrega
        : null;
      snapshotPorOrdem.set(historico.ordemId, { dataEntregaMubiSys: data, diasUteisAtrasoEntrega: atraso });
    } catch {
      // Ignora registros de histórico inválidos e usa o prazo disponível no cache.
    }
  }

  return await Promise.all(ordens.map(async (ordem) => {
    const snapshot = snapshotPorOrdem.get(ordem.id);
    const dataConclusaoPcp = ordem.dataFaturamento;
    const dataEntregaMubiSys = snapshot
      ? snapshot.dataEntregaMubiSys
      : prazoAtualPorOs.get(ordem.osNumero) ?? null;
    const diasUteisAtrasoEntrega = snapshot
      ? snapshot.diasUteisAtrasoEntrega
      : dataConclusaoPcp && dataEntregaMubiSys
        ? await calcularAtrasoEntregaMubiSys(dataEntregaMubiSys, dataConclusaoPcp)
        : null;
    return {
      ...ordem,
      dataConclusaoPcp,
      dataEntregaMubiSys,
      diasUteisAtrasoEntrega,
      prazoHistoricoSalvo: Boolean(snapshot),
    };
  }));
}

export async function listarOrdensAtivasParaReclassificar(aposId: number, limite: number): Promise<ProducaoOrdem[]> {
  const db = await getDb();
  const filtros = [ne(producaoOrdens.despachoStatus, "despachado")];
  if (aposId > 0) filtros.push(gt(producaoOrdens.id, aposId));
  return db.select().from(producaoOrdens)
    .where(and(...filtros))
    .orderBy(asc(producaoOrdens.id))
    .limit(limite);
}

// ─── Alertas ────────────────────────────────────────────────────────────────

export async function listarCapacidadesPcp() {
  const db = await getDb();
  const padroes = Object.entries(PCP_SETOR_MEDIDAS).map(([setorNome, medida]) => ({
    setorNome,
    capacidadeDia: "0",
    unidade: medida.unidade,
  }));
  await db.insert(producaoCapacidadesSetor).values(padroes).onConflictDoNothing({ target: producaoCapacidadesSetor.setorNome });
  const registros = await db.select().from(producaoCapacidadesSetor);
  return registros.map((registro) => ({ ...registro, rotulo: PCP_SETOR_MEDIDAS[registro.setorNome]?.rotulo ?? registro.setorNome }));
}

export async function listarColaboradoresAtivosPcp() {
  const db = await getDb();
  const [linha] = await db
    .select({ configuracao: estudioConfiguracoes.configuracaoJson })
    .from(estudioConfiguracoes)
    .where(eq(estudioConfiguracoes.id, ESTUDIO_CONFIGURACAO_ID))
    .limit(1);
  const registro = lerRegistroPrecificacaoCompartilhada(linha?.configuracao);
  return registro ? listarColaboradoresAtivosPrecificacao(registro.state) : [];
}

export async function salvarCapacidadePcp(setorNome: string, capacidadeDia: number, usuario: string) {
  const medida = PCP_SETOR_MEDIDAS[setorNome];
  if (!medida) throw new Error("Setor do calendário não reconhecido.");
  const db = await getDb();
  const [registro] = await db.insert(producaoCapacidadesSetor).values({
    setorNome,
    capacidadeDia: capacidadeDia.toFixed(4),
    unidade: medida.unidade,
    atualizadoPor: usuario,
    atualizadoEm: new Date(),
  }).onConflictDoUpdate({
    target: producaoCapacidadesSetor.setorNome,
    set: { capacidadeDia: capacidadeDia.toFixed(4), unidade: medida.unidade, atualizadoPor: usuario, atualizadoEm: new Date() },
  }).returning();
  return registro;
}

export async function salvarColaboradorPadraoPcp(
  setorNome: string,
  colaborador: { id: string; nome: string } | null,
  usuario: string,
) {
  const db = await getDb();
  const medida = PCP_SETOR_MEDIDAS[setorNome];
  if (!medida) {
    const [processo] = await db.select({ id: pcpProcessos.id })
      .from(pcpProcessos)
      .where(eq(pcpProcessos.chave, setorNome))
      .limit(1);
    if (!processo) throw new Error("Setor do PCP não reconhecido.");
  }
  const unidade = medida?.unidade ?? "un";
  const [registro] = await db.insert(producaoCapacidadesSetor).values({
    setorNome,
    capacidadeDia: "0",
    unidade,
    colaboradorPadraoId: colaborador?.id ?? null,
    colaboradorPadraoNome: colaborador?.nome ?? null,
    atualizadoPor: usuario,
    atualizadoEm: new Date(),
  }).onConflictDoUpdate({
    target: producaoCapacidadesSetor.setorNome,
    set: {
      colaboradorPadraoId: colaborador?.id ?? null,
      colaboradorPadraoNome: colaborador?.nome ?? null,
      atualizadoPor: usuario,
      atualizadoEm: new Date(),
    },
  }).returning();
  return registro;
}

export async function salvarCargaManualPcp(setorId: number, carga: number, usuario: { id: string; nome: string }) {
  const db = await getDb();
  const [setor] = await db.select().from(producaoSetores).where(eq(producaoSetores.id, setorId)).limit(1);
  if (!setor || !setor.ativo) throw new Error("Etapa de produção ativa não encontrada.");
  await db.update(producaoSetores).set({
    cargaPrevista: carga.toFixed(4),
    cargaManual: true,
    cargaFonte: "manual",
    atualizadoEm: new Date(),
  }).where(eq(producaoSetores.id, setorId));
  await db.insert(producaoHistoricoAltracoes).values({
    ordemId: setor.ordemId,
    setorId,
    tipoAlteracao: "carga_setor",
    valorAnterior: `${setor.cargaPrevista} ${setor.cargaUnidade}`,
    valorNovo: `${carga.toFixed(4)} ${setor.cargaUnidade}`,
    motivo: "Ajuste manual da carga prevista no calendário do PCP",
    alteradoPor: `${usuario.nome} (${usuario.id})`,
  });
  return { success: true };
}

export async function reagendarSetorPcp(setorId: number, dataInicioIso: string, usuario: { id: string; nome: string }) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dataInicioIso)) throw new Error("Informe uma data válida.");
  const dataInicio = new Date(`${dataInicioIso}T12:00:00.000Z`);
  if (!Number.isFinite(dataInicio.getTime()) || dataInicio.toISOString().slice(0, 10) !== dataInicioIso) {
    throw new Error("Informe uma data válida.");
  }
  const db = await getDb();
  const [setor] = await db.select().from(producaoSetores).where(eq(producaoSetores.id, setorId)).limit(1);
  const etapasOrdem = setor ? (await db.select().from(producaoSetores).where(eq(producaoSetores.ordemId, setor.ordemId))).filter((etapa) => etapa.ativo) : [];
  if (!setor || !setor.ativo) throw new Error("Etapa de produção ativa não encontrada.");
  if (setor.status === "concluido") throw new Error("Uma etapa concluída não pode ser reagendada.");
  if (dataInicio.getUTCDay() === 0 || dataInicio.getUTCDay() === 6) throw new Error("Escolha um dia útil para iniciar a etapa.");

  // A função comum conta a partir do dia seguinte; recuamos um dia para que
  // o início escolhido também conte dentro da duração preservada.
  const inicioContagem = new Date(dataInicio);
  inicioContagem.setUTCDate(inicioContagem.getUTCDate() - 1);
  const dataFim = await adicionarDiasUteis(inicioContagem, Math.max(1, setor.diasAlocados));
  const dataFimIso = dataFim.toISOString().slice(0, 10);
  const dataChave = (date: Date) => date.toISOString().slice(0, 10);
  const lerDependencias = (etapa: ProducaoSetor): string[] => {
    try {
      const parsed = etapa.dependeDe ? JSON.parse(etapa.dependeDe) : [];
      return Array.isArray(parsed) ? parsed.filter((valor): valor is string => typeof valor === "string") : [];
    } catch {
      return [];
    }
  };
  const datasInicioDeps = lerDependencias(setor).map((nome) => etapasOrdem.find((etapa) => etapa.setorNome === nome)?.dataFimPrevista).filter((data): data is Date => !!data);
  const inicioMaisTarde = datasInicioDeps.map(dataChave).sort().at(-1);
  if (inicioMaisTarde && dataInicioIso < inicioMaisTarde) {
    throw new Error(`Esta etapa depende de outro setor e não pode começar antes de ${inicioMaisTarde}.`);
  }
  const dependentes = etapasOrdem.filter((etapa) => lerDependencias(etapa).includes(setor.setorNome));
  for (const dependente of dependentes) {
    const inicioDependente = dependente.dataInicio ?? dependente.dataFimPrevista;
    if (dataFimIso > dataChave(inicioDependente)) {
      throw new Error(`A etapa ${dependente.setorNome} depende deste setor. Reagende-a para ${dataFimIso} ou depois antes de mover esta etapa.`);
    }
  }
  await db.update(producaoSetores).set({ dataInicio, dataFimPrevista: dataFim, cronogramaManual: true, atualizadoEm: new Date() })
    .where(eq(producaoSetores.id, setorId));
  await db.insert(producaoHistoricoAltracoes).values({
    ordemId: setor.ordemId,
    setorId,
    tipoAlteracao: "prazo_setor",
    valorAnterior: `${setor.dataInicio?.toISOString().slice(0, 10) ?? ""}/${setor.dataFimPrevista.toISOString().slice(0, 10)}`,
    valorNovo: `${dataInicioIso}/${dataFimIso}`,
    motivo: "Reagendamento por arraste no calendário do PCP",
    alteradoPor: `${usuario.nome} (${usuario.id})`,
  });
  return { success: true, dataInicio: dataInicioIso, dataFim: dataFimIso };
}

export async function criarAlerta(input: InsertProducaoAlerta): Promise<void> {
  const db = await getDb();
  try {
    await db.insert(producaoAlertas).values(input);
  } catch (error) {
    console.error("[PCP] Erro ao criar alerta:", safeErrorType(error));
  }
}

export async function verificarAtrasos(ordemId: number): Promise<void> {
  const db = await getDb();
  const hoje = new Date();

  try {
    const setores = (await db.select().from(producaoSetores).where(eq(producaoSetores.ordemId, ordemId))).filter((setor) => setor.ativo);

    for (const setor of setores) {
      if (setor.status === "concluido") continue;

      const diasRestantes = Math.floor((setor.dataFimPrevista.getTime() - hoje.getTime()) / (1000 * 60 * 60 * 24));

      if (diasRestantes < 0) {
        // Atrasado
        await criarAlerta({
          ordemId,
          setorId: setor.id,
          tipoAlerta: "atrasado",
          descricao: `Setor ${setor.setorNome} está ${Math.abs(diasRestantes)} dias atrasado`,
        });
      } else if (diasRestantes <= 1) {
        // Em risco
        await criarAlerta({
          ordemId,
          setorId: setor.id,
          tipoAlerta: "em_risco",
          descricao: `Setor ${setor.setorNome} está em risco de atraso (${diasRestantes} dias restantes)`,
        });

        // Atualizar flag de risco
        await db.update(producaoSetores).set({ emRisco: true }).where(eq(producaoSetores.id, setor.id));
      }
    }
  } catch (error) {
    console.error("[PCP] Erro ao verificar atrasos:", safeErrorType(error));
  }
}

// ─── Motivos de Atraso ──────────────────────────────────────────────────────

export async function seedMotivosAtraso(): Promise<void> {
  const db = await getDb();
  const motivosPadrao = [
    "Falta de material",
    "Máquina quebrada/manutenção",
    "Falta de mão de obra",
    "Retrabalho necessário",
    "Espera por setor anterior",
    "Problema com cliente",
    "Outro",
  ];

  await db.insert(motivosAtraso)
    .values(motivosPadrao.map(motivo => ({ motivo, ativo: true })))
    .onConflictDoNothing({ target: motivosAtraso.motivo });
}

export async function listarMotivosAtraso(): Promise<any[]> {
  const db = await getDb();
  try {
    return await db.select().from(motivosAtraso).where(eq(motivosAtraso.ativo, true));
  } catch (error) {
    console.error("[PCP] Erro ao listar motivos:", safeErrorType(error));
    return [];
  }
}

// ─── Deletar Ordem ──────────────────────────────────────────────────────────

export async function deletarOrdemProducao(ordemId: number): Promise<boolean> {
  const db = await getDb();
  try {
    // Deletar alertas associados
    await db.delete(producaoAlertas).where(eq(producaoAlertas.ordemId, ordemId));
    
    // Deletar histórico de alterações
    await db.delete(producaoHistoricoAltracoes).where(eq(producaoHistoricoAltracoes.ordemId, ordemId));
    
    // Deletar setores
    await db.delete(producaoSetores).where(eq(producaoSetores.ordemId, ordemId));
    
    // Deletar ordem
    await db.delete(producaoOrdens).where(eq(producaoOrdens.id, ordemId));
    
    console.log("[PCP] Production order deleted.");
    return true;
  } catch (error) {
    console.error("[PCP] Erro ao deletar ordem:", safeErrorType(error));
    return false;
  }
}
import { buscarOSPorNumero, type MubiSysOS as MubiSysOSReal } from "../integrations/mubisys-client";
