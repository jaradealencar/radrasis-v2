import { and, eq, gte, lte, desc } from "drizzle-orm";
import { getDb as getApplicationDb } from "./db";
import { safeErrorType } from "./db-connection";
import {
  producaoOrdens,
  producaoSetores,
  producaoAlertas,
  producaoHistoricoAltracoes,
  feriados,
  motivosAtraso,
  InsertProducaoOrdem,
  InsertProducaoSetor,
  InsertProducaoAlerta,
  InsertProducaoHistoricoAlteracao,
  ProducaoOrdem,
  ProducaoSetor,
} from "../../drizzle/schema";

async function getDb() {
  const db = await getApplicationDb();
  if (!db) throw new Error("DATABASE_URL not set");
  return db;
}

// ─── Feriados (Cálculo de Dias Úteis) ────────────────────────────────────────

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
  dataFaturamento?: string | null;
  itens?: Array<{
    descricao: string;
    material?: string;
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
      dataFaturamento: os.data_faturamento,
      itens: (os.itens || []).map((item) => ({
        descricao: item.descricao || item.item,
        material: item.item,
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
}

export function identificarSetores(os: MubiSysOS): SetoresConfig {
  const descricao = (os.descricao || "").toLowerCase();
  const itensDesc = (os.itens || []).map(i => (i.descricao || "").toLowerCase()).join(" ");
  const texto = `${descricao} ${itensDesc}`.toLowerCase();
  const textoParaImpressao3D = `${texto} ${(os.itens || []).map(i => i.material || "").join(" ")}`
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  return {
    temProjeto: true, // Todos têm projeto
    temCorteLaser: /galvanizado|inox|metal/.test(texto),
    temCorteRouter: /pvc expandido|router/.test(texto),
    temImpressaoAdesivo: /adesivo/.test(texto),
    temImpressaoGabarito: /gabarito/.test(texto),
    temImpressao3D: /impress.{0,16}3d|imprimir.{0,16}3d|3d.{0,16}(?:impress|print)/.test(textoParaImpressao3D),
    temDobra: /perfil|dobra|galvanizado|inox/.test(texto),
    temSolda: /galvanizado|inox|solda/.test(texto),
    temPintura: /pintura|pintado|pintar/.test(texto),
    temMontagem: /led|montagem|montar/.test(texto),
    temExpedicao: true, // Todos têm expedição
    temCorteLaserCO2: /galvanizado|inox|metal/.test(texto),
    temPvcExpandido: /pvc expandido/.test(texto),
    temAcrilico: /acrilico|acr/.test(texto),
    temGalvanizado: /galvanizado/.test(texto),
    temInox: /inox/.test(texto),
    temPerfil: /perfil/.test(texto),
    temLed: /led/.test(texto),
    temAdesivo: /adesivo/.test(texto),
    temGabarito: /gabarito/.test(texto),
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
  montagem: { dias: 2, dependeDe: ["projeto", "corte_laser", "corte_router", "impressao_adesivo", "impressao_gabarito", "impressao_3d", "dobra_perfil", "solda", "pintura"] },
  expedicao: { dias: 2, dependeDe: ["montagem"] },
};

export async function criarSetoresOrdem(
  ordemId: number,
  setoresConfig: SetoresConfig,
  dataPrazoFinal: Date,
  diasUteisTotais: number,
  dataEntrada: Date
): Promise<ProducaoSetor[]> {
  const db = await getDb();
  const setoresCriados: ProducaoSetor[] = [];
  const setoresAtivos: string[] = [];

  // Determinar quais setores serão criados
  if (setoresConfig.temProjeto) setoresAtivos.push("projeto");
  if (setoresConfig.temCorteLaser) setoresAtivos.push("corte_laser");
  if (setoresConfig.temCorteRouter) setoresAtivos.push("corte_router");
  if (setoresConfig.temCorteLaserCO2) setoresAtivos.push("corte_laser_co2");
  if (setoresConfig.temImpressaoAdesivo) setoresAtivos.push("impressao_adesivo");
  if (setoresConfig.temImpressaoGabarito) setoresAtivos.push("impressao_gabarito");
  if (setoresConfig.temImpressao3D) setoresAtivos.push("impressao_3d");
  if (setoresConfig.temDobra) setoresAtivos.push("dobra_perfil");
  if (setoresConfig.temSolda) setoresAtivos.push("solda");
  if (setoresConfig.temPintura) setoresAtivos.push("pintura");
  if (setoresConfig.temMontagem) setoresAtivos.push("montagem");
  if (setoresConfig.temExpedicao) setoresAtivos.push("expedicao");

  // Distribuir dias úteis entre setores
  // Começar um dia após entrada
  let dataAtual = new Date(dataEntrada);
  dataAtual.setDate(dataAtual.getDate() + 1);
  
  let sequencia = 1;
  const setoresMap: Record<string, { dataInicio: Date; dataFim: Date; dias: number }> = {};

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

  // Segunda passada: inserir no banco de dados
  for (const setor of setoresAtivos) {
    const config = SETORES_CONFIG[setor];
    if (!config || !setoresMap[setor]) continue;

    const { dataInicio, dataFim, dias } = setoresMap[setor];

    const [resultado] = await db.insert(producaoSetores).values({
      ordemId,
      setorNome: setor,
      sequencia,
      status: "nao_iniciado",
      diasAlocados: dias,
      dataFimPrevista: dataFim,
      dependeDe: config.dependeDe.length > 0 ? JSON.stringify(config.dependeDe) : null,
    }).returning();

    if (resultado) {
      setoresCriados.push(resultado);
    }

    sequencia++;
  }

  return setoresCriados;
}

// ─── CRUD de Ordens ─────────────────────────────────────────────────────────

export async function criarOrdemProducao(input: InsertProducaoOrdem): Promise<ProducaoOrdem | null> {
  const db = await getDb();
  try {
    const [resultado] = await db.insert(producaoOrdens).values(input).returning({ id: producaoOrdens.id });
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

export async function listarOrdensProducao(filtro?: { status?: string; cliente?: string }): Promise<ProducaoOrdem[]> {
  const db = await getDb();
  try {
    const conditions: any[] = [];
    if (filtro?.status) conditions.push(eq(producaoOrdens.statusGeral, filtro.status as any));
    if (filtro?.cliente) conditions.push(eq(producaoOrdens.clienteNome, filtro.cliente));
    const baseQuery = db.select().from(producaoOrdens);
    const finalQuery = conditions.length > 0 ? (baseQuery as any).where(and(...conditions)) : baseQuery;
    return await finalQuery.orderBy(desc(producaoOrdens.criadoEm));
  } catch (error) {
    console.error("[PCP] Erro ao listar ordens:", safeErrorType(error));
    return [];
  }
}

// ─── Alertas ────────────────────────────────────────────────────────────────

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
    const setores = await db.select().from(producaoSetores).where(eq(producaoSetores.ordemId, ordemId));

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
import { buscarOSPorNumero, listarOSMubiSys, type MubiSysOS as MubiSysOSReal } from "../integrations/mubisys-client";
