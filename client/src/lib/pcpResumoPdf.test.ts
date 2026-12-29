import { describe, expect, it } from "vitest";
import type { RouterOutputs } from "@/lib/trpc";
import { criarResumoPcpPdf } from "./pcpResumoPdf";

type OrdemPcp = RouterOutputs["pcp"]["listar"][number];

function ordem(index: number): OrdemPcp {
  return {
    id: index,
    osNumero: String(7600 + index),
    clienteNome: `Cliente ${index}`,
    statusLiberacaoPcp: "liberada",
    dataPrazo: "2026-12-31",
    dataEntregaMubiSys: "2026-12-31",
    setores: [
      {
        id: index * 10,
        setorNome: "projeto",
        ativo: true,
        status: "nao_iniciado",
        diasAlocados: 1,
        dataInicio: null,
        dataFim: null,
        dataFimPrevista: "2026-12-30",
      },
    ],
  } as OrdemPcp;
}

describe("resumo PDF do PCP", () => {
  it("mantém o resumo em uma página A4 mesmo com muitas ordens", () => {
    const pdf = criarResumoPcpPdf(
      Array.from({ length: 60 }, (_, index) => ordem(index + 1)),
      new Date("2026-12-29T12:00:00-04:00")
    );

    expect(pdf.getNumberOfPages()).toBe(1);
    expect(pdf.internal.pageSize.getWidth()).toBeCloseTo(210);
    expect(pdf.internal.pageSize.getHeight()).toBeCloseTo(297);
  });

  it("também gera uma página quando ainda não há O.S. liberada", () => {
    expect(
      criarResumoPcpPdf(
        [],
        new Date("2026-12-29T12:00:00-04:00")
      ).getNumberOfPages()
    ).toBe(1);
  });
});
