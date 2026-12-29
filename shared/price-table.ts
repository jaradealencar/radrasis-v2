/**
 * Formato do `contentJson` de `price_table_sections` (Tabela de Preços).
 * Compartilhado entre client (editor visual em TabelaPrecos.tsx) e server
 * (normalização de IDs em server/integrations/priceTableIds.ts e o export
 * REST em server/routes/price-table-api.ts) para os dois lados concordarem
 * exatamente na forma do JSON gravado no banco.
 *
 * `id` em ConfigItem e MarginRow é um identificador estável e numérico,
 * atribuído automaticamente pelo servidor (nunca pelo client) na primeira
 * vez que a linha/regra é salva, e nunca reaproveitado — existe para o
 * precificador automatizado externo referenciar uma linha/regra específica
 * sem depender do texto do label. `id: 0` é a sentinela "ainda não
 * atribuído" usada pelo client ao criar uma linha/regra nova.
 */
export interface ConfigItem {
  id: number;
  label: string;
  value: string;
  highlight?: string;
  note?: string;
}

export interface ValorMinimoServico {
  id: string;
  servico: string;
  valor: number;
  observacoes: string[];
}

/** Linha reservada para guardar a configuração compartilhada sem nova tabela. */
export const PAGINA_CONFIG_VALORES_MINIMOS = -1;
export const TITULO_CONFIG_VALORES_MINIMOS = "__VALORES_MINIMOS_COMPARTILHADOS__";

/** Valores mínimos comerciais aplicáveis a todas as páginas das tabelas. */
export const VALORES_MINIMOS_SERVICOS: ValorMinimoServico[] = [
  { id: "letra-soldada", servico: "Letra soldada", valor: 700, observacoes: [] },
  {
    id: "materiais-diversos-corte",
    servico: "Letra em materiais diversos",
    valor: 450,
    observacoes: ["Apenas corte"],
  },
  { id: "pintura", servico: "Pintura", valor: 350, observacoes: [] },
  {
    id: "montagem",
    servico: "Montagem",
    valor: 300,
    observacoes: ["Instalação de LED ou colagem de acrílico"],
  },
  {
    id: "gabarito",
    servico: "Gabarito",
    valor: 60,
    observacoes: [
      "Não vendemos avulso para letreiros não fabricados por nós.",
    ],
  },
  {
    id: "embalagem",
    servico: "Embalagem",
    valor: 60,
    observacoes: [
      "Cobrar valor mínimo de R$ 85,00 para embalar serviços de clientes do MS que queiram enviar algo junto com o pedido.",
      "Chapas de ACM grandes têm preço diferenciado por m².",
    ],
  },
] as const;

export const OBSERVACAO_VALORES_MINIMOS_SERVICOS =
  "Para fontes, LEDs e outros acessórios, não há valor mínimo.";

export const OBSERVACAO_PRECOS_MINIMOS_PRODUTOS =
  "Os valores mínimos dos produtos correspondem ao preço dos produtos, não a um valor mínimo de venda. Embalagem e gabarito são cobrados à parte e não estão incluídos nos preços mínimos dos produtos.";

/** Identifica os valores mínimos antigos, substituídos pela regra compartilhada acima. */
export function ehRegraValorMinimoLegada(rotulo: unknown): boolean {
  if (typeof rotulo !== "string") return false;
  const normalizado = rotulo
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR");
  return (
    /\bvalor\s+minimo\b/.test(normalizado) ||
    /^minim[oa]\b/.test(normalizado) ||
    /^pintura\s+minim[oa]\b/.test(normalizado)
  );
}

export function removerRegrasValorMinimoLegadas(items: ConfigItem[]): ConfigItem[] {
  return items.filter(item => !ehRegraValorMinimoLegada(item.label));
}

export interface MarginRow {
  id: number;
  label: string;
  values: string[];
}

export interface ContentJson {
  type: "config" | "margin_table" | "margin_table_multi" | "list" | "rich_text";
  columns?: string[];
  /** IDs persistentes das faixas, na mesma ordem das células de MarginRow.values. */
  faixaIds?: number[];
  rows?: MarginRow[];
  items?: ConfigItem[] | string[];
  html?: string;
  /** Regras automáticas já aplicadas ao conteúdo para evitar reaplicação. */
  appliedAdjustments?: string[];
}
