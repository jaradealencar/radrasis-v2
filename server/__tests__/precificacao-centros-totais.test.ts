import { readFileSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, it } from "vitest";

const html = readFileSync(new URL("../assets/cpq-tempos-processos.html", import.meta.url), "utf8");
const functions = ["monthlyCostItemsInfo", "centerDirectMonthlyCostInfo", "administrativeCostAllocationDetail", "centerMonthlyCostInfo", "centerCostForPeriod", "centerHourlyCostInfo", "centerCostSummaryInfo"];

function loadFunctions(context: vm.Context, names: string[]) {
  for (const name of names) {
    const start = html.indexOf("      function " + name + "(");
    const end = html.indexOf("\n      function ", start + 1);
    if (start < 0 || end < 0) throw new Error("Função ausente: " + name);
    vm.runInContext(html.slice(start, end), context);
  }
}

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
  loadFunctions(context, functions);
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
    expect(result.summary.totalLabel).toBe("2050.00 (parcial)");
    expect(result.summary.hourlyLabel).toBe("6.6732 / hora-pessoa (parcial)");
    expect(result.summary.note).toContain("colaborador pendente");
    expect(result.cost.complete).toBe(false);
    expect(Number.isNaN(result.cost.monthlyCost)).toBe(true);
    expect(Number.isNaN(result.hourly.costPerHour)).toBe(true);
  });

  it("recalcula o total completo com encargos quando a equipe está preenchida", () => {
    const result = calculator({ employeeCenterCost: () => ({ hasAssignments: true, allocationValid: true, salaryKnownCount: 2, assigned: [{}, {}], salarySubtotal: 3300, costComplete: true, monthlyCost: 5000 }) });
    expect(result.cost.monthlyCost).toBeCloseTo(5400);
    expect(result.summary.totalLabel).toBe("5400.00");
    expect(result.summary.hourlyLabel).not.toContain("parcial");
  });

  it("mantém pendente quando nenhum salário é conhecido ou o rateio está inválido", () => {
    for (const allocationValid of [true, false]) {
      const result = calculator({ employeeCenterCost: () => ({ hasAssignments: true, allocationValid, salaryKnownCount: 0, assigned: [{}, {}], salarySubtotal: NaN, costComplete: false, monthlyCost: NaN }) });
      expect(result.summary.totalLabel).toBe("Pendente");
      expect(result.summary.hourlyLabel).toBe("Pendente");
    }
  });

  it("não depende do preenchimento do ADM para custear um setor e deixa horas pendentes sem capacidade", () => {
    const withoutAdmin = calculator({ administrativeCostAllocationForCenter: () => ({ complete: false, monthlyCost: NaN }) });
    expect(withoutAdmin.summary.totalLabel).toBe("2050.00 (parcial)");
    const withoutHours = calculator({ centerCapacityHours: () => 0 });
    expect(withoutHours.summary.totalLabel).toContain("2050.00");
    expect(withoutHours.summary.hourlyLabel).toBe("Horas úteis pendentes");
  });
});

describe("ADM Geral fora do custo dos setores", () => {
  function distribution(adminCost: unknown = "1200") {
    const context = vm.createContext({
      state: { centers: [
        { name: "ADM Geral", monthlyCost: adminCost, monthlyCosts: [] },
        { name: "Montagem", monthlyCost: "300", monthlyCosts: [{ name: "Consumíveis", monthlyCost: "30" }] },
        { name: "Pintura", monthlyCost: "600", monthlyCosts: [{ name: "Consumíveis", monthlyCost: "60" }] },
      ] },
      hasEmployeeRoster: () => false,
      numberValue: (value: unknown) => value == null || String(value).trim() === "" ? NaN : Number(value),
      formatCurrency: (value: number) => value.toFixed(2),
    });
    loadFunctions(context, ["monthlyCostItemsInfo", "centerDirectMonthlyCostInfo", "administrativeCostAllocationForCenter", "administrativeCostAllocationDetail", "centerMonthlyCostInfo"]);
    return context;
  }

  it("não distribui o custo administrativo aos setores, mesmo quando o valor do ADM ainda está pendente", () => {
    const context = distribution();
    const result = vm.runInContext("['Montagem', 'Pintura', 'Expedição'].map(administrativeCostAllocationForCenter)", context);
    expect(result.map((item: { monthlyCost: number }) => item.monthlyCost)).toEqual([0, 0, 0]);
    expect(vm.runInContext("administrativeCostAllocationForCenter('ADM Geral').monthlyCost", context)).toBe(0);
    expect(vm.runInContext("administrativeCostAllocationForCenter('Montagem').complete", context)).toBe(true);
    expect(vm.runInContext("administrativeCostAllocationDetail(administrativeCostAllocationForCenter('Montagem'))", context)).toContain("média mensal do faturamento de 2026");
  });

  it("mantém o custo mensal de cada setor separado do custo do ADM Geral", () => {
    const context = distribution();
    const totals = vm.runInContext("state.centers.map(centerMonthlyCostInfo)", context);
    expect(totals.map((cost: { monthlyCost: number }) => cost.monthlyCost)).toEqual([1200, 330, 660]);
  });

  it("não altera o custo de outros setores ao adicionar um centro", () => {
    const context = distribution();
    vm.runInContext("state.centers.push({name: 'Projetos', monthlyCost: '500', monthlyCosts: []})", context);
    expect(vm.runInContext("administrativeCostAllocationForCenter('Projetos').monthlyCost", context)).toBe(0);
    expect(vm.runInContext("centerMonthlyCostInfo(state.centers[1]).monthlyCost", context)).toBe(330);
  });

  it("não bloqueia custo dos setores quando o custo do ADM está pendente", () => {
    const context = distribution("");
    expect(vm.runInContext("administrativeCostAllocationForCenter('Montagem').complete", context)).toBe(true);
    expect(vm.runInContext("centerMonthlyCostInfo(state.centers[1]).monthlyCost", context)).toBe(330);
  });
});
