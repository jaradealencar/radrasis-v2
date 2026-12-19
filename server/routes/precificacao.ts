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
import { auth } from "../_core/auth";
import { getDb } from "../db/db";

const papeisGerenciadores = new Set(["admin", "master", "gestor"]);
const nomesMeses = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];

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
      const mesesAnoCorrente = linhas
        .map((linha) => ({
          mes: linha.mes,
          ano: linha.ano,
          faturamento: Number(linha.faturamento),
          indiceMes: linha.ano * 12 + linha.mes - 1,
        }))
        .filter((linha) =>
          Number.isInteger(linha.mes) && linha.mes >= 1 && linha.mes <= 12 &&
          linha.ano === anoAtual && linha.indiceMes < mesAtual &&
          Number.isFinite(linha.faturamento) && linha.faturamento > 0,
        )
        .sort((a, b) => a.indiceMes - b.indiceMes);
      const soma = mesesAnoCorrente.reduce((total, linha) => total + linha.faturamento, 0);
      const faturamentoMedio = mesesAnoCorrente.length
        ? Math.round((soma / mesesAnoCorrente.length + Number.EPSILON) * 100) / 100
        : null;
      const primeiroMes = mesesAnoCorrente[0];
      const ultimoMes = mesesAnoCorrente[mesesAnoCorrente.length - 1];
      const periodo = primeiroMes && ultimoMes
        ? primeiroMes.ano === ultimoMes.ano
          ? `${nomesMeses[primeiroMes.mes - 1]}–${nomesMeses[ultimoMes.mes - 1]}/${ultimoMes.ano}`
          : `${nomesMeses[primeiroMes.mes - 1]}/${primeiroMes.ano}–${nomesMeses[ultimoMes.mes - 1]}/${ultimoMes.ano}`
        : "";

      res.setHeader("Cache-Control", "private, no-store");
      res.setHeader("Vary", "Cookie");
      return res.json({
        faturamentoMedio,
        periodo,
        quantidadeMeses: mesesAnoCorrente.length,
        meses: mesesAnoCorrente.map(({ mes, ano, faturamento }) => ({ mes, ano, faturamento })),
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
