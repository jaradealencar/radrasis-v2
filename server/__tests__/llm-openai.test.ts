import { afterEach, describe, expect, it, vi } from "vitest";
import { ENV } from "../_core/env";
import { buildFileContent, generateImageEdit, invokeLLM } from "../_core/llm";

describe("chamadas diretas à OpenAI", () => {
  const original = { ...ENV };
  afterEach(() => {
    Object.assign(ENV, original);
    vi.unstubAllGlobals();
  });

  const capturarFetch = (resposta: unknown) => {
    const fetchFalso = vi.fn(async () => new Response(JSON.stringify(resposta), { status: 200 }));
    vi.stubGlobal("fetch", fetchFalso);
    return fetchFalso;
  };

  it("sem chave avisa em vez de chamar a rede", async () => {
    ENV.openaiApiKey = "";
    const fetchFalso = capturarFetch({});
    await expect(invokeLLM({ messages: [{ role: "user", content: "oi" }] })).rejects.toThrow(/OPENAI_API_KEY não configurada/);
    expect(fetchFalso).not.toHaveBeenCalled();
  });

  it("usa api.openai.com, modelo e esforço das variáveis de ambiente", async () => {
    Object.assign(ENV, { openaiApiKey: "sk-openai-teste", llmModel: "gpt-6-luna", llmReasoningEffort: "max" });
    const fetchFalso = capturarFetch({ choices: [] });
    await invokeLLM({ messages: [{ role: "user", content: "oi" }] });
    const [url, init] = fetchFalso.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.openai.com/v1/chat/completions");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer sk-openai-teste");
    const corpo = JSON.parse(String(init.body));
    expect(corpo.model).toBe("gpt-6-luna");
    expect(corpo.reasoning_effort).toBe("max");
  });

  it("remove o prefixo legado openai/ do modelo configurado no Coolify", async () => {
    Object.assign(ENV, { openaiApiKey: "sk-openai-teste", llmModel: "openai/gpt-6-luna", llmReasoningEffort: "high" });
    const fetchFalso = capturarFetch({ choices: [] });
    await invokeLLM({ messages: [{ role: "user", content: "oi" }] });
    const corpo = JSON.parse(String((fetchFalso.mock.calls[0][1] as RequestInit).body));
    expect(corpo.model).toBe("gpt-6-luna");
    expect(corpo.reasoning_effort).toBe("high");
  });

  it("edita imagem diretamente em /images/edits", async () => {
    Object.assign(ENV, { openaiApiKey: "sk-openai-teste", llmImageModel: "openai/gpt-image-2.5-sunburst", llmImageQuality: "low" });
    const fetchFalso = capturarFetch({ data: [{ b64_json: Buffer.from("png").toString("base64") }] });
    const r = await generateImageEdit({ imageBuffer: Buffer.from("x"), imageFilename: "a.png", imageMimeType: "image/png", prompt: "p" });
    const [url, init] = fetchFalso.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.openai.com/v1/images/edits");
    const form = init.body as FormData;
    expect(form.get("model")).toBe("gpt-image-2.5-sunburst");
    expect(form.get("quality")).toBe("low");
    expect(r).toEqual({ buffer: Buffer.from("png"), mimeType: "image/png" });
  });

  it("mantém arquivo pequeno inline sem chamada de rede", async () => {
    const fetchFalso = capturarFetch({});
    const parte = await buildFileContent(Buffer.from("pdf").toString("base64"), "application/pdf", "a.pdf");
    expect(parte).toEqual({ type: "file", file: { filename: "a.pdf", file_data: "data:application/pdf;base64,cGRm" } });
    expect(fetchFalso).not.toHaveBeenCalled();
  });
});
