import { ENV } from "./env";

/**
 * Provedor único de LLM: toda chamada de IA (texto, visão e imagem) passa por um gateway compatível com a
 * API da OpenAI, escolhido pela própria chave em LLM_API_KEY:
 * - Vercel AI Gateway: chaves `vck_...`;
 * - OpenRouter: chaves `sk-or-...`.
 * LLM_PROVIDER ("vercel" | "openrouter") força um dos dois quando a chave não segue esses formatos.
 */
export type LlmGateway = "vercel" | "openrouter";

const BASE_URL: Record<LlmGateway, string> = {
  vercel: "https://ai-gateway.vercel.sh/v1",
  openrouter: "https://openrouter.ai/api/v1",
};

export function detectarGateway(apiKey: string, forcado: string = ""): LlmGateway {
  const escolhido = forcado.trim().toLowerCase();
  if (escolhido === "vercel" || escolhido === "openrouter") return escolhido;
  return apiKey.trim().startsWith("sk-or-") ? "openrouter" : "vercel";
}

export type ConfigGateway = { gateway: LlmGateway; apiKey: string; baseUrl: string };

export function configGateway(): ConfigGateway {
  const apiKey = ENV.llmApiKey.trim();
  if (!apiKey) {
    throw new Error("LLM_API_KEY não configurada (chave do Vercel AI Gateway ou do OpenRouter).");
  }
  const gateway = detectarGateway(apiKey, ENV.llmProvider);
  return { gateway, apiKey, baseUrl: BASE_URL[gateway] };
}

/**
 * Os gateways identificam o modelo como "fornecedor/modelo" (ex.: openai/gpt-6-luna). Nomes sem fornecedor
 * ganham o prefixo pelo nome: claude-* → anthropic/, gemini-* → google/, o resto → openai/.
 */
export function modeloNoGateway(modelo: string): string {
  const nome = modelo.trim();
  if (nome.includes("/")) return nome;
  if (nome.startsWith("claude")) return `anthropic/${nome}`;
  if (nome.startsWith("gemini")) return `google/${nome}`;
  return `openai/${nome}`;
}
