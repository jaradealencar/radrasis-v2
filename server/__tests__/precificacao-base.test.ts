import { describe, expect, it } from "vitest";
import {
  calcularFaturamentoAnualReferencia,
  calcularFaturamentoMedioAnoReferencia,
  calcularPercentualAdmSobreFaturamento,
  type FaturamentoMensalReferencia,
} from "../services/precificacaoBase";

const agora = new Date(Date.UTC(2026, 11, 19));

function faturamentosDoUltimoAno(): FaturamentoMensalReferencia[] {
  return Array.from({ length: 12 }, (_, index) => {
    const date = new Date(Date.UTC(2025, 11 + index, 1));
    return {
      ano: date.getUTCFullYear(),
      mes: date.getUTCMonth() + 1,
      faturamento: 100_000,
      origem: "Painel Financeiro",
    };
  });
}

describe("referência anual de faturamento para a base da Precificação", () => {
  it("soma os 12 meses fechados anteriores e não inclui o mês corrente", () => {
    const result = calcularFaturamentoAnualReferencia([
      ...faturamentosDoUltimoAno(),
      { ano: 2026, mes: 12, faturamento: 999_999, origem: "Painel Financeiro" },
    ], agora);

    expect(result.faturamentoAnual).toBe(1_200_000);
    expect(result.mesesDisponiveis).toBe(12);
    expect(result.mesesFaltantes).toEqual([]);
    expect(result.periodo).toBe("dez/2025 a nov/2026");
  });

  it("não anualiza nem apresenta total oficial quando falta algum mês", () => {
    const result = calcularFaturamentoAnualReferencia(faturamentosDoUltimoAno().slice(1), agora);

    expect(result.faturamentoAnual).toBeNull();
    expect(result.mesesDisponiveis).toBe(11);
    expect(result.mesesFaltantes).toEqual(["dez/2025"]);
  });

  it("trata faturamento zero como mês informado e ignora valores inválidos", () => {
    const rows = faturamentosDoUltimoAno();
    rows[0] = { ...rows[0]!, faturamento: 0 };
    rows.push({ ano: 2026, mes: 13, faturamento: 100, origem: "Painel Financeiro" });
    rows.push({ ano: 2026, mes: 3, faturamento: Number.NaN, origem: "Painel Financeiro" });

    const result = calcularFaturamentoAnualReferencia(rows, agora);

    expect(result.faturamentoAnual).toBe(1_100_000);
    expect(result.mesesDisponiveis).toBe(12);
  });

  it("calcula o ADM anual como percentual do faturamento anual", () => {
    expect(calcularPercentualAdmSobreFaturamento(5_000, 1_200_000)).toEqual({
      custoAnualAdm: 60_000,
      percentual: 5,
    });
    expect(calcularPercentualAdmSobreFaturamento(null, 1_200_000)).toEqual({
      custoAnualAdm: null,
      percentual: null,
    });
  });

  it("calcula a média mensal de 2026 com meses fechados e ignora dezembro ainda em andamento", () => {
    const meses2026 = Array.from({ length: 12 }, (_, index) => ({
      ano: 2026,
      mes: index + 1,
      faturamento: index === 11 ? 900_000 : 100_000,
      origem: "Painel Financeiro",
    }));
    const result = calcularFaturamentoMedioAnoReferencia(meses2026, 2026, agora);

    expect(result.faturamentoMedio).toBe(100_000);
    expect(result.mesesDisponiveis).toBe(11);
    expect(result.mesesEsperados).toBe(11);
    expect(result.mesesFaltantes).toEqual([]);
    expect(result.periodo).toBe("jan a nov/2026");
  });

  it("faz a média só dos meses informados e conta um mês com faturamento zero", () => {
    const result = calcularFaturamentoMedioAnoReferencia([
      { ano: 2026, mes: 1, faturamento: 0, origem: "Painel Financeiro" },
      { ano: 2026, mes: 2, faturamento: 20_000, origem: "MubiSys" },
      { ano: 2026, mes: 12, faturamento: 900_000, origem: "Painel Financeiro" },
    ], 2026, agora);

    expect(result.faturamentoMedio).toBe(10_000);
    expect(result.mesesDisponiveis).toBe(2);
    expect(result.mesesFaltantes).toContain("mar/2026");
    expect(result.fonte).toBe("Painel Financeiro + MubiSys");
  });
});
