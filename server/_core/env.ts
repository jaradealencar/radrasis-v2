export const ENV = {
  cookieSecret: process.env.JWT_SECRET ?? "",
  databaseUrl: process.env.DATABASE_URL ?? "",
  isProduction: process.env.NODE_ENV === "production",
  // Provedor único de LLM (server/_core/llmGateway.ts): uma chave do Vercel AI Gateway (vck_...) ou do
  // OpenRouter (sk-or-...); o gateway é escolhido pela chave. LLM_PROVIDER ("vercel" | "openrouter") força um.
  llmApiKey: process.env.LLM_API_KEY || process.env.AI_GATEWAY_API_KEY || process.env.OPENROUTER_API_KEY || "",
  llmProvider: process.env.LLM_PROVIDER ?? "",
  // Modelo e esforço de raciocínio de todas as chamadas de texto/visão (o esforço pesa no custo e no tempo).
  llmModel: process.env.LLM_MODEL || "openai/gpt-6-luna",
  llmReasoningEffort: process.env.LLM_REASONING_EFFORT || "max",
  // Edição/geração de imagem (CPQ e redesign de letra caixa).
  llmImageModel: process.env.LLM_IMAGE_MODEL || "openai/gpt-image-2.5-sunburst",
  llmImageQuality: process.env.LLM_IMAGE_QUALITY || "low",
  // Consultor de IA do Painel da Meta (server/services/consultorLlm.ts): tenta Gemini (tem plano gratuito,
  // chave própria do Google) e depois o gateway de LLM. CONSULTOR_IA_PROVEDOR ("gemini" | "gateway") força um só.
  geminiApiKey: process.env.GEMINI_API_KEY ?? "",
  geminiModel: process.env.GEMINI_MODEL ?? "gemini-2.5-flash",
  consultorProvedor: process.env.CONSULTOR_IA_PROVEDOR ?? "",
  MUBISYS_ACCESS_TOKEN: process.env.MUBISYS_ACCESS_TOKEN ?? "",
  MUBISYS_PUBLIC_KEY: process.env.MUBISYS_PUBLIC_KEY ?? "",
  // Radar de Mercado (Inteligência de Clientes) — SerpAPI (serpapi.com). Trocado
  // do Google Custom Search JSON API em 2026-09 porque o Google fechou essa API
  // para contas novas em 2025 (ver docs/radar-mercado.md). Sem essa chave, o
  // radar fica com a configuração pronta mas a busca desativada.
  serpapiKey: process.env.SERPAPI_KEY ?? "",
};
