import "dotenv/config";
import express, { type Express } from "express";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { createExpressMiddleware } from "@trpc/server/adapters/express";
import { toNodeHandler } from "better-auth/node";
import { auth } from "./auth";
import { appRouter } from "../routers";
import { createContext } from "./context";

/**
 * Monta o Express com toda a API (auth, tRPC, cron) e devolve o app.
 *
 * Não importa `./vite` nem chama `listen()`: servir o client (Vite em dev,
 * estático em produção) e subir o processo são responsabilidades do
 * bootstrap em `./index.ts`. Os testes montam o app por aqui sem servidor.
 */
export async function createApp(): Promise<Express> {
  const app = express();

  // Confiar no proxy reverso: faz req.ip / req.protocol refletirem o cliente
  // real. Em produção a requisição passa por dois proxies — Cloudflare
  // (DNS em modo Proxied) e o Traefik do Coolify —, então são 2 saltos.
  // Com 1, req.ip virava o IP da borda da Cloudflare e usuários diferentes
  // dividiam o mesmo balde do rate limiting (inclusive o de login).
  // TRUST_PROXY_HOPS sobrescreve, se a topologia mudar.
  const trustProxyHops = Number.parseInt(process.env.TRUST_PROXY_HOPS ?? "2", 10);
  app.set("trust proxy", Number.isFinite(trustProxyHops) && trustProxyHops >= 0 ? trustProxyHops : 2);

  // ── Segurança: Headers HTTP (helmet) ─────────────────────────────────────
  // Adiciona automaticamente: X-Frame-Options, X-XSS-Protection, HSTS,
  // X-Content-Type-Options, Referrer-Policy e outros headers de proteção.
  app.use(
    helmet({
      contentSecurityPolicy: false, // Vite/React gerencia o CSP em dev
      crossOriginEmbedderPolicy: false, // Necessário para recursos externos (mapas, fontes)
    })
  );

  // ── Segurança: Rate Limiting ──────────────────────────────────────────────
  // MemoryStore do `express-rate-limit`: conta por processo. Vale porque o
  // app roda como um único processo Node de vida longa (Coolify). Se um dia
  // houver mais de uma réplica, cada uma terá o seu contador — aí é preciso
  // um store compartilhado (Redis).
  {
    // Limite geral: 300 requisições por minuto por IP (proteção contra DDoS/scraping)
    const generalLimiter = rateLimit({
      windowMs: 60 * 1000,
      max: 300,
      standardHeaders: true,
      legacyHeaders: false,
      message: {
        error: "Muitas requisições. Tente novamente em alguns instantes.",
      },
    });
    app.use("/api", generalLimiter);

    // Limite estrito para login: 10 tentativas por minuto por IP (proteção contra brute-force)
    const loginLimiter = rateLimit({
      windowMs: 60 * 1000,
      max: 10,
      standardHeaders: true,
      legacyHeaders: false,
      message: {
        error:
          "Muitas tentativas de login. Aguarde 1 minuto e tente novamente.",
      },
    });
    app.use("/api/auth/sign-in", loginLimiter);
    app.use("/api/auth/sign-up", loginLimiter);
  }

  // Site público do Guia de Fornecedores no domínio próprio (acheigrafica.com): nesse host só
  // a página do guia e a API pública dele respondem. Ver server/routes/site-guia-fornecedores.ts.
  const { registrarSiteGuiaFornecedores } = await import("../routes/site-guia-fornecedores");
  registrarSiteGuiaFornecedores(app);

  // Processamento de imagem autenticado. As rotas leem o corpo binário antes dos
  // parsers JSON, com limites próprios para a foto.
  const { registrarRotasRedesenhoLetraCaixa } =
    await import("../routes/letra-caixa-redesenho");
  registrarRotasRedesenhoLetraCaixa(app);

  // Importação do espelho em bytes CSV/XLSX (registrada antes dos parsers JSON).
  const { registrarRotasEstudioMubiSysEspelho } =
    await import("../routes/estudio-mubisys-espelho");
  registrarRotasEstudioMubiSysEspelho(app);

  // ── Better Auth + body parser ─────────────────────────────────────────────
  // `toNodeHandler` lê o corpo do stream, então precisa vir ANTES do
  // express.json() — se o parser rodar primeiro, o client do Better Auth
  // fica pendurado em "pending".
  app.all("/api/auth/*", toNodeHandler(auth));

  // Exceção só para o tRPC: as imagens da biblioteca de mídias e do WhatsApp vão em base64 dentro
  // da mutation (o navegador reduz o PNG para ≤ ~2,4 MB ⇒ ≈ 3,3 MB de JSON), e com 2mb o
  // body-parser respondia uma página HTML de erro 413 — o navegador mostrava "Unexpected token
  // '<', "<!DOCTYPE"... is not valid JSON". Este parser vem ANTES do global: o body-parser ignora
  // a requisição cujo corpo já foi lido, então o limite de 2mb continua valendo para todo o resto.
  // Testes em server/__tests__/trpc-body-limit.test.ts.
  app.use("/api/trpc", express.json({ limit: "4mb" }));

  // 2mb é folga larga para payload de mutation tRPC (JSON de formulário).
  // Arquivos NÃO passam por aqui — sobem direto para o UploadThing
  // (ver client/src/lib/upload.ts).
  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ limit: "2mb", extended: true }));

  // ── UploadThing: rota de upload direto do browser ─────────────────────────
  // O arquivo NÃO passa por aqui — este endpoint só assina a permissão de
  // upload e recebe o callback de conclusão.
  const { createRouteHandler } = await import("uploadthing/express");
  const { uploadRouter } = await import("./uploadthing");
  const { uploadThingToken, uploadThingTokenHasV7Shape } = await import("./uploadthing-token");
  const token = uploadThingToken();
  if (!uploadThingTokenHasV7Shape(token)) {
    console.error(
      "[UploadThing] UPLOADTHING_TOKEN ausente ou fora do formato V7. Confira a variável deste ambiente; o valor não foi registrado.",
    );
  }
  app.use(
    "/api/uploadthing",
    createRouteHandler({ router: uploadRouter, config: token ? { token } : undefined }),
  );

  // tRPC API
  app.use(
    "/api/trpc",
    createExpressMiddleware({
      router: appRouter,
      createContext,
    })
  );

  const { registrarRotaCalculadoraPrecificacao } = await import("../routes/precificacao");
  registrarRotaCalculadoraPrecificacao(app);

  // ─── Guia de Fornecedores: rotas públicas (sem login) usadas pelo site do guia ─
  // (mesma origem, ver acima). Ver server/routes/publico-guia-fornecedores.ts.
  const { registrarRotasPublicoGuiaFornecedores } =
    await import("../routes/publico-guia-fornecedores");
  registrarRotasPublicoGuiaFornecedores(app);

  // ─── Campanhas WhatsApp: webhooks REST (log-send / check-quarantine), protegidos por CAMPANHAS_API_KEY ───
  const { registrarRotasCampanhasWhatsappApi } =
    await import("../routes/campanhas-whatsapp-api");
  registrarRotasCampanhasWhatsappApi(app);

  // ─── Tabela de Preços: export REST (GET /api/v1/price-table/export) para o precificador
  // automatizado externo, protegido por PRICE_TABLE_API_KEY. Ver server/routes/price-table-api.ts.
  const { registrarRotasPriceTableApi } =
    await import("../routes/price-table-api");
  registrarRotasPriceTableApi(app);

  // Cotações concluídas do CPQ Letreiros Express: criação autenticada, histórico do vendedor
  // e link público interativo para resposta do cliente.
  const { registrarRotasEstudioCotacoes } =
    await import("../routes/estudio-cotacoes");
  registrarRotasEstudioCotacoes(app);

  const { registrarRotasEstudioClientes } =
    await import("../routes/estudio-clientes");
  registrarRotasEstudioClientes(app);

  const { registrarRotasEstudioKits } =
    await import("../routes/estudio-kits");
  registrarRotasEstudioKits(app);

  const { registrarRotasEstudioNesting } =
    await import("../routes/estudio-nesting");
  registrarRotasEstudioNesting(app);

  const { registrarRotasEstudioFactibilidade } =
    await import("../routes/estudio-factibilidade");
  registrarRotasEstudioFactibilidade(app);

  const { registrarRotasEstudioCores } =
    await import("../routes/estudio-cores");
  registrarRotasEstudioCores(app);

  const { registrarRotaEstudioCatalogoMubiSys } =
    await import("../routes/estudio-catalogo-mubisys");
  registrarRotaEstudioCatalogoMubiSys(app);

  const { registrarRotasEstudioMubiSysSession } =
    await import("../routes/estudio-mubisys-session");
  registrarRotasEstudioMubiSysSession(app);


  const { registrarRotasEstudioConfiguracoes } =
    await import("../routes/estudio-configuracoes");
  registrarRotasEstudioConfiguracoes(app);

  const { registrarRotasEstudioSoldaProdutividade } =
    await import("../routes/estudio-solda-produtividade");
  registrarRotasEstudioSoldaProdutividade(app);

  // Renderização 3D paramétrica do CPQ: spec assinado, aprovação humana, previews e perfis visuais (PBR) versionados.
  const { registrarRotasEstudioRender3d } =
    await import("../routes/estudio-render3d");
  registrarRotasEstudioRender3d(app);

  // ─── CRON Job Endpoints ──────────────────────────────────────────────────
  const { handleSincronizarOS, handleStatusSincronizacao } =
    await import("../sync/scheduled-sync-os-handler");
  app.post("/api/scheduled/sincronizarOS", handleSincronizarOS);
  app.get("/api/scheduled/sincronizarOS/status", handleStatusSincronizacao);

  const { handleSincronizarHistorico } =
    await import("../sync/scheduled-sync-historico-handler");
  app.post("/api/scheduled/sincronizarHistorico", handleSincronizarHistorico);

  const { handleCompletarTelefones } =
    await import("../sync/telefone-historico-handler");
  app.post("/api/scheduled/completarTelefones", handleCompletarTelefones);

  const { handleSincronizarCrmAbertos } =
    await import("../sync/scheduled-sync-crm-abertos-handler");
  app.post("/api/scheduled/sincronizarCrmAbertos", handleSincronizarCrmAbertos);

  const { handleSincronizarCrmFechados } =
    await import("../sync/scheduled-sync-crm-fechados-handler");
  app.post(
    "/api/scheduled/sincronizarCrmFechados",
    handleSincronizarCrmFechados
  );

  const { handleSincronizarPerfilCnpj } =
    await import("../sync/scheduled-sync-perfil-cnpj-handler");
  app.post("/api/scheduled/sincronizarPerfilCnpj", handleSincronizarPerfilCnpj);

  const { handleSincronizarPerfisMubiSys } =
    await import("../sync/scheduled-sync-perfis-mubisys-handler");
  app.post("/api/scheduled/sincronizarPerfisMubiSys", handleSincronizarPerfisMubiSys);

  const { handleRelatorioCrmDiario } =
    await import("../sync/scheduled-relatorio-crm-diario-handler");
  app.post("/api/scheduled/relatorioCrmDiario", handleRelatorioCrmDiario);

  const { handleRelatorioCrmSemanal } =
    await import("../sync/scheduled-relatorio-crm-semanal-handler");
  app.post("/api/scheduled/relatorioCrmSemanal", handleRelatorioCrmSemanal);

  // Ação administrativa pontual (não é um cron recorrente) — ver limpeza-crm-antigas.ts.
  const { handleLimparCrmAntigas } =
    await import("../sync/limpeza-crm-antigas-handler");
  app.post("/api/scheduled/limparCrmPropostasAntigas", handleLimparCrmAntigas);

  return app;
}
