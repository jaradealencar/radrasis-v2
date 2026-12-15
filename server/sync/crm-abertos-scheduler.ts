/**
 * Agendador de segurança para manter quentes as propostas abertas do CRM no
 * processo de vida longa do Coolify. O QStash pode continuar como gatilho externo;
 * este ciclo interno garante novas tentativas mesmo se o schedule remoto for
 * removido, ficar pausado ou apontar para um domínio antigo.
 */

import { safeErrorType } from "../db/db-connection";
import { sincronizarCrmAbertos } from "./scheduled-sync-crm-abertos";

const ATRASO_INICIAL_MS = 15_000;
const INTERVALO_MS = 10 * 60 * 1000;

let iniciado = false;
let timer: NodeJS.Timeout | null = null;

function agendarProximaExecucao(atrasoMs: number): void {
  timer = setTimeout(() => {
    void executarCiclo();
  }, atrasoMs);
  timer.unref();
}

async function executarCiclo(): Promise<void> {
  const inicio = Date.now();
  try {
    const resultado = await sincronizarCrmAbertos();
    if (!resultado.ok) {
      console.error("[SCHEDULER-CRM-ABERTOS] Sincronização incompleta", {
        fatiasConcluidas: resultado.fatias.length,
        tempoExecucaoMs: resultado.tempoExecucaoMs,
        tipoErro: resultado.erro ? "falha_na_sincronizacao" : null,
      });
    } else {
      console.log("[SCHEDULER-CRM-ABERTOS] Sincronização concluída", {
        fatias: resultado.fatias.length,
        quantidadeNoCache: resultado.quantidade,
        tempoExecucaoMs: Date.now() - inicio,
      });
    }
  } catch (erro) {
    console.error("[SCHEDULER-CRM-ABERTOS] Falha no ciclo", safeErrorType(erro));
  } finally {
    agendarProximaExecucao(INTERVALO_MS);
  }
}

/** Inicia uma única vez e apenas no processo de produção. */
export function startCrmAbertosScheduler(): void {
  if (process.env.NODE_ENV !== "production" || iniciado) return;
  iniciado = true;
  console.log("[SCHEDULER-CRM-ABERTOS] Ativo; primeira execução em 15s e repetição a cada 10min");
  agendarProximaExecucao(ATRASO_INICIAL_MS);
}
