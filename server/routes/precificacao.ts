import { fromNodeHeaders } from "better-auth/node";
import type { Express } from "express";
import fs from "node:fs/promises";
import path from "node:path";
import { eq } from "drizzle-orm";
import { estudioConfiguracoes } from "../../drizzle/schema";
import {
  ESTUDIO_CONFIGURACAO_ID,
  ehObjetoJson,
} from "../services/estudioConfigCompartilhada";
import { lerRegistroPrecificacaoCompartilhada } from "../services/precificacaoCompartilhada";
import { auth } from "../_core/auth";
import { getDb } from "../db/db";

const papeisGerenciadores = new Set(["admin", "master", "gestor"]);

export function registrarRotaCalculadoraPrecificacao(app: Express): void {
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
