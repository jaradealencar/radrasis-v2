import { describe, expect, it } from "vitest";
import {
  OBSERVACAO_PRECOS_MINIMOS_PRODUTOS,
  ehRegraValorMinimoLegada,
  OBSERVACAO_VALORES_MINIMOS_SERVICOS,
  removerRegrasValorMinimoLegadas,
  VALORES_MINIMOS_SERVICOS,
} from "../../shared/price-table";

describe("valores mínimos das tabelas de preço", () => {
  it("mantém os seis valores comerciais acordados", () => {
    expect(
      VALORES_MINIMOS_SERVICOS.map(item => [
        item.servico,
        item.valor,
        item.observacoes,
      ])
    ).toEqual([
      ["Letra soldada", 700, []],
      ["Letra em materiais diversos", 450, ["Apenas corte"]],
      ["Pintura", 350, []],
      ["Montagem", 300, ["Instalação de LED ou colagem de acrílico"]],
      [
        "Gabarito",
        60,
        ["Não vendemos avulso para letreiros não fabricados por nós."],
      ],
      [
        "Embalagem",
        60,
        [
          "Cobrar valor mínimo de R$ 85,00 para embalar serviços de clientes do MS que queiram enviar algo junto com o pedido.",
          "Chapas de ACM grandes têm preço diferenciado por m².",
        ],
      ],
    ]);
    expect(OBSERVACAO_VALORES_MINIMOS_SERVICOS).toBe(
      "Para fontes, LEDs e outros acessórios, não há valor mínimo.",
    );
    expect(OBSERVACAO_PRECOS_MINIMOS_PRODUTOS).toContain(
      "não a um valor mínimo de venda",
    );
    expect(OBSERVACAO_PRECOS_MINIMOS_PRODUTOS).toContain(
      "Embalagem e gabarito são cobrados à parte",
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
