import { ENV } from "./env";
import { configGateway, modeloNoGateway } from "./llmGateway";

export type Role = "system" | "user" | "assistant" | "tool" | "function";

export type TextContent = {
  type: "text";
  text: string;
};

export type ImageContent = {
  type: "image_url";
  image_url: {
    url: string;
    detail?: "auto" | "low" | "high";
  };
};

export type FileContent = {
  type: "file";
  file: { filename?: string; file_data: string } | { file_id: string };
};

export type MessageContent = string | TextContent | ImageContent | FileContent;

export type Message = {
  role: Role;
  content: MessageContent | MessageContent[];
  name?: string;
  tool_call_id?: string;
};

export type Tool = {
  type: "function";
  function: {
    name: string;
    description?: string;
    parameters?: Record<string, unknown>;
  };
};

export type ToolChoicePrimitive = "none" | "auto" | "required";
export type ToolChoiceByName = { name: string };
export type ToolChoiceExplicit = {
  type: "function";
  function: {
    name: string;
  };
};

export type ToolChoice =
  | ToolChoicePrimitive
  | ToolChoiceByName
  | ToolChoiceExplicit;

export type InvokeParams = {
  messages: Message[];
  tools?: Tool[];
  toolChoice?: ToolChoice;
  tool_choice?: ToolChoice;
  maxTokens?: number;
  max_tokens?: number;
  /** Modelo no gateway ("fornecedor/modelo"); sem ele vale LLM_MODEL. */
  model?: string;
  /** Quanto "pensar" antes de responder — mais baixo = mais rápido e barato. Sem ele vale LLM_REASONING_EFFORT. */
  reasoningEffort?: "minimal" | "low" | "medium" | "high" | "xhigh" | "max";
  /** Teto de tokens da resposta (nos modelos de raciocínio inclui os tokens de raciocínio). */
  maxCompletionTokens?: number;
  outputSchema?: OutputSchema;
  output_schema?: OutputSchema;
  responseFormat?: ResponseFormat;
  response_format?: ResponseFormat;
};

export type ToolCall = {
  id: string;
  type: "function";
  function: {
    name: string;
    arguments: string;
  };
};

export type InvokeResult = {
  id: string;
  created: number;
  model: string;
  choices: Array<{
    index: number;
    message: {
      role: Role;
      content: string | Array<TextContent | ImageContent | FileContent>;
      tool_calls?: ToolCall[];
    };
    finish_reason: string | null;
  }>;
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
};

export type JsonSchema = {
  name: string;
  schema: Record<string, unknown>;
  strict?: boolean;
};

export type OutputSchema = JsonSchema;

export type ResponseFormat =
  | { type: "text" }
  | { type: "json_object" }
  | { type: "json_schema"; json_schema: JsonSchema };

const ensureArray = (
  value: MessageContent | MessageContent[]
): MessageContent[] => (Array.isArray(value) ? value : [value]);

const normalizeContentPart = (
  part: MessageContent
): TextContent | ImageContent | FileContent => {
  if (typeof part === "string") {
    return { type: "text", text: part };
  }

  if (part.type === "text") {
    return part;
  }

  if (part.type === "image_url") {
    return part;
  }

  if (part.type === "file") {
    return part;
  }

  throw new Error("Unsupported message content part");
};

const normalizeMessage = (message: Message) => {
  const { role, name, tool_call_id } = message;

  if (role === "tool" || role === "function") {
    const content = ensureArray(message.content)
      .map(part => (typeof part === "string" ? part : JSON.stringify(part)))
      .join("\n");

    return {
      role,
      name,
      tool_call_id,
      content,
    };
  }

  const contentParts = ensureArray(message.content).map(normalizeContentPart);

  // If there's only text content, collapse to a single string for compatibility
  if (contentParts.length === 1 && contentParts[0].type === "text") {
    return {
      role,
      name,
      content: contentParts[0].text,
    };
  }

  return {
    role,
    name,
    content: contentParts,
  };
};

const normalizeToolChoice = (
  toolChoice: ToolChoice | undefined,
  tools: Tool[] | undefined
): "none" | "auto" | ToolChoiceExplicit | undefined => {
  if (!toolChoice) return undefined;

  if (toolChoice === "none" || toolChoice === "auto") {
    return toolChoice;
  }

  if (toolChoice === "required") {
    if (!tools || tools.length === 0) {
      throw new Error(
        "tool_choice 'required' was provided but no tools were configured"
      );
    }

    if (tools.length > 1) {
      throw new Error(
        "tool_choice 'required' needs a single tool or specify the tool name explicitly"
      );
    }

    return {
      type: "function",
      function: { name: tools[0].function.name },
    };
  }

  if ("name" in toolChoice) {
    return {
      type: "function",
      function: { name: toolChoice.name },
    };
  }

  return toolChoice;
};

// Monta o content part de arquivo (PDF etc.) pro invokeLLM, em base64 inline (os gateways não têm a
// Files API da OpenAI).
export async function buildFileContent(
  base64: string,
  mimeType: string,
  filename: string
): Promise<FileContent> {
  return {
    type: "file",
    file: { filename, file_data: `data:${mimeType};base64,${base64}` },
  };
}

// Monta o content part de imagem pro invokeLLM a partir de base64.
export function buildImageContent(base64: string, mimeType: string): ImageContent {
  return { type: "image_url", image_url: { url: `data:${mimeType};base64,${base64}` } };
}

const normalizeResponseFormat = ({
  responseFormat,
  response_format,
  outputSchema,
  output_schema,
}: {
  responseFormat?: ResponseFormat;
  response_format?: ResponseFormat;
  outputSchema?: OutputSchema;
  output_schema?: OutputSchema;
}):
  | { type: "json_schema"; json_schema: JsonSchema }
  | { type: "text" }
  | { type: "json_object" }
  | undefined => {
  const explicitFormat = responseFormat || response_format;
  if (explicitFormat) {
    if (
      explicitFormat.type === "json_schema" &&
      !explicitFormat.json_schema?.schema
    ) {
      throw new Error(
        "responseFormat json_schema requires a defined schema object"
      );
    }
    return explicitFormat;
  }

  const schema = outputSchema || output_schema;
  if (!schema) return undefined;

  if (!schema.name || !schema.schema) {
    throw new Error("outputSchema requires both name and schema");
  }

  return {
    type: "json_schema",
    json_schema: {
      name: schema.name,
      schema: schema.schema,
      ...(typeof schema.strict === "boolean" ? { strict: schema.strict } : {}),
    },
  };
};

export type ImageEditParams = {
  imageBuffer: Buffer;
  /** Nome do arquivo enviado (só para o multipart/form-data; não precisa ser real). */
  imageFilename: string;
  imageMimeType: string;
  prompt: string;
  size?: "1024x1024" | "1536x1024" | "1024x1536" | "auto";
  /** Sem ele vale LLM_IMAGE_QUALITY. */
  quality?: "low" | "medium" | "high" | "xhigh" | "max" | "auto";
  background?: "transparent" | "opaque" | "auto";
  inputFidelity?: "low" | "high";
  /** Sem ele vale LLM_IMAGE_MODEL. */
  model?: string;
  /** Imagens de entrada adicionais (referências); vão depois da principal, no mesmo campo `image[]`. */
  imagensExtras?: Array<{ buffer: Buffer; mimeType: string; filename: string }>;
};

export type ImageEditResult = {
  buffer: Buffer;
  /** Vercel: a chamada força PNG. OpenRouter: o formato que o modelo devolver. */
  mimeType: string;
};

/**
 * Edita uma imagem existente a partir de um prompt textual.
 * - Vercel AI Gateway: endpoint de edição no formato da OpenAI (`/v1/images/edits`, multipart/form-data,
 *   resposta em base64) — verificado com openai/gpt-image-2 em 02/12/2026.
 * - OpenRouter: não tem esse endpoint; a edição vai pelo chat completions com `modalities: ["image", "text"]`
 *   e a imagem volta em `message.images` (qualidade, fundo e fidelidade não se aplicam).
 */
export async function generateImageEdit(params: ImageEditParams): Promise<ImageEditResult> {
  const { gateway, apiKey, baseUrl } = configGateway();
  const model = modeloNoGateway(params.model ?? ENV.llmImageModel);
  const imagens = [
    { buffer: params.imageBuffer, mimeType: params.imageMimeType, filename: params.imageFilename },
    ...(params.imagensExtras ?? []),
  ];

  if (gateway === "openrouter") {
    const response = await fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: { "content-type": "application/json", authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({
        model,
        modalities: ["image", "text"],
        messages: [{
          role: "user",
          content: [
            { type: "text", text: params.prompt },
            ...imagens.map(img => ({
              type: "image_url",
              image_url: { url: `data:${img.mimeType};base64,${img.buffer.toString("base64")}` },
            })),
          ],
        }],
      }),
      signal: AbortSignal.timeout(180_000),
    });
    if (!response.ok) {
      throw new Error(`Image edit failed: ${response.status} ${response.statusText} – ${await response.text()}`);
    }
    const data = (await response.json()) as { choices?: Array<{ message?: { images?: Array<{ image_url?: { url?: string } }> } }> };
    const url = data.choices?.[0]?.message?.images?.[0]?.image_url?.url ?? "";
    const match = /^data:([^;]+);base64,(.+)$/s.exec(url);
    if (!match) throw new Error("Image edit response missing message.images[0]");
    return { buffer: Buffer.from(match[2], "base64"), mimeType: match[1] };
  }

  const form = new FormData();
  form.append("model", model);
  form.append("prompt", params.prompt);
  form.append("size", params.size ?? "1024x1024");
  form.append("quality", params.quality ?? ENV.llmImageQuality);
  if (params.background) form.append("background", params.background);
  if (params.inputFidelity) form.append("input_fidelity", params.inputFidelity);
  form.append("output_format", "png");
  for (const img of imagens) {
    form.append("image[]", new Blob([new Uint8Array(img.buffer)], { type: img.mimeType }), img.filename);
  }

  const response = await fetch(`${baseUrl}/images/edits`, {
    method: "POST",
    headers: { authorization: `Bearer ${apiKey}` },
    body: form,
    signal: AbortSignal.timeout(180_000),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      `Image edit failed: ${response.status} ${response.statusText} – ${errorText}`,
    );
  }

  const data = (await response.json()) as { data?: Array<{ b64_json?: string }> };
  const b64 = data.data?.[0]?.b64_json;
  if (!b64) {
    throw new Error("Image edit response missing data[0].b64_json");
  }

  return { buffer: Buffer.from(b64, "base64"), mimeType: "image/png" };
}

export async function invokeLLM(params: InvokeParams): Promise<InvokeResult> {
  const { gateway, apiKey, baseUrl } = configGateway();

  const {
    messages,
    tools,
    toolChoice,
    tool_choice,
    outputSchema,
    output_schema,
    responseFormat,
    response_format,
  } = params;

  const payload: Record<string, unknown> = {
    model: modeloNoGateway(params.model ?? ENV.llmModel),
    messages: messages.map(normalizeMessage),
  };

  if (tools && tools.length > 0) {
    payload.tools = tools;
  }
  const reasoningEffort = params.reasoningEffort ?? ENV.llmReasoningEffort;
  if (reasoningEffort) {
    // O OpenRouter usa o formato unificado `reasoning`; o Vercel aceita o `reasoning_effort` da OpenAI.
    if (gateway === "openrouter") payload.reasoning = { effort: reasoningEffort };
    else payload.reasoning_effort = reasoningEffort;
  }
  if (params.maxCompletionTokens) payload.max_completion_tokens = params.maxCompletionTokens;

  const normalizedToolChoice = normalizeToolChoice(
    toolChoice || tool_choice,
    tools
  );
  if (normalizedToolChoice) {
    payload.tool_choice = normalizedToolChoice;
  }

  const normalizedResponseFormat = normalizeResponseFormat({
    responseFormat,
    response_format,
    outputSchema,
    output_schema,
  });

  if (normalizedResponseFormat) {
    payload.response_format = normalizedResponseFormat;
  }

  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(
      `LLM invoke failed: ${response.status} ${response.statusText} – ${errorText}`
    );
  }

  return (await response.json()) as InvokeResult;
}
