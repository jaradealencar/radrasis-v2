import { eq } from "drizzle-orm";
import { pcpSincronizacao } from "../../drizzle/schema";
import { getDb } from "../db/db";
import { safeErrorType } from "../db/db-connection";
import { listarOSMubiSys, MubiSysError, type MubiSysOS } from "../integrations/mubisys-client";
import { sincronizarOrdemPcp } from "../db/pcp-helpers";

const INTERVALO_MS = 5 * 60 * 1000;
const MESES_BACKFILL_POR_CICLO = 2;
const PRIMEIRA_DATA_BACKFILL = "2000-01-01";

class MubiSysListagemIncompletaError extends Error {
  constructor(tipo: "CADASTRO" | "FATURAMENTO") {
    super(`A listagem MubiSys de ${tipo} veio incompleta`);
    this.name = "MubiSysListagemIncompletaError";
  }
}

function categoriaFalhaSincronizacao(erro: unknown): string {
  if (erro instanceof MubiSysError) {
    return erro.status > 0
      ? `MubiSys HTTP ${erro.status}${erro.contexto ? ` (${erro.contexto})` : ""}`
      : "MubiSys sem resposta";
  }
  if (erro instanceof MubiSysListagemIncompletaError) {
    return "MubiSys listagem incompleta";
  }
  return safeErrorType(erro);
}

let iniciado = false;
let timer: NodeJS.Timeout | null = null;
let cicloAtual: Promise<void> | null = null;

function formatarData(data: Date): string {
  return data.toISOString().slice(0, 10);
}

function hojeUtc(): Date {
  const agora = new Date();
  return new Date(Date.UTC(agora.getUTCFullYear(), agora.getUTCMonth(), agora.getUTCDate(), 12));
}

function adicionarDias(data: Date, dias: number): Date {
  const resultado = new Date(data);
  resultado.setUTCDate(resultado.getUTCDate() + dias);
  return resultado;
}

function proximoMes(data: Date): Date {
  return new Date(Date.UTC(data.getUTCFullYear(), data.getUTCMonth() + 1, 1, 12));
}

function inicioDaJanelaBackfill(data: Date, meses: number): Date {
  return new Date(Date.UTC(data.getUTCFullYear(), data.getUTCMonth() + meses, 1, 12));
}

async function obterControle() {
  const db = await getDb();
  if (!db) throw new Error("DATABASE_URL não configurada para sincronização do PCP");
  await db.insert(pcpSincronizacao).values({
    id: 1,
    proximaDataBackfill: new Date(`${PRIMEIRA_DATA_BACKFILL}T12:00:00.000Z`),
  }).onConflictDoNothing({ target: pcpSincronizacao.id });
  const [controle] = await db.select().from(pcpSincronizacao).where(eq(pcpSincronizacao.id, 1)).limit(1);
  if (!controle) throw new Error("Não foi possível inicializar o controle de sincronização do PCP");
  return { db, controle };
}

export async function obterStatusSincronizacaoPcp() {
  const { controle } = await obterControle();
  return {
    implantadoEm: controle.implantadoEm,
    proximaDataBackfill: controle.proximaDataBackfill,
    backfillConcluidoEm: controle.backfillConcluidoEm,
    ultimaExecucaoEm: controle.ultimaExecucaoEm,
    ultimaFalha: controle.ultimaFalha,
    ordensUltimaExecucao: controle.ordensUltimaExecucao,
  };
}

async function importarJanela(
  itens: MubiSysOS[],
  implantadoEm: Date,
): Promise<{ criadas: number; ignoradas: number }> {
  let criadas = 0;
  let ignoradas = 0;
  for (const os of itens) {
    const resultado = await sincronizarOrdemPcp(os, implantadoEm);
    if (resultado.criada) criadas++;
    if (resultado.ignorada) ignoradas++;
  }
  return { criadas, ignoradas };
}

async function sincronizarJanela(
  tipo: "CADASTRO" | "FATURAMENTO",
  inicio: Date,
  fim: Date,
  implantadoEm: Date,
): Promise<{ criadas: number; ignoradas: number }> {
  const resultado = await listarOSMubiSys({
    status: "TODOS",
    filtrodata: tipo,
    datainicial: formatarData(inicio),
    datafinal: formatarData(fim),
  });
  if (!resultado.completo) throw new MubiSysListagemIncompletaError(tipo);
  return importarJanela(resultado.itens, implantadoEm);
}

async function executarCiclo(): Promise<void> {
  if (cicloAtual) return cicloAtual;
  cicloAtual = (async () => {
    const inicio = Date.now();
    const hoje = hojeUtc();
    let dbFalha: Awaited<ReturnType<typeof getDb>> = null;
    let cursorFalha = new Date(`${PRIMEIRA_DATA_BACKFILL}T12:00:00.000Z`);
    let criadas = 0;
    let ignoradas = 0;

    try {
      const controleInicial = await obterControle();
      const { db, controle } = controleInicial;
      dbFalha = db;
      cursorFalha = controle.proximaDataBackfill;
      // Reconsulta datas recentes para absorver atrasos de publicação no ERP.
      const inicioRecente = adicionarDias(hoje, -2);
      const vendas = await sincronizarJanela("CADASTRO", inicioRecente, hoje, controle.implantadoEm);
      criadas += vendas.criadas;
      ignoradas += vendas.ignoradas;
      const faturadas = await sincronizarJanela("FATURAMENTO", inicioRecente, hoje, controle.implantadoEm);
      criadas += faturadas.criadas;
      ignoradas += faturadas.ignoradas;

      let cursor = controle.proximaDataBackfill;
      let mesesLidos = 0;
      while (cursor <= hoje && mesesLidos < MESES_BACKFILL_POR_CICLO) {
        const inicio = cursor;
        const fimProximo = inicioDaJanelaBackfill(inicio, 1);
        const fim = adicionarDias(fimProximo, -1);
        const fimEfetivo = fim > hoje ? hoje : fim;
        const historico = await sincronizarJanela("CADASTRO", inicio, fimEfetivo, controle.implantadoEm);
        criadas += historico.criadas;
        ignoradas += historico.ignoradas;
        const proximoCursor = proximoMes(inicio);
        await db.update(pcpSincronizacao).set({
          proximaDataBackfill: proximoCursor,
        }).where(eq(pcpSincronizacao.id, 1));
        cursor = proximoCursor;
        cursorFalha = cursor;
        mesesLidos++;
      }

      const backfillConcluido = cursor > hoje;
      await db.update(pcpSincronizacao).set({
        proximaDataBackfill: cursor,
        backfillConcluidoEm: backfillConcluido ? (controle.backfillConcluidoEm ?? new Date()) : null,
        ultimaExecucaoEm: new Date(),
        ultimaFalha: null,
        ordensUltimaExecucao: criadas,
      }).where(eq(pcpSincronizacao.id, 1));

      console.log("[SCHEDULER-PCP] Ciclo concluído", {
        ordensCriadas: criadas,
        ordensIgnoradas: ignoradas,
        mesesBackfill: mesesLidos,
        backfillConcluido,
        proximaDataBackfill: formatarData(cursor),
        tempoExecucaoMs: Date.now() - inicio,
      });
    } catch (erro) {
      const falha = categoriaFalhaSincronizacao(erro);
      if (dbFalha) {
        try {
          await dbFalha.update(pcpSincronizacao).set({
            ultimaExecucaoEm: new Date(),
            ultimaFalha: falha,
            ordensUltimaExecucao: criadas,
          }).where(eq(pcpSincronizacao.id, 1));
        } catch (erroAoRegistrar) {
          console.error("[SCHEDULER-PCP] Falha ao persistir o erro do ciclo", safeErrorType(erroAoRegistrar));
        }
      }
      console.error("[SCHEDULER-PCP] Ciclo incompleto", {
        ordensCriadas: criadas,
        ordensIgnoradas: ignoradas,
        tipoErro: falha,
        proximaDataBackfill: formatarData(cursorFalha),
      });
    }
  })().finally(() => {
    cicloAtual = null;
  });
  return cicloAtual;
}

function agendar(atrasoMs: number): void {
  timer = setTimeout(() => {
    const inicio = Date.now();
    void executarCiclo().finally(() => agendar(Math.max(0, INTERVALO_MS - (Date.now() - inicio))));
  }, atrasoMs);
  timer.unref();
}

/** Uma réplica do app executa a sincronização idempotente a cada cinco minutos. */
export function startPcpAutomatico(): void {
  if (process.env.NODE_ENV !== "production" || iniciado) return;
  iniciado = true;
  console.log("[SCHEDULER-PCP] Ativo; primeira sincronização em 15s e repetição a cada 5min");
  agendar(15_000);
}
