import { afterEach, describe, expect, it, vi } from "vitest";
import { detectarGateway, modeloNoGateway } from "../_core/llmGateway";
import { ENV } from "../_core/env";
import { generateImageEdit, invokeLLM } from "../_core/llm";

describe("detectarGateway", () => {
  it("escolhe pelo formato da chave", () => {
    expect(detectarGateway("vck_abc")).toBe("vercel");
    expect(detectarGateway("sk-or-v1-abc")).toBe("openrouter");
    expect(detectarGateway("qualquer-outra")).toBe("vercel");
  });

  it("LLM_PROVIDER força o gateway", () => {
    expect(detectarGateway("vck_abc", "openrouter")).toBe("openrouter");
    expect(detectarGateway("sk-or-v1-abc", "VERCEL")).toBe("vercel");
    expect(detectarGateway("sk-or-v1-abc", "outro")).toBe("openrouter");
  });
});

describe("modeloNoGateway", () => {
  it("mantém nomes com fornecedor e prefixa os que não têm", () => {
    expect(modeloNoGateway("openai/gpt-6-luna")).toBe("openai/gpt-6-luna");
    expect(modeloNoGateway("gpt-5-mini")).toBe("openai/gpt-5-mini");
    expect(modeloNoGateway("claude-opus-5")).toBe("anthropic/claude-opus-5");
    expect(modeloNoGateway("gemini-3-pro")).toBe("google/gemini-3-pro");
  });
});

describe("chamadas pelo gateway", () => {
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
    ENV.llmApiKey = "";
    const fetchFalso = capturarFetch({});
    await expect(invokeLLM({ messages: [{ role: "user", content: "oi" }] })).rejects.toThrow(/LLM_API_KEY não configurada/);
    expect(fetchFalso).not.toHaveBeenCalled();
  });

  it("Vercel: usa o modelo e o esforço das variáveis de ambiente, no formato da OpenAI", async () => {
    Object.assign(ENV, { llmApiKey: "vck_teste", llmProvider: "", llmModel: "openai/gpt-6-luna", llmReasoningEffort: "max" });
    const fetchFalso = capturarFetch({ choices: [] });
    await invokeLLM({ messages: [{ role: "user", content: "oi" }] });
    const [url, init] = fetchFalso.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://ai-gateway.vercel.sh/v1/chat/completions");
    expect((init.headers as Record<string, string>).authorization).toBe("Bearer vck_teste");
    const corpo = JSON.parse(String(init.body));
    expect(corpo.model).toBe("openai/gpt-6-luna");
    expect(corpo.reasoning_effort).toBe("max");
    expect(corpo.reasoning).toBeUndefined();
  });

  it("OpenRouter: endpoint próprio e esforço no formato `reasoning`", async () => {
    Object.assign(ENV, { llmApiKey: "sk-or-v1-teste", llmProvider: "", llmModel: "openai/gpt-6-luna", llmReasoningEffort: "high" });
    const fetchFalso = capturarFetch({ choices: [] });
    await invokeLLM({ messages: [{ role: "user", content: "oi" }] });
    const [url, init] = fetchFalso.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://openrouter.ai/api/v1/chat/completions");
    const corpo = JSON.parse(String(init.body));
    expect(corpo.reasoning).toEqual({ effort: "high" });
    expect(corpo.reasoning_effort).toBeUndefined();
  });

  it("Vercel: edição de imagem usa /images/edits com o modelo e a qualidade das variáveis de ambiente", async () => {
    Object.assign(ENV, { llmApiKey: "vck_teste", llmProvider: "", llmImageModel: "openai/gpt-image-2.5-sunburst", llmImageQuality: "low" });
    const fetchFalso = capturarFetch({ data: [{ b64_json: Buffer.from("png").toString("base64") }] });
    const r = await generateImageEdit({ imageBuffer: Buffer.from("x"), imageFilename: "a.png", imageMimeType: "image/png", prompt: "p" });
    const [url, init] = fetchFalso.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://ai-gateway.vercel.sh/v1/images/edits");
    const form = init.body as FormData;
    expect(form.get("model")).toBe("openai/gpt-image-2.5-sunburst");
    expect(form.get("quality")).toBe("low");
    expect(r.buffer.toString()).toBe("png");
  });

  it("OpenRouter: edição de imagem vai pelo chat completions com modalities", async () => {
    Object.assign(ENV, { llmApiKey: "sk-or-v1-teste", llmProvider: "", llmImageModel: "google/gemini-3.1-flash-image" });
    const fetchFalso = capturarFetch({
      choices: [{ message: { images: [{ image_url: { url: `data:image/webp;base64,${Buffer.from("img").toString("base64")}` } }] } }],
    });
    const r = await generateImageEdit({ imageBuffer: Buffer.from("x"), imageFilename: "a.png", imageMimeType: "image/png", prompt: "p" });
    const [url, init] = fetchFalso.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://openrouter.ai/api/v1/chat/completions");
    const corpo = JSON.parse(String(init.body));
    expect(corpo.modalities).toEqual(["image", "text"]);
    expect(corpo.messages[0].content[1].image_url.url).toBe(`data:image/png;base64,${Buffer.from("x").toString("base64")}`);
    expect(r).toEqual({ buffer: Buffer.from("img"), mimeType: "image/webp" });
  });
});
