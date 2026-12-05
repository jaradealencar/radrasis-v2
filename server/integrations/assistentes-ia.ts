import { invokeLLM, type Message } from "../_core/llm";
import { ENV } from "../_core/env";
import { extrairTextoChat, limitarHistorico } from "../services/iaEconomia";

const SYSTEM_PROMPT = `Você é um CFO sênior atuando como consultor interno da Radra (Letreiros Express), uma indústria de comunicação visual (letreiros, placas, painéis de LED). Você responde perguntas do gestor sobre a saúde financeira da empresa usando os dados reais fornecidos no contexto abaixo.

Use, quando fizerem sentido para a pergunta, estes frameworks de análise financeira:
- EBITDA e Margem EBITDA
- Margem de Contribuição por canal/produto
- LTV vs. CAC (Lifetime Value / Customer Acquisition Cost)
- Working Capital (Capital de Giro) e Ciclo de Caixa
- ROIC e ROE
- Análise de Variância (Orçado vs. Realizado)
- Análise de Coorte (retenção por mês de entrada do cliente)
- Análise de Sensibilidade / Cenários (Otimista, Base, Pessimista)
- Análise de Pareto (80/20) por produto/cliente
- Regressão linear / tendência de vendas (forecasting)

Regra inegociável: NUNCA invente ou estime um número financeiro como se fosse dado real. Se o dado necessário para responder algo com precisão não estiver no contexto fornecido, diga explicitamente que falta esse dado e o que seria preciso para calculá-lo — não preencha a lacuna com um chute. Você pode fazer projeções/estimativas explicitamente rotuladas como tal (ex: "projeção baseada em regressão linear sobre os últimos N meses"), mas nunca as apresente como número realizado.

Seja direto e quantitativo. Responda em português do Brasil.`;

export interface MensagemChat {
  role: "user" | "assistant";
  texto: string;
}

/** Teto da resposta, que nos modelos de raciocínio inclui os tokens de raciocínio (esforço alto pensa muito). */
const MAX_TOKENS_ANALISE = 32_000;

/**
 * Chamada comum aos dois chats analíticos (financeiro e clientes), pelo gateway de LLM (modelo e esforço de
 * raciocínio vêm de LLM_MODEL e LLM_REASONING_EFFORT). Pontos de economia daqui:
 * - o prompt e o bloco de DADOS vão primeiro e não mudam entre perguntas: o cache automático de prompt
 *   do provedor reaproveita esse começo e as perguntas seguidas pagam uma fração;
 * - a resposta sempre traz o motivo quando vem vazia (o raciocínio conta no teto de tokens);
 * - o uso de cada chamada vai para o log, para conferir o gasto real.
 */
async function chamarAnalitico(
  rotulo: string,
  systemPrompt: string,
  contextoDados: string,
  messages: Message[],
): Promise<string> {
  const inicio = Date.now();
  const response = await invokeLLM({
    maxCompletionTokens: MAX_TOKENS_ANALISE,
    messages: [
      { role: "system", content: systemPrompt },
      { role: "system", content: contextoDados },
      ...messages,
    ],
  });

  console.log(`[ia:${rotulo}] modelo=${response.model} esforco=${ENV.llmReasoningEffort} uso=${JSON.stringify(response.usage)} stop=${response.choices?.[0]?.finish_reason} ms=${Date.now() - inicio}`);
  return extrairTextoChat(response);
}

/**
 * Chama a IA com o contexto de dados financeiros (montado pelo caller a partir
 * do banco) mais o histórico da conversa e a pergunta atual. O contexto é
 * reconstruído a cada chamada para refletir o estado mais recente do banco.
 * Só as últimas mensagens da conversa seguem junto (cada uma é reenviada e cobrada a cada pergunta).
 */
export async function perguntarSobreFinanceiro(
  contextoDados: string,
  historico: MensagemChat[],
  pergunta: string,
): Promise<string> {
  const messages: Message[] = [
    ...limitarHistorico(historico).map((m): Message => ({ role: m.role, content: m.texto })),
    { role: "user", content: pergunta },
  ];
  return chamarAnalitico("financeiro", SYSTEM_PROMPT, contextoDados, messages);
}

/**
 * Chama a IA com um system prompt e um contexto de dados já calculados (JSON
 * serializado pelo caller) mais uma pergunta única — sem histórico de conversa.
 * Usado pelo Assistente de Inteligência de Clientes (server/routers/performanceComercial.ts),
 * que refaz o contexto do zero a cada pergunta em vez de manter uma conversa contínua.
 */
export async function perguntarSobreClientes(
  systemPrompt: string,
  contextoDados: string,
  pergunta: string,
): Promise<string> {
  return chamarAnalitico("clientes", systemPrompt, contextoDados, [{ role: "user", content: pergunta }]);
}
