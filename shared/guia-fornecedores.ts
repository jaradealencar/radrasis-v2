/**
 * Constantes e tipos compartilhados para o Guia de Fornecedores e Questionário de Parceiros.
 */

export const PRODUTOS_FORNECEDOR_PADRAO = [
  { id: "letreiros", label: "Letreiros (Letra Caixa, ACM, etc.)" },
  { id: "banner_faixas", label: "Banner e faixas" },
  { id: "adesivos", label: "Adesivos (Impressão digital e vinil)" },
  { id: "totens", label: "Totens" },
  { id: "placas", label: "Placas (Fachadas e sinalização)" },
  { id: "luminosos", label: "Luminosos (Backlight, Frontlight)" },
  { id: "materiais_pdv", label: "Materiais de PDV (Displays, etc.)" },
  { id: "envelopamento_carros", label: "Envelopamento de carros e frotas" },
  { id: "sinalizacao_corporativa", label: "Sinalização corporativa" },
  { id: "brindes", label: "Brindes personalizados" },
  { id: "panfletos_folders", label: "Panfletos e folders" },
  { id: "rotulos_etiquetas", label: "Rótulos e etiquetas adesivas" },
  { id: "impressao_grande_formato", label: "Impressão de grande formato (lona, tecido, papel e canvas)" },
  { id: "papelaria_corporativa", label: "Papelaria corporativa e gráfica rápida" },
  { id: "materiais_editoriais", label: "Catálogos, revistas e materiais editoriais" },
  { id: "sinalizacao_interna", label: "Comunicação visual interna e wayfinding" },
  { id: "sinalizacao_seguranca", label: "Sinalização de segurança e industrial" },
  { id: "placas_braille", label: "Placas táteis e em Braille" },
  { id: "adesivacao_superficies", label: "Adesivação de vitrines, paredes e pisos" },
  { id: "backdrops_cenografia", label: "Backdrops, painéis para eventos e cenografia" },
  { id: "impressao_uv_rigidos", label: "Impressão UV em materiais rígidos (acrílico, PVC, PS e MDF)" },
  { id: "neon_flex_led", label: "Neon flex e letreiros de LED" },
  { id: "instalacao_manutencao", label: "Instalação e manutenção de comunicação visual" },
] as const;

export const PRODUTOS_FORNECEDOR_MENU_INICIAL = 11;

export const ABRANGENCIAS_ATENDIMENTO = ["cidade", "raio", "estado", "brasil"] as const;
export type AbrangenciaAtendimento = typeof ABRANGENCIAS_ATENDIMENTO[number];

export const MODALIDADES_ATENDIMENTO = ["com_instalacao", "sem_instalacao", "ambos"] as const;
export type ModalidadeAtendimento = typeof MODALIDADES_ATENDIMENTO[number];

export function rotuloAbrangenciaAtendimento(
  abrangencia: AbrangenciaAtendimento | null | undefined,
  uf?: string | null,
): string {
  switch (abrangencia) {
    case "raio": return "Cidade e raio de 300 km";
    case "estado": return uf ? `Todo o estado (${uf})` : "Todo o estado";
    case "brasil": return "Todo o Brasil";
    default: return "Somente a própria cidade";
  }
}

export function rotuloModalidadeAtendimento(
  modalidade: ModalidadeAtendimento | null | undefined,
): string | null {
  switch (modalidade) {
    case "com_instalacao": return "Com instalação";
    case "sem_instalacao": return "Sem instalação";
    case "ambos": return "Com ou sem instalação";
    default: return null;
  }
}

export type ProdutoFornecedorId = typeof PRODUTOS_FORNECEDOR_PADRAO[number]["id"];

export interface PerfilFornecedorEnriquecido {
  logoUrl?: string | null;
  abrangenciaAtendimento?: AbrangenciaAtendimento;
  modalidadeAtendimento?: ModalidadeAtendimento | null;
  atendeCidadesVizinhas: boolean;
  raioAtendimentoKm?: number | null;
  cidadesAtendidas?: string | null;
  produtos: string[];
  outrosProdutos?: string[] | null;
  telefoneContato?: string | null;
  whatsapp?: string | null;
  instagram?: string | null;
  site?: string | null;
  descricao?: string | null;
}
