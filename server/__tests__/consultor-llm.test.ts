import { describe, it, expect, afterEach, beforeEach, vi } from "vitest";
import {
  conversarComFallback, motivoAmigavel, provedoresDisponiveis, chamadasReais, ErroIA,
  type ChamadaIA, type PedidoIA, type Provedor, type RespostaIA,
} from "../services/consultorLlm";
import { ENV } from "../_core/env";

// A chamada ao gateway de LLM é trocada por uma falsa: os testes conferem o que seria enviado, sem gastar nada.
const { invocarGateway } = vi.hoisted(() => ({ invocarGateway: vi.fn() }));
vi.mock("../_core/llm", () => ({ invokeLLM: invocarGateway }));

const PEDIDO: PedidoIA = { system: "SISTEMA + CONTEXTO", historico: [{ role: "user", texto: "oi" }, { role: "assistant", texto: "olá" }], pergunta: "e agora?" };

const resposta = (provedor: Provedor): RespostaIA => ({ texto: `ok ${provedor}`, provedor, modelo: "m" });

describe("conversarComFallback", () => {
  it("usa o primeiro provedor que responder e cai para o próximo quando um falha", async () => {
    const falhas: string[] = [];
    const chamadas: Record<Provedor, ChamadaIA> = {
      gemini: async () => { throw new Error("Gemini 429: RESOURCE_EXHAUSTED"); },
      gateway: async () => resposta("gateway"),
    };
    const r = await conversarComFallback(PEDIDO, ["gemini", "gateway"], chamadas, p => falhas.push(p));
    expect(r.provedor).toBe("gateway");
    expect(falhas).toEqual(["gemini"]);
  });

  it("avisa quando nenhum provedor está configurado", async () => {
    const vazio = {} as Record<Provedor, ChamadaIA>;
    await expect(conversarComFallback(PEDIDO, [], vazio)).rejects.toMatchObject({ codigo: "SEM_PROVEDOR" });
    await expect(conversarComFallback(PEDIDO, [], vazio)).rejects.toThrow(/GEMINI_API_KEY.*LLM_API_KEY/);
  });

  it("junta os motivos em português quando todos falham, sem vazar detalhes técnicos", async () => {
    const chamadas: Record<Provedor, ChamadaIA> = {
      gemini: async () => { throw new Error("Gemini 400: model not found"); },
      gateway: async () => { throw new Error("LLM invoke failed: 401 invalid api key vck_SEGREDO"); },
    };
    const erro = await conversarComFallback(PEDIDO, ["gemini", "gateway"], chamadas).catch(e => e);
    expect(erro).toBeInstanceOf(ErroIA);
    expect(erro.codigo).toBe("TODOS_FALHARAM");
    expect(erro.message).toContain("Gemini: modelo indisponível");
    expect(erro.message).toContain("IA: chave inválida ou sem permissão");
    expect(erro.message).not.toContain("SEGREDO");
  });
});

describe("motivoAmigavel", () => {
  it("classifica os erros mais comuns", () => {
    expect(motivoAmigavel("gateway", new Error("insufficient_quota"))).toBe("IA: sem créditos");
    expect(motivoAmigavel("gemini", new Error("Gemini 429: RESOURCE_EXHAUSTED"))).toBe("Gemini: limite de uso atingido");
    expect(motivoAmigavel("gateway", new Error("403 permission denied"))).toBe("IA: chave inválida ou sem permissão");
    expect(motivoAmigavel("gateway", new Error("algo estranho"))).toBe("IA: erro na chamada");
  });

  it("explica resposta vazia, lentidão e sobrecarga em vez de 'erro na chamada'", () => {
    expect(motivoAmigavel("gateway", new Error("A IA não retornou texto (finish_reason=length)"))).toBe("IA: resposta vazia");
    expect(motivoAmigavel("gateway", new Error("Request timed out."))).toBe("IA: demorou demais");
    expect(motivoAmigavel("gateway", new Error("LLM invoke failed: 529 Overloaded"))).toBe("IA: serviço sobrecarregado");
  });
});

describe("provedoresDisponiveis", () => {
  const original = { g: ENV.geminiApiKey, l: ENV.llmApiKey, f: ENV.consultorProvedor };
  afterEach(() => {
    ENV.geminiApiKey = original.g; ENV.llmApiKey = original.l; ENV.consultorProvedor = original.f;
  });

  it("segue a ordem Gemini → gateway e pula os sem chave", () => {
    ENV.geminiApiKey = ""; ENV.llmApiKey = "vck_x"; ENV.consultorProvedor = "";
    expect(provedoresDisponiveis()).toEqual(["gateway"]);
    ENV.geminiApiKey = "g";
    expect(provedoresDisponiveis()).toEqual(["gemini", "gateway"]);
  });

  it("CONSULTOR_IA_PROVEDOR força um só provedor (se tiver chave)", () => {
    ENV.geminiApiKey = "g"; ENV.llmApiKey = "vck_x"; ENV.consultorProvedor = "gateway";
    expect(provedoresDisponiveis()).toEqual(["gateway"]);
    ENV.llmApiKey = "";
    expect(provedoresDisponiveis()).toEqual([]);
  });
});

describe("chamada ao gateway de LLM", () => {
  beforeEach(() => invocarGateway.mockReset());

  it("manda a parte estável primeiro, a variável depois e o histórico antes da pergunta (cache de prompt)", async () => {
    invocarGateway.mockResolvedValue({ model: "openai/gpt-teste", choices: [{ message: { content: "  resposta pronta  " }, finish_reason: "stop" }], usage: {} });
    const r = await chamadasReais.gateway({ ...PEDIDO, sistemaVariavel: "CENÁRIO" });
    expect(r).toMatchObject({ texto: "resposta pronta", provedor: "gateway", modelo: "openai/gpt-teste" });
    const { messages } = invocarGateway.mock.calls[0][0];
    expect(messages.slice(0, 2)).toEqual([
      { role: "system", content: "SISTEMA + CONTEXTO" },
      { role: "system", content: "CENÁRIO" },
    ]);
    expect(messages.slice(2).map((m: { role: string }) => m.role)).toEqual(["user", "assistant", "user"]);
    expect(messages[4].content).toBe("e agora?");
  });

  it("falha dizendo o motivo quando não vem texto (o teto de tokens acabou no raciocínio)", async () => {
    invocarGateway.mockResolvedValue({ model: "m", choices: [{ message: { content: "" }, finish_reason: "length" }] });
    await expect(chamadasReais.gateway(PEDIDO)).rejects.toThrow(/não retornou texto \(finish_reason=length\)/);
  });

  it("avisa quando a resposta foi cortada pelo teto", async () => {
    invocarGateway.mockResolvedValue({ model: "m", choices: [{ message: { content: "resposta pela metade" }, finish_reason: "length" }] });
    const r = await chamadasReais.gateway(PEDIDO);
    expect(r.texto).toContain("resposta pela metade");
    expect(r.texto).toContain("cortada");
  });
});

describe("chamada ao Gemini", () => {
  const original = { g: ENV.geminiApiKey, m: ENV.geminiModel };
  afterEach(() => { ENV.geminiApiKey = original.g; ENV.geminiModel = original.m; vi.unstubAllGlobals(); });

  it("monta a requisição REST com o contexto como instrução do sistema e converte os papéis", async () => {
    ENV.geminiApiKey = "chave-de-teste"; ENV.geminiModel = "gemini-teste";
    const fetchFalso = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ candidates: [{ content: { parts: [{ text: "resposta " }, { text: "do gemini" }] } }], usageMetadata: { totalTokenCount: 10 } }),
    });
    vi.stubGlobal("fetch", fetchFalso);

    const r = await chamadasReais.gemini(PEDIDO);
    expect(r).toMatchObject({ texto: "resposta do gemini", provedor: "gemini", modelo: "gemini-teste" });

    const [url, init] = fetchFalso.mock.calls[0];
    expect(url).toBe("https://generativelanguage.googleapis.com/v1beta/models/gemini-teste:generateContent");
    expect(init.headers["x-goog-api-key"]).toBe("chave-de-teste");
    const corpo = JSON.parse(init.body);
    expect(corpo.systemInstruction.parts[0].text).toBe("SISTEMA + CONTEXTO");
    expect(corpo.contents.map((c: { role: string }) => c.role)).toEqual(["user", "model", "user"]);
    expect(corpo.contents[2].parts[0].text).toBe("e agora?");
  });

  it("junta a parte estável e a variável do contexto numa instrução só", async () => {
    ENV.geminiApiKey = "k";
    const fetchFalso = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: "ok" }] } }] }) });
    vi.stubGlobal("fetch", fetchFalso);
    await chamadasReais.gemini({ ...PEDIDO, sistemaVariavel: "CENÁRIO" });
    expect(JSON.parse(fetchFalso.mock.calls[0][1].body).systemInstruction.parts[0].text).toBe("SISTEMA + CONTEXTO\n\nCENÁRIO");
  });

  it("propaga erro HTTP e resposta vazia para o fallback tratar", async () => {
    ENV.geminiApiKey = "k";
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 429, text: async () => "RESOURCE_EXHAUSTED" }));
    await expect(chamadasReais.gemini(PEDIDO)).rejects.toThrow(/Gemini 429/);
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => ({ candidates: [] }) }));
    await expect(chamadasReais.gemini(PEDIDO)).rejects.toThrow(/não retornou texto/);
  });
});
