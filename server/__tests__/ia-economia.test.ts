import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import {
  extrairTextoChat, limitarHistorico, mensagemLimiteAtingido, NOTA_RESPOSTA_CORTADA, MAX_MENSAGENS_HISTORICO,
} from "../services/iaEconomia";
import { mensagemErroAssistente, perguntarSobreClientes, perguntarSobreFinanceiro } from "../integrations/assistentes-ia";
import {
  resumirRfmParaAssistente, montarContextoAssistenteClientes, type RfmCliente, type VisaoGeralClientes,
} from "../services/inteligenciaClientes";

// A chamada à OpenAI é trocada por uma falsa: os testes conferem o que seria enviado, sem gastar nada.
const { invocarOpenAi } = vi.hoisted(() => ({ invocarOpenAi: vi.fn() }));
vi.mock("../_core/llm", () => ({ invokeLLM: invocarOpenAi }));

const respostaChat = (content: unknown, finish_reason: string | null = "stop") => ({ model: "openai/modelo-teste", choices: [{ message: { content }, finish_reason }], usage: { prompt_tokens: 1, completion_tokens: 1 } });

describe("extrairTextoChat", () => {
  it("lê o texto (string ou partes de texto) e tira os espaços das pontas", () => {
    expect(extrairTextoChat(respostaChat(" a "))).toBe("a");
    expect(extrairTextoChat(respostaChat([{ type: "text", text: "a" }, { type: "image_url" }, { type: "text", text: "b" }]))).toBe("a\nb");
  });

  it("sem texto nenhum lança erro dizendo o motivo", () => {
    expect(() => extrairTextoChat(respostaChat("", "length"))).toThrow("A IA não retornou texto (finish_reason=length)");
    expect(() => extrairTextoChat({ choices: [] })).toThrow(/finish_reason=null/);
  });

  it("avisa que a resposta foi cortada quando bateu no teto de tokens", () => {
    expect(extrairTextoChat(respostaChat("meio", "length"))).toBe(`meio${NOTA_RESPOSTA_CORTADA}`);
    expect(extrairTextoChat(respostaChat("inteiro"))).toBe("inteiro");
  });
});

describe("mensagemLimiteAtingido", () => {
  it("arredonda para minutos, nunca abaixo de 1", () => {
    expect(mensagemLimiteAtingido(20)).toContain("em 1 min");
    expect(mensagemLimiteAtingido(600)).toContain("em 10 min");
  });
});

describe("mensagemErroAssistente", () => {
  it("traduz cobrança e configuração sem vazar o payload do provedor", () => {
    const cobranca = mensagemErroAssistente(new Error('LLM invoke failed: 402 Payment Required – {"type":"insufficient_funds","url":"https://vercel.com/segredo"}'));
    expect(cobranca).toBe("A OpenAI está sem créditos disponíveis. Verifique o faturamento da API e tente novamente.");
    expect(cobranca).not.toContain("vercel.com");
    expect(mensagemErroAssistente(new Error("OPENAI_API_KEY não configurada."))).toContain("não está configurada");
  });
});

describe("chats analíticos (Assistente de Clientes e Painel Financeiro)", () => {
  beforeEach(() => {
    invocarOpenAi.mockReset();
    invocarOpenAi.mockResolvedValue(respostaChat("resposta"));
    vi.spyOn(console, "log").mockImplementation(() => {});
  });
  afterEach(() => vi.restoreAllMocks());

  it("economia: prompt e DADOS vão primeiro, iguais entre perguntas, para o cache de prompt valer", async () => {
    expect(await perguntarSobreClientes("PROMPT", "DADOS GRANDES", "pergunta?")).toBe("resposta");
    const envio = invocarOpenAi.mock.calls[0][0];
    expect(envio.messages).toEqual([
      { role: "system", content: "PROMPT" },
      { role: "system", content: "DADOS GRANDES" },
      { role: "user", content: "pergunta?" },
    ]);
    // Modelo e esforço vêm das variáveis de ambiente (LLM_MODEL, LLM_REASONING_EFFORT), não do código.
    expect(envio.model).toBeUndefined();
    expect(envio.reasoningEffort).toBeUndefined();
  });

  it("economia: só as últimas mensagens da conversa seguem junto com a pergunta", async () => {
    const conversa = Array.from({ length: 20 }, (_, i) => ({ role: (i % 2 === 0 ? "user" : "assistant") as "user" | "assistant", texto: `m${i}` }));
    await perguntarSobreFinanceiro("DADOS", conversa, "nova pergunta");
    const conversaEnviada = invocarOpenAi.mock.calls[0][0].messages.slice(2);
    expect(conversaEnviada.length).toBeLessThanOrEqual(MAX_MENSAGENS_HISTORICO + 1);
    expect(conversaEnviada[0].role).toBe("user");
    expect(conversaEnviada[conversaEnviada.length - 1]).toEqual({ role: "user", content: "nova pergunta" });
    expect(conversaEnviada[conversaEnviada.length - 2].content).toBe("m19");
  });

  it("registra o uso no log e falha com o motivo quando a resposta vem vazia", async () => {
    await perguntarSobreClientes("P", "D", "q");
    expect(String((console.log as ReturnType<typeof vi.fn>).mock.calls[0][0])).toMatch(/\[ia:clientes\] modelo=openai\/modelo-teste esforco=\S+ uso=\{.*\} stop=stop ms=\d+/);

    invocarOpenAi.mockResolvedValue(respostaChat("", "length"));
    await expect(perguntarSobreFinanceiro("D", [], "q")).rejects.toThrow(/finish_reason=length/);
  });
});

describe("contexto do Assistente de Clientes: RFM resumido em vez da tabela inteira", () => {
  const rfmSintetico = (n: number): RfmCliente[] => Array.from({ length: n }, (_, i) => ({
    empresaKey: `chave-interna-longa-${i}`, empresaExibicao: `Gráfica ${i}`,
    recenciaDias: i * 3, frequencia: 1 + (i % 7), valorMonetario: 1000 + i * 250,
    scoreRecencia: 1 + (i % 5), scoreFrequencia: 1 + ((i * 3) % 5), scoreValor: 1 + ((i * 7) % 5),
  }));
  const somaDasNotas = (notas: string) => (notas.match(/\d/g) ?? []).reduce((s, d) => s + Number(d), 0);

  it("traz a distribuição das notas, os melhores e os de alto valor sumindo (sem a chave interna)", () => {
    const rfm = rfmSintetico(100);
    const r = resumirRfmParaAssistente(rfm);

    expect(r.clientes).toBe(100);
    for (const dist of Object.values(r.distribuicaoNotas)) {
      expect(dist).toHaveLength(5);
      expect(dist.reduce((a, b) => a + b, 0)).toBe(100);
    }

    expect(r.melhoresClientes).toHaveLength(25);
    const maiorSoma = Math.max(...rfm.map(c => c.scoreRecencia + c.scoreFrequencia + c.scoreValor));
    expect(somaDasNotas(r.melhoresClientes[0].notas)).toBe(maiorSoma);
    const somas = r.melhoresClientes.map(l => somaDasNotas(l.notas));
    expect(somas).toEqual([...somas].sort((a, b) => b - a));

    const esperadosSumindo = rfm.filter(c => c.scoreValor >= 4 && c.scoreRecencia <= 2);
    expect(r.altoValorSumindoTotal).toBe(esperadosSumindo.length);
    expect(r.altoValorSumindo.length).toBe(Math.min(25, esperadosSumindo.length));
    for (const l of r.altoValorSumindo) {
      expect(Number(l.notas.match(/V(\d)/)![1])).toBeGreaterThanOrEqual(4);
      expect(Number(l.notas.match(/R(\d)/)![1])).toBeLessThanOrEqual(2);
    }
    const valores = r.altoValorSumindo.map(l => l.valor);
    expect(valores).toEqual([...valores].sort((a, b) => b - a));

    expect(JSON.stringify(r)).not.toContain("chave-interna-longa");
    expect(r.observacao).toContain("Não conclua nada sobre clientes que não aparecem aqui");
  });

  it("o contexto do Assistente não leva mais a tabela inteira e fica uma fração do tamanho", () => {
    const rfm = rfmSintetico(439);
    const visaoGeral = { dataReferencia: "2026-09-26T21:11:57.465Z", clientesCompradoresPeriodo: 439, classificacoes: {}, topClientesPorValor: [], rfm } as unknown as VisaoGeralClientes;
    const contexto = montarContextoAssistenteClientes(visaoGeral, {} as any, { dataReferencia: "2026-09-26T21:11:57.465Z" } as any, [], { dataInicial: "2026-01-01", dataFinal: "2026-09-26" });

    expect(contexto.visaoGeral).not.toHaveProperty("rfm");
    expect(contexto.rfmResumo.clientes).toBe(439);
    expect(contexto.visaoGeral.clientesCompradoresPeriodo).toBe(439); // o resto da visão geral segue intacto
    expect(JSON.stringify(contexto).length).toBeLessThan(JSON.stringify(rfm).length * 0.25);
  });

  it("o contexto não muda de uma pergunta para outra no mesmo dia (senão o cache do prompt nunca vale)", () => {
    const montar = (hora: string) => montarContextoAssistenteClientes(
      { dataReferencia: `2026-09-26T${hora}Z`, rfm: rfmSintetico(30), topClientesPorValor: [] } as unknown as VisaoGeralClientes,
      {} as any,
      { dataReferencia: `2026-09-26T${hora}Z` } as any,
      [], { dataInicial: "2026-01-01", dataFinal: "2026-09-26" },
    );
    const a = montar("21:11:57.465");
    const b = montar("21:11:58.929");
    expect(JSON.stringify(a)).toBe(JSON.stringify(b));
    expect(a.visaoGeral.dataReferencia).toBe("2026-09-26");
    expect(a.previsao.dataReferencia).toBe("2026-09-26");
  });
});

describe("limitarHistorico (usado pelos três chats)", () => {
  it("é o mesmo limite do Consultor: começa por 'user' e mantém só as últimas", () => {
    const r = limitarHistorico(Array.from({ length: 30 }, (_, i) => ({ role: (i % 2 === 0 ? "user" : "assistant") as "user" | "assistant", texto: `m${i}` })));
    expect(r.length).toBeLessThanOrEqual(MAX_MENSAGENS_HISTORICO);
    expect(r[0].role).toBe("user");
  });
});
