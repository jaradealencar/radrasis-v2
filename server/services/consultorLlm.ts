/**
 * Camada de IA do Consultor da Meta: fala com mais de um provedor e cai para o
 * próximo quando um falha (sem crédito, limite gratuito, chave ausente...).
 *
 * Ordem padrão: Gemini (tem plano gratuito) → gateway de LLM (Vercel AI Gateway ou
 * OpenRouter, ver server/_core/llmGateway.ts), cada um só se a chave estiver
 * configurada no servidor. CONSULTOR_IA_PROVEDOR força um só.
 *
 * A lógica de escolha/queda (`conversarComFallback`) é pura e testável; as
 * chamadas reais ficam em `chamadasReais`.
 */

import { ENV } from "../_core/env";
import { invokeLLM } from "../_core/llm";
import { type MensagemConsultor } from "./consultorMeta";
import { extrairTextoChat } from "./iaEconomia";

export type Provedor = "gemini" | "gateway";

export const NOME_PROVEDOR: Record<Provedor, string> = { gemini: "Gemini", gateway: "IA" };

export interface PedidoIA {
  /** Prompt do consultor + contexto com os números (parte estável, cacheável). */
  system: string;
  /** Parte que muda de uma pergunta para outra (ex.: o cenário montado no simulador). Vai depois do
   * ponto de cache, para mexer nela não invalidar a parte estável. */
  sistemaVariavel?: string;
  historico: MensagemConsultor[];
  pergunta: string;
}

const sistemaCompleto = (p: PedidoIA) => (p.sistemaVariavel ? `${p.system}\n\n${p.sistemaVariavel}` : p.system);

export interface RespostaIA {
  texto: string;
  provedor: Provedor;
  modelo: string;
  uso?: unknown;
}

export type ChamadaIA = (pedido: PedidoIA) => Promise<RespostaIA>;

export class ErroIA extends Error {
  constructor(public codigo: "SEM_PROVEDOR" | "TODOS_FALHARAM", mensagem: string, public falhas: string[] = []) {
    super(mensagem);
  }
}

/** Provedores com chave configurada, na ordem de tentativa. */
export function provedoresDisponiveis(): Provedor[] {
  const tem: Record<Provedor, boolean> = { gemini: !!ENV.geminiApiKey, gateway: !!ENV.llmApiKey };
  const forcado = ENV.consultorProvedor as Provedor | "";
  const ordem: Provedor[] = forcado && forcado in tem ? [forcado] : ["gemini", "gateway"];
  return ordem.filter(p => tem[p]);
}

/** Motivo curto, em português, para mostrar ao usuário sem vazar detalhes técnicos ou segredos. */
export function motivoAmigavel(provedor: Provedor, erro: unknown): string {
  const texto = String((erro as Error)?.message ?? erro);
  const nome = NOME_PROVEDOR[provedor];
  if (/não retornou texto/i.test(texto)) return `${nome}: resposta vazia`;
  if (/insufficient_quota|credit|billing|balance/i.test(texto)) return `${nome}: sem créditos`;
  if (/429|quota|rate.?limit|RESOURCE_EXHAUSTED/i.test(texto)) return `${nome}: limite de uso atingido`;
  if (/401|403|api.?key|permission|unauthorized|API_KEY_INVALID/i.test(texto)) return `${nome}: chave inválida ou sem permissão`;
  if (/overloaded|\b(500|502|503|529)\b/i.test(texto)) return `${nome}: serviço sobrecarregado`;
  if (/time.?d? ?out|timeout|ETIMEDOUT/i.test(texto)) return `${nome}: demorou demais`;
  if (/404|not.?found|model/i.test(texto)) return `${nome}: modelo indisponível`;
  return `${nome}: erro na chamada`;
}

export async function conversarComFallback(
  pedido: PedidoIA,
  provedores: Provedor[],
  chamadas: Record<Provedor, ChamadaIA>,
  aoFalhar?: (provedor: Provedor, erro: unknown) => void,
): Promise<RespostaIA> {
  if (provedores.length === 0) {
    throw new ErroIA("SEM_PROVEDOR", "O consultor de IA ainda não está configurado: falta uma chave de IA no servidor (GEMINI_API_KEY — gratuita — ou LLM_API_KEY).");
  }
  const falhas: string[] = [];
  for (const provedor of provedores) {
    try {
      return await chamadas[provedor](pedido);
    } catch (erro) {
      aoFalhar?.(provedor, erro);
      falhas.push(motivoAmigavel(provedor, erro));
    }
  }
  throw new ErroIA("TODOS_FALHARAM", `Não consegui falar com a IA agora (${falhas.join("; ")}).`, falhas);
}

// ─── Chamadas reais ──────────────────────────────────────────────────────────

// As respostas reais ficam em ~750 tokens (o prompt pede até ~220 palavras); o teto só segura respostas descontroladas
// (a resposta é a parte mais cara por token) e, se for atingido, o usuário é avisado de que o texto foi cortado.
// Nos modelos de raciocínio o teto inclui o raciocínio, por isso a folga.
const MAX_TOKENS_RESPOSTA = 16_000;

async function chamarGemini(p: PedidoIA): Promise<RespostaIA> {
  const modelo = ENV.geminiModel;
  const resposta = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": ENV.geminiApiKey },
    body: JSON.stringify({
      systemInstruction: { parts: [{ text: sistemaCompleto(p) }] },
      contents: [
        ...p.historico.map(m => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.texto }] })),
        { role: "user", parts: [{ text: p.pergunta }] },
      ],
      generationConfig: { maxOutputTokens: 4000, temperature: 0.4 },
    }),
  });
  if (!resposta.ok) throw new Error(`Gemini ${resposta.status}: ${(await resposta.text()).slice(0, 300)}`);
  const json = (await resposta.json()) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>; usageMetadata?: unknown };
  const texto = (json.candidates?.[0]?.content?.parts ?? []).map(x => x.text ?? "").join("").trim();
  if (!texto) throw new Error("Gemini não retornou texto");
  return { texto, provedor: "gemini", modelo, uso: json.usageMetadata };
}

async function chamarGateway(p: PedidoIA): Promise<RespostaIA> {
  // A parte estável (prompt + dados do painel) vai primeiro e a variável depois: o cache automático de prompt
  // do provedor reaproveita o começo igual entre perguntas.
  const r = await invokeLLM({
    maxCompletionTokens: MAX_TOKENS_RESPOSTA,
    messages: [
      { role: "system", content: p.system },
      ...(p.sistemaVariavel ? [{ role: "system" as const, content: p.sistemaVariavel }] : []),
      ...p.historico.map(m => ({ role: m.role, content: m.texto })),
      { role: "user" as const, content: p.pergunta },
    ],
  });
  return { texto: extrairTextoChat(r), provedor: "gateway", modelo: r.model, uso: r.usage };
}

export const chamadasReais: Record<Provedor, ChamadaIA> = { gemini: chamarGemini, gateway: chamarGateway };

export function conversarComIA(pedido: PedidoIA, aoFalhar?: (provedor: Provedor, erro: unknown) => void): Promise<RespostaIA> {
  return conversarComFallback(pedido, provedoresDisponiveis(), chamadasReais, aoFalhar);
}
