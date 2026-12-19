import { fromNodeHeaders } from "better-auth/node";
import type { Express, Request, Response } from "express";
import fs from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { estudioConfiguracoes, financeiroMensal } from "../../drizzle/schema";
import {
  ESTUDIO_CONFIGURACAO_ID,
  ehObjetoJson,
} from "../services/estudioConfigCompartilhada";
import { lerRegistroPrecificacaoCompartilhada } from "../services/precificacaoCompartilhada";
import {
  calcularFaturamentoAnualReferencia,
  calcularFaturamentoMedioAnoReferencia,
} from "../services/precificacaoBase";
import { listarOSMubiSys, type MubiSysOS } from "../integrations/mubisys-client";
import { auth } from "../_core/auth";
import { getDb } from "../db/db";

const papeisGerenciadores = new Set(["admin", "master", "gestor"]);
const nomesMeses = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const TTL_FATURAMENTO_MUBISYS_MS = 6 * 60 * 60 * 1000;
type FaturamentoMubiSysMes = { faturamento: number; ordens: number };
type ReceitaReferenciaMes = {
  mes: number;
  ano: number;
  faturamento: number;
  origem: "Painel Financeiro" | "MubiSys";
  indiceMes: number;
};
const cacheFaturamentoMubiSys = new Map<string, { expiraEm: number; resultado: FaturamentoMubiSysMes }>();
const consultasFaturamentoMubiSys = new Map<string, Promise<FaturamentoMubiSysMes | null>>();

function formatarDataMes(mes: number, ano: number, ultimoDia: boolean): string {
  const dia = ultimoDia ? new Date(Date.UTC(ano, mes, 0)).getUTCDate() : 1;
  return `${ano}-${String(mes).padStart(2, "0")}-${String(dia).padStart(2, "0")}`;
}

function osNormalMubiSys(os: MubiSysOS): boolean {
  const tipo = (os.tipo ?? "").toLowerCase();
  const status = (os.status ?? "").toLowerCase();
  return !tipo.startsWith("retrabalho") && tipo !== "amostra" && tipo !== "cortesia" && status !== "cancelada";
}

async function buscarFaturamentoMubiSys(mes: number, ano: number): Promise<FaturamentoMubiSysMes | null> {
  const chave = `${ano}-${String(mes).padStart(2, "0")}`;
  const cache = cacheFaturamentoMubiSys.get(chave);
  if (cache && cache.expiraEm > Date.now()) return cache.resultado;
  const emAndamento = consultasFaturamentoMubiSys.get(chave);
  if (emAndamento) return emAndamento;

  const consulta = (async () => {
    const { itens, completo } = await listarOSMubiSys({
      status: "TODOS",
      filtrodata: "APROVACAO",
      datainicial: formatarDataMes(mes, ano, false),
      datafinal: formatarDataMes(mes, ano, true),
    });
    if (!completo) return null;
    const ordens = itens.filter(osNormalMubiSys);
    const centavos = ordens.reduce((total, os) => {
      const valorTotal = Number(os.valor_total) || 0;
      const desconto = Number((os as MubiSysOS & { valor_desconto?: number | string }).valor_desconto) || 0;
      return total + Math.round((valorTotal - desconto) * 100);
    }, 0);
    const resultado = { faturamento: centavos / 100, ordens: ordens.length };
    cacheFaturamentoMubiSys.set(chave, { expiraEm: Date.now() + TTL_FATURAMENTO_MUBISYS_MS, resultado });
    return resultado;
  })();
  consultasFaturamentoMubiSys.set(chave, consulta);
  try {
    return await consulta;
  } finally {
    consultasFaturamentoMubiSys.delete(chave);
  }
}

async function verificarAcessoPrecificacao(req: Request, res: Response): Promise<boolean> {
  const sessao = await auth.api
    .getSession({ headers: fromNodeHeaders(req.headers) })
    .catch(() => null);
  if (!sessao) {
    res.status(401).send("Entre no Radrasis para consultar o faturamento.");
    return false;
  }
  if (papeisGerenciadores.has(sessao.user.role ?? "")) return true;

  const db = await getDb();
  if (!db) {
    res.status(503).send("A página está temporariamente indisponível.");
    return false;
  }
  const [acesso] = await db
    .select({ configuracao: estudioConfiguracoes.configuracaoJson })
    .from(estudioConfiguracoes)
    .where(eq(estudioConfiguracoes.id, ESTUDIO_CONFIGURACAO_ID))
    .limit(1);
  const registro = lerRegistroPrecificacaoCompartilhada(acesso?.configuracao);
  const podeAbrir =
    ehObjetoJson(acesso?.configuracao) &&
    (registro?.createdBy === sessao.user.id ||
      registro?.sharedWith.includes(sessao.user.id));
  if (!podeAbrir) {
    res.status(403).send("Peça ao responsável para compartilhar a página.");
    return false;
  }
  return true;
}

export function registrarRotaCalculadoraPrecificacao(app: Express): void {
  app.get("/api/precificacao/faturamento-referencia", async (req, res) => {
    if (!(await verificarAcessoPrecificacao(req, res))) return;

    try {
      const db = await getDb();
      if (!db) return res.status(503).json({ erro: "Dados financeiros indisponíveis." });
      const linhas = await db
        .select({ mes: financeiroMensal.mes, ano: financeiroMensal.ano, faturamento: financeiroMensal.faturamentoOficial })
        .from(financeiroMensal);
      const agora = new Date();
      const mesAtual = agora.getUTCFullYear() * 12 + agora.getUTCMonth();
      const anoAtual = agora.getUTCFullYear();
      const faturamentosPorMes = new Map<number, { mes: number; ano: number; faturamento: number | null; origem: "Painel Financeiro" | "MubiSys" }>();
      linhas.forEach((linha) => {
        if (!Number.isInteger(linha.mes) || linha.mes < 1 || linha.mes > 12 || !Number.isInteger(linha.ano)) return;
        const faturamento = linha.faturamento == null ? null : Number(linha.faturamento);
        if (faturamento !== null && (!Number.isFinite(faturamento) || faturamento < 0)) return;
        faturamentosPorMes.set(linha.ano * 12 + linha.mes - 1, {
          mes: linha.mes,
          ano: linha.ano,
          faturamento,
          origem: "Painel Financeiro",
        });
      });
      const mesesAnoCorrente: ReceitaReferenciaMes[] = linhas
        .map((linha) => ({
          mes: linha.mes,
          ano: linha.ano,
          faturamento: Number(linha.faturamento),
          origem: "Painel Financeiro" as const,
          indiceMes: linha.ano * 12 + linha.mes - 1,
        }))
        .filter((linha) =>
          Number.isInteger(linha.mes) && linha.mes >= 1 && linha.mes <= 12 &&
          linha.ano === anoAtual && linha.indiceMes < mesAtual &&
          Number.isFinite(linha.faturamento) && linha.faturamento > 0,
        )
        .sort((a, b) => a.indiceMes - b.indiceMes);

      let avisoMubiSys: string | null = null;
      const mesMaisRecenteFechado = agora.getUTCMonth();
      if (mesMaisRecenteFechado > 0 && anoAtual >= 2020 && anoAtual <= 2030) {
        const existeNoFinanceiro = mesesAnoCorrente.some((linha) => linha.mes === mesMaisRecenteFechado);
        if (!existeNoFinanceiro) {
          try {
            const vendaMubiSys = await buscarFaturamentoMubiSys(mesMaisRecenteFechado, anoAtual);
            if (vendaMubiSys && vendaMubiSys.ordens > 0 && vendaMubiSys.faturamento > 0) {
              mesesAnoCorrente.push({
                mes: mesMaisRecenteFechado,
                ano: anoAtual,
                faturamento: vendaMubiSys.faturamento,
                origem: "MubiSys",
                indiceMes: anoAtual * 12 + mesMaisRecenteFechado - 1,
              });
              faturamentosPorMes.set(anoAtual * 12 + mesMaisRecenteFechado - 1, {
                mes: mesMaisRecenteFechado,
                ano: anoAtual,
                faturamento: vendaMubiSys.faturamento,
                origem: "MubiSys",
              });
              mesesAnoCorrente.sort((a, b) => a.indiceMes - b.indiceMes);
            } else if (!vendaMubiSys) {
              avisoMubiSys = "Consulta do MubiSys incompleta; a média considera somente os meses lançados no Painel Financeiro.";
            } else {
              avisoMubiSys = "MubiSys não encontrou faturamento normal no mês pendente; a média usa somente os meses do Painel Financeiro.";
            }
          } catch {
            avisoMubiSys = "MubiSys indisponível; a média considera somente os meses lançados no Painel Financeiro.";
          }
        }
      }
      const soma = mesesAnoCorrente.reduce((total, linha) => total + linha.faturamento, 0);
      const faturamentoMedio = mesesAnoCorrente.length
        ? Math.round((soma / mesesAnoCorrente.length + Number.EPSILON) * 100) / 100
        : null;
      const primeiroMes = mesesAnoCorrente[0];
      const ultimoMes = mesesAnoCorrente[mesesAnoCorrente.length - 1];
      const fontes = [...new Set(mesesAnoCorrente.map((linha) => linha.origem))];
      const fonte = fontes.length > 1 ? "Painel Financeiro + MubiSys" : fontes[0] ?? "Painel Financeiro";
      const periodo = primeiroMes && ultimoMes
        ? primeiroMes.ano === ultimoMes.ano
          ? `${nomesMeses[primeiroMes.mes - 1]}–${nomesMeses[ultimoMes.mes - 1]}/${ultimoMes.ano}`
          : `${nomesMeses[primeiroMes.mes - 1]}/${primeiroMes.ano}–${nomesMeses[ultimoMes.mes - 1]}/${ultimoMes.ano}`
        : "";
      const faturamentoAnual = calcularFaturamentoAnualReferencia(
        [...faturamentosPorMes.values()],
        agora,
      );
      const faturamentoMedio2026 = calcularFaturamentoMedioAnoReferencia(
        [...faturamentosPorMes.values()],
        2026,
        agora,
      );

      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("Vary", "Cookie");
      return res.json({
        faturamentoMedio,
        periodo,
        fonte,
        avisoMubiSys,
        quantidadeMeses: mesesAnoCorrente.length,
        meses: mesesAnoCorrente.map(({ mes, ano, faturamento, origem }) => ({ mes, ano, faturamento, origem })),
        faturamentoAnual: faturamentoAnual.faturamentoAnual,
        mesesAnuaisEsperados: faturamentoAnual.mesesEsperados,
        mesesAnuaisDisponiveis: faturamentoAnual.mesesDisponiveis,
        mesesAnuaisFaltantes: faturamentoAnual.mesesFaltantes,
        periodoAnual: faturamentoAnual.periodo,
        fonteAnual: faturamentoAnual.fonte,
        faturamentoMedio2026: faturamentoMedio2026.faturamentoMedio,
        meses2026Disponiveis: faturamentoMedio2026.mesesDisponiveis,
        meses2026Esperados: faturamentoMedio2026.mesesEsperados,
        meses2026Faltantes: faturamentoMedio2026.mesesFaltantes,
        periodo2026: faturamentoMedio2026.periodo,
        fonte2026: faturamentoMedio2026.fonte,
      });
    } catch {
      return res.status(503).json({ erro: "Não foi possível consultar o faturamento oficial." });
    }
  });

  app.get("/api/precificacao/calculadora", async (req, res) => {
    const sessao = await auth.api
      .getSession({ headers: fromNodeHeaders(req.headers) })
      .catch(() => null);
    if (!sessao)
      return res.status(401).send("Entre no Radrasis para abrir esta página.");

    if (!papeisGerenciadores.has(sessao.user.role ?? "")) {
      const db = await getDb();
      if (!db)
        return res
          .status(503)
          .send("A página está temporariamente indisponível.");
      const [acesso] = await db
        .select({ configuracao: estudioConfiguracoes.configuracaoJson })
        .from(estudioConfiguracoes)
        .where(eq(estudioConfiguracoes.id, ESTUDIO_CONFIGURACAO_ID))
        .limit(1);
      const registro = lerRegistroPrecificacaoCompartilhada(
        acesso?.configuracao
      );
      const podeAbrir =
        ehObjetoJson(acesso?.configuracao) &&
        (registro?.createdBy === sessao.user.id ||
          registro?.sharedWith.includes(sessao.user.id));
      if (!podeAbrir)
        return res
          .status(403)
          .send(
            "Peça ao responsável para compartilhar a página com sua conta."
          );
    }

    try {
      const arquivo = path.resolve(
        process.cwd(),
        "server",
        "assets",
        "cpq-tempos-processos.html"
      );
      const html = await fs.readFile(arquivo, "utf8");
      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("Vary", "Cookie");
      res.setHeader("Content-Security-Policy", "frame-ancestors 'self'");
      return res.type("html").send(html);
    } catch {
      return res
        .status(503)
        .send("A página está temporariamente indisponível.");
    }
  });
}
