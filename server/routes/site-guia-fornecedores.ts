/**
 * Site público do Guia de Fornecedores ("Encontre parceiros mais próximos de você"), servido
 * pelo próprio radrasis num domínio à parte (hoje acheigrafica.com).
 *
 * Antes era um projeto separado na Vercel que chamava a API daqui por CORS. Agora a página
 * estática mora em `client/public/guia/` (vai para `dist/public/guia/` no build) e, quando a
 * requisição chega por um dos hosts do guia, este middleware entrega só ela:
 *
 * - `/` (e `/index.html`) → a página; `/profile-view.mjs` → o módulo do perfil;
 * - `/api/publico/guia-fornecedores*` → segue para as rotas públicas de sempre (mesma origem);
 * - qualquer outro caminho → redireciona para `/`, e outra API responde 404. O sistema interno
 *   (login, tRPC, páginas React) não fica exposto pelo domínio do guia.
 *
 * Hosts configuráveis em GUIA_FORNECEDORES_HOSTS (lista separada por vírgula). O domínio também
 * precisa estar nos Domains do app no Coolify e no DNS.
 */
import fs from "node:fs";
import path from "node:path";
import type { Express, Request } from "express";

const HOSTS_PADRAO = "acheigrafica.com,www.acheigrafica.com";
const PREFIXO_API_PUBLICA = "/api/publico/guia-fornecedores";

export function hostsDoGuia(valor: string | undefined = process.env.GUIA_FORNECEDORES_HOSTS): Set<string> {
  return new Set(
    (valor?.trim() ? valor : HOSTS_PADRAO)
      .split(",")
      .map(host => host.trim().toLowerCase())
      .filter(Boolean),
  );
}

/** `dist/public/guia` em produção; `client/public/guia` no `yarn dev` e nos testes. */
function pastaDoGuia(): string {
  const candidatas = [
    path.resolve(process.cwd(), "dist", "public", "guia"),
    path.resolve(process.cwd(), "client", "public", "guia"),
  ];
  return candidatas.find(pasta => fs.existsSync(path.join(pasta, "index.html"))) ?? candidatas[1];
}

export function ehHostDoGuia(req: Request, hosts: Set<string>): boolean {
  return hosts.has((req.hostname ?? "").toLowerCase());
}

export function registrarSiteGuiaFornecedores(app: Express) {
  const hosts = hostsDoGuia();
  const pasta = pastaDoGuia();

  app.use((req, res, next) => {
    if (!ehHostDoGuia(req, hosts)) return next();
    if (req.path === PREFIXO_API_PUBLICA || req.path.startsWith(`${PREFIXO_API_PUBLICA}/`)) return next();
    if (req.path.startsWith("/api/")) return res.status(404).json({ erro: "Não encontrado." });
    if (req.method !== "GET" && req.method !== "HEAD") return res.sendStatus(405);

    if (req.path === "/profile-view.mjs") {
      return res.type("application/javascript").sendFile(path.join(pasta, "profile-view.mjs"));
    }
    if (req.path === "/" || req.path === "/index.html") {
      res.setHeader("Cache-Control", "no-cache");
      return res.sendFile(path.join(pasta, "index.html"));
    }
    return res.redirect(302, "/");
  });
}
