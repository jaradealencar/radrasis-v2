import { normalizarTelefone } from "../../shared/campanhas-whatsapp";

const URL_BASE_PROXYBOX = "https://proxybox.com.br/api/whatsapp/v1";
const TAMANHO_LOTE_PROXYBOX = 50;
const MAX_TELEFONES_POR_VALIDACAO = 100;

export interface ResultadoValidacaoNumeroWhatsapp {
  telefone: string;
  telefoneValido: boolean;
  temWhatsapp: boolean | null;
  numeroWhatsapp: string | null;
}

export function proxyboxWhatsappConfigurado(): boolean {
  return !!process.env.PROXYBOX_WHATSAPP_API_KEY?.trim();
}

function telefoneChave(bruto: string): string {
  return normalizarTelefone(bruto) ?? bruto.replace(/\D/g, "");
}

async function consultarLoteProxybox(numeros: string[]): Promise<Map<string, { existe: boolean; numero: string | null }>> {
  const apiKey = process.env.PROXYBOX_WHATSAPP_API_KEY?.trim();
  if (!apiKey) throw new Error("Configure PROXYBOX_WHATSAPP_API_KEY nos segredos do servidor.");

  let response: Response;
  try {
    response = await fetch(`${URL_BASE_PROXYBOX}/contacts/check`, {
      method: "POST",
      headers: { apikey: apiKey, "content-type": "application/json", accept: "application/json" },
      body: JSON.stringify({ numbers: numeros }),
      signal: AbortSignal.timeout(45_000),
    });
  } catch {
    throw new Error("Não foi possível consultar a API de validação do WhatsApp.");
  }

  if (response.status === 429) {
    throw new Error("A API de validação atingiu o limite de consultas. Tente novamente mais tarde.");
  }
  if (!response.ok) {
    throw new Error(`A API de validação do WhatsApp respondeu HTTP ${response.status}.`);
  }

  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    throw new Error("A API de validação do WhatsApp devolveu uma resposta inválida.");
  }
  const resultados = (payload as { data?: { results?: unknown } } | null)?.data?.results;
  if (!Array.isArray(resultados)) {
    throw new Error("A API de validação do WhatsApp devolveu uma resposta inválida.");
  }

  const porTelefone = new Map<string, { existe: boolean; numero: string | null }>();
  for (const item of resultados) {
    if (!item || typeof item !== "object") continue;
    const registro = item as { input?: unknown; exists?: unknown; number?: unknown };
    if (typeof registro.input !== "string" || typeof registro.exists !== "boolean") continue;
    const telefone = normalizarTelefone(registro.input);
    if (!telefone) continue;
    const numero = typeof registro.number === "string" ? normalizarTelefone(registro.number) : null;
    porTelefone.set(telefone, { existe: registro.exists, numero });
  }

  return porTelefone;
}

/** Verifica cadastro no WhatsApp sem enviar mensagens. A API externa aceita 50 números por chamada. */
export async function validarNumerosWhatsapp(telefonesBrutos: string[]): Promise<{
  verificadoEm: string;
  resultados: ResultadoValidacaoNumeroWhatsapp[];
}> {
  if (telefonesBrutos.length > MAX_TELEFONES_POR_VALIDACAO) {
    throw new Error(`Valide no máximo ${MAX_TELEFONES_POR_VALIDACAO} telefones por vez.`);
  }

  const telefones = [...new Set(telefonesBrutos.map(telefoneChave))];
  const validos = telefones.filter(telefone => !!normalizarTelefone(telefone));
  const resultadosPorTelefone = new Map<string, { existe: boolean; numero: string | null }>();

  for (let inicio = 0; inicio < validos.length; inicio += TAMANHO_LOTE_PROXYBOX) {
    const lote = validos.slice(inicio, inicio + TAMANHO_LOTE_PROXYBOX);
    const resultados = await consultarLoteProxybox(lote);
    for (const telefone of lote) {
      const resultado = resultados.get(telefone);
      if (!resultado) {
        throw new Error("A API de validação não retornou o resultado de todos os telefones.");
      }
      resultadosPorTelefone.set(telefone, resultado);
    }
  }

  return {
    verificadoEm: new Date().toISOString(),
    resultados: telefones.map(telefone => {
      const consulta = resultadosPorTelefone.get(telefone);
      return {
        telefone,
        telefoneValido: !!normalizarTelefone(telefone),
        temWhatsapp: consulta?.existe ?? null,
        numeroWhatsapp: consulta?.numero ?? null,
      };
    }),
  };
}
