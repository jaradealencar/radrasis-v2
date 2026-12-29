import { describe, expect, it } from "vitest";
import {
  addBusinessDays,
  businessDaysBetween,
  calcularPlanoOrdem,
  dateFromKey,
  listarAfazeresDoSetor,
  PCP_STAGES,
  type PCPOrdemLike,
  toDateKeyPcpTimestamp,
} from "./pcp-acompanhamento-model";

function order(overrides: Partial<PCPOrdemLike> = {}): PCPOrdemLike {
  return {
    id: 1,
    osNumero: "9001",
    clienteNome: "Cliente teste",
    dataEntrada: "2027-01-04",
    dataPrazo: "2027-01-14",
    setores: [
      {
        id: 1,
        setorNome: "projeto",
        ativo: true,
        status: "nao_iniciado",
        diasAlocados: 1,
        dataInicio: null,
        dataFim: null,
        dataFimPrevista: "2027-01-05",
      },
      {
        id: 2,
        setorNome: "corte_laser",
        ativo: true,
        status: "nao_iniciado",
        diasAlocados: 1,
        dataInicio: null,
        dataFim: null,
        dataFimPrevista: "2027-01-06",
      },
      {
        id: 3,
        setorNome: "corte_router",
        ativo: true,
        status: "nao_iniciado",
        diasAlocados: 1,
        dataInicio: null,
        dataFim: null,
        dataFimPrevista: "2027-01-06",
      },
      {
        id: 4,
        setorNome: "montagem",
        ativo: true,
        status: "nao_iniciado",
        diasAlocados: 2,
        dataInicio: null,
        dataFim: null,
        dataFimPrevista: "2027-01-12",
      },
      {
        id: 5,
        setorNome: "expedicao",
        ativo: true,
        status: "nao_iniciado",
        diasAlocados: 2,
        dataInicio: null,
        dataFim: null,
        dataFimPrevista: "2027-01-14",
      },
    ],
    ...overrides,
  };
}

describe("modelo de acompanhamento do PCP", () => {
  it("pula fim de semana e feriados do calendário do PCP", () => {
    expect(
      addBusinessDays(dateFromKey("2026-12-31"), 1).toISOString().slice(0, 10)
    ).toBe("2027-01-04");
    expect(
      businessDaysBetween(dateFromKey("2026-12-31"), dateFromKey("2027-01-04"))
    ).toBe(1);
  });

  it("calcula metas reversas e respeita dependências paralelas", () => {
    const plan = calcularPlanoOrdem(order(), dateFromKey("2027-01-04"));
    expect(plan).not.toBeNull();
    const byKey = new Map(plan!.etapas.map(etapa => [etapa.key, etapa]));
    expect(
      byKey.get("corte_laser")?.metaInterna.toISOString().slice(0, 10)
    ).toBe("2027-01-08");
    expect(
      byKey.get("corte_router")?.metaInterna.toISOString().slice(0, 10)
    ).toBe("2027-01-08");
    expect(byKey.get("montagem")?.metaInterna.toISOString().slice(0, 10)).toBe(
      "2027-01-12"
    );
    expect(byKey.get("expedicao")?.metaInterna.toISOString().slice(0, 10)).toBe(
      "2027-01-14"
    );
  });

  it("usa a entrega prometida no MubiSys como prazo final do calendário", () => {
    const plan = calcularPlanoOrdem(
      order({ dataEntregaMubiSys: "2027-01-15" }),
      dateFromKey("2027-01-04")
    );
    expect(plan?.fonteDataEntrega).toBe("mubisys");
    expect(plan?.dataEntregaOs.toISOString().slice(0, 10)).toBe("2027-01-15");
    expect(
      plan?.etapas
        .find(etapa => etapa.key === "expedicao")
        ?.metaInterna.toISOString()
        .slice(0, 10)
    ).toBe("2027-01-15");
  });

  it("conta o atraso final em dias úteis depois da data prometida", () => {
    expect(
      businessDaysBetween(dateFromKey("2027-01-15"), dateFromKey("2027-01-19"))
    ).toBe(2);
    expect(
      businessDaysBetween(dateFromKey("2027-01-15"), dateFromKey("2027-01-15"))
    ).toBe(0);
  });

  it("usa o dia civil de Cuiabá ao avaliar o timestamp do despacho", () => {
    expect(toDateKeyPcpTimestamp(new Date("2027-01-16T02:00:00.000Z"))).toBe(
      "2027-01-15"
    );
  });

  it("lista etapas agendadas no dia e não repete ordens concluídas", () => {
    const ordens = [
      order({
        setores: order().setores.map(setor =>
          setor.setorNome === "corte_laser"
            ? {
                ...setor,
                dataInicio: "2027-01-07",
                dataFimPrevista: "2027-01-08",
              }
            : setor
        ),
      }),
      order({
        id: 2,
        osNumero: "9002",
        setores: order().setores.map(setor =>
          setor.setorNome === "corte_laser"
            ? {
                ...setor,
                status: "concluido",
                dataInicio: "2027-01-07",
                dataFimPrevista: "2027-01-08",
              }
            : setor
        ),
      }),
    ];

    expect(
      listarAfazeresDoSetor(ordens, "corte_laser", "2027-01-08").map(
        item => item.ordem.osNumero
      )
    ).toEqual(["9001"]);
  });

  it("lista expedições pela data prevista e exclui ordens despachadas", () => {
    const ordens = [
      order(),
      order({
        id: 2,
        osNumero: "9002",
        despachoStatus: "despachado",
      }),
    ];

    expect(
      listarAfazeresDoSetor(ordens, "expedicao", "2027-01-14").map(
        item => item.ordem.osNumero
      )
    ).toEqual(["9001"]);
    expect(listarAfazeresDoSetor(ordens, "expedicao", "2027-01-13")).toEqual(
      []
    );
  });

  it("bloqueia etapa enquanto qualquer dependência ativa não concluiu", () => {
    const plan = calcularPlanoOrdem(order(), dateFromKey("2027-01-04"));
    const corte = plan?.etapas.find(etapa => etapa.key === "corte_laser");
    expect(corte?.visualStatus).toBe("bloqueado");
    expect(corte?.blockedBy).toEqual(["projeto"]);
  });

  it("marca a previsão como risco quando ultrapassa o prazo final", () => {
    const plan = calcularPlanoOrdem(order(), dateFromKey("2027-01-14"));
    expect(plan?.emRisco).toBe(true);
    expect(plan?.folgaDiasUteis).toBeLessThan(0);
    expect(plan?.dataPrevistaEntrega > plan!.dataEntregaOs).toBe(true);
  });

  it("calcula atraso útil de uma etapa concluída após a meta", () => {
    const input = order({
      setores: order().setores.map(setor =>
        setor.setorNome === "projeto"
          ? { ...setor, status: "concluido", dataFim: "2027-01-08" }
          : setor
      ),
    });
    const plan = calcularPlanoOrdem(input, dateFromKey("2027-01-04"));
    const projeto = plan?.etapas.find(etapa => etapa.key === "projeto");
    expect(projeto?.diasAtraso).toBeGreaterThan(0);
    expect(PCP_STAGES).toHaveLength(11);
  });
});
