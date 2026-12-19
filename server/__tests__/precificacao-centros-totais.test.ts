import { readFileSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, it } from "vitest";

const html = readFileSync(new URL("../assets/cpq-tempos-processos.html", import.meta.url), "utf8");
const functions = ["monthlyCostItemsInfo", "centerDirectMonthlyCostInfo", "centerMonthlyCostInfo", "centerCostForPeriod", "centerHourlyCostInfo", "centerCostSummaryInfo"];

function calculator(overrides: Record<string, unknown> = {}) {
  const context = vm.createContext({
    state: { months: [{}, {}, {}] },
    numberValue: (value: unknown) => value == null || String(value).trim() === "" ? NaN : Number(value),
    hasEmployeeRoster: () => true,
    employeeCenterCost: () => ({ hasAssignments: true, allocationValid: true, salaryKnownCount: 1, assigned: [{}, {}], salarySubtotal: 1650, costComplete: false, monthlyCost: NaN }),
    administrativeCostAllocationForCenter: () => ({ complete: true, monthlyCost: 5891.67 }),
    centerCapacityHours: () => 921.6,
    centerEmployeeCount: () => 2,
    centerCostPendingReason: () => "informar o salário de colaborador pendente.",
    formatCurrency: (value: number, digits = 2) => value.toFixed(digits),
    ...overrides,
  });
  for (const name of functions) {
    const start = html.indexOf("      function " + name + "(");
    const end = html.indexOf("\n      function ", start + 1);
    if (start < 0 || end < 0) throw new Error("Função ausente: " + name);
    vm.runInContext(html.slice(start, end), context);
  }
  context.center = { name: "Montagem de Letreiros", monthlyCosts: [{ name: "Consumíveis", monthlyCost: "400" }] };
  vm.runInContext("cost = centerMonthlyCostInfo(center); hourly = centerHourlyCostInfo(center, cost); summary = centerCostSummaryInfo(center, cost, hourly)", context);
  return context;
}

describe("totais conhecidos dos centros de custo", () => {
  it("mantém o script da calculadora válido", () => {
    const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
    expect(script).toBeTruthy();
    expect(() => new vm.Script(script!)).not.toThrow();
  });
  it("mostra subtotal e custo-hora parciais sem liberar o custo definitivo quando falta salário", () => {
    const result = calculator();
    expect(result.summary.totalLabel).toBe("7941.67 (parcial)");
    expect(result.summary.hourlyLabel).toBe("25.8518 / hora-pessoa (parcial)");
    expect(result.summary.note).toContain("colaborador pendente");
    expect(result.cost.complete).toBe(false);
    expect(Number.isNaN(result.cost.monthlyCost)).toBe(true);
    expect(Number.isNaN(result.hourly.costPerHour)).toBe(true);
  });

  it("recalcula o total completo com encargos quando a equipe está preenchida", () => {
    const result = calculator({ employeeCenterCost: () => ({ hasAssignments: true, allocationValid: true, salaryKnownCount: 2, assigned: [{}, {}], salarySubtotal: 3300, costComplete: true, monthlyCost: 5000 }) });
    expect(result.cost.monthlyCost).toBeCloseTo(11291.67);
    expect(result.summary.totalLabel).toBe("11291.67");
    expect(result.summary.hourlyLabel).not.toContain("parcial");
  });

  it("mantém pendente quando nenhum salário é conhecido ou o rateio está inválido", () => {
    for (const allocationValid of [true, false]) {
      const result = calculator({ employeeCenterCost: () => ({ hasAssignments: true, allocationValid, salaryKnownCount: 0, assigned: [{}, {}], salarySubtotal: NaN, costComplete: false, monthlyCost: NaN }) });
      expect(result.summary.totalLabel).toBe("Pendente");
      expect(result.summary.hourlyLabel).toBe("Pendente");
    }
  });

  it("não estima total sem ADM e não calcula custo-hora sem capacidade", () => {
    const withoutAdmin = calculator({ administrativeCostAllocationForCenter: () => ({ complete: false, monthlyCost: NaN }) });
    expect(withoutAdmin.summary.totalLabel).toBe("Pendente");
    const withoutHours = calculator({ centerCapacityHours: () => 0 });
    expect(withoutHours.summary.totalLabel).toContain("7941.67");
    expect(withoutHours.summary.hourlyLabel).toBe("Horas úteis pendentes");
  });
});
