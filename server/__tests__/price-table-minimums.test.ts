import { describe, expect, it } from "vitest";
import {
  ehRegraValorMinimoLegada,
  OBSERVACAO_VALORES_MINIMOS_SERVICOS,
  removerRegrasValorMinimoLegadas,
  VALORES_MINIMOS_SERVICOS,
} from "../../shared/price-table";

describe("valores mínimos das tabelas de preço", () => {
  it("mantém os cinco valores comerciais acordados", () => {
    expect(
      VALORES_MINIMOS_SERVICOS.map(item => [
        item.servico,
        item.detalhe,
        item.valor,
      ])
    ).toEqual([
      ["Letra soldada", null, 700],
      ["Letra em materiais diversos", "Apenas corte", 450],
      ["Pintura", null, 350],
      ["Montagem", "Instalação de LED ou colagem de acrílico", 300],
      ["Gabarito", null, 60],
    ]);
    expect(OBSERVACAO_VALORES_MINIMOS_SERVICOS).toBe(
      "Para fontes, LEDs e outros acessórios, não há valor mínimo.",
    );
  });

  it("identifica descrições antigas de valor mínimo sem afetar outros itens", () => {
    expect(ehRegraValorMinimoLegada("Valor Mínimo Inox")).toBe(true);
    expect(ehRegraValorMinimoLegada("valor minimo: R$ 170,00")).toBe(true);
    expect(ehRegraValorMinimoLegada("Mínimo gabarito kraft")).toBe(true);
    expect(ehRegraValorMinimoLegada("Pintura mínima - objeto pequeno")).toBe(true);
    expect(ehRegraValorMinimoLegada("Desconto máximo")).toBe(false);
    expect(ehRegraValorMinimoLegada(null)).toBe(false);

    expect(
      removerRegrasValorMinimoLegadas([
        { id: 1, label: "Desconto máximo", value: "2%" },
        { id: 2, label: "Valor Mínimo", value: "R$170,00" },
      ])
    ).toEqual([{ id: 1, label: "Desconto máximo", value: "2%" }]);
  });
});
