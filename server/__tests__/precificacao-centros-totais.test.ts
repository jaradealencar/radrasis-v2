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

describe("rateio igual do ADM Geral", () => {
  function distribution(adminCost: unknown = "1200") {
    const context = vm.createContext({
      state: { centers: [
        { name: "ADM Geral", monthlyCost: adminCost, monthlyCosts: [] },
        { name: "Montagem", monthlyCost: "300", monthlyCosts: [{ name: "Consumíveis", monthlyCost: "30" }] },
        { name: "Pintura", monthlyCost: "600", monthlyCosts: [{ name: "Consumíveis", monthlyCost: "60" }] },
      ] },
      hasEmployeeRoster: () => false,
      numberValue: (value: unknown) => value == null || String(value).trim() === "" ? NaN : Number(value),
      centerCapacityHours: () => { throw new Error("Horas não devem afetar o rateio igual"); },
      expeditionCapacityHours: () => { throw new Error("Expedição participa mesmo sem horas cadastradas"); },
      formatCurrency: (value: number) => value.toFixed(2),
    });
    loadFunctions(context, ["monthlyCostItemsInfo", "centerDirectMonthlyCostInfo", "administrativeCostDistributionInfo", "administrativeCostAllocationForCenter", "administrativeCostAllocationDetail", "centerMonthlyCostInfo"]);
    return context;
  }

  it("divide igualmente entre todos os demais centros e Expedição sem exigir capacidade", () => {
    const context = distribution();
    const result = vm.runInContext("['Montagem', 'Pintura', 'Expedição'].map(administrativeCostAllocationForCenter)", context);
    expect(result.map((item: { monthlyCost: number }) => item.monthlyCost)).toEqual([400, 400, 400]);
    expect(result.reduce((sum: number, item: { monthlyCost: number }) => sum + item.monthlyCost, 0)).toBe(1200);
    expect(vm.runInContext("administrativeCostAllocationForCenter('ADM Geral').monthlyCost", context)).toBe(0);
    expect(vm.runInContext("administrativeCostAllocationDetail(administrativeCostAllocationForCenter('Montagem'))", context)).toContain("1200.00 ÷ 3 centros");
  });

  it("soma a parcela ao custo próprio e preserva a origem sem duplicá-la", () => {
    const context = distribution();
    const totals = vm.runInContext("state.centers.map(centerMonthlyCostInfo)", context);
    expect(totals.map((cost: { monthlyCost: number }) => cost.monthlyCost)).toEqual([1200, 730, 1060]);
  });

  it("recalcula a parcela ao adicionar um centro e conta Expedição uma única vez", () => {
    const context = distribution();
    vm.runInContext("state.centers.push({name: 'Projetos'}, {name: 'Expedição'})", context);
    expect(vm.runInContext("administrativeCostAllocationForCenter('Projetos').monthlyCost", context)).toBe(300);
    expect(vm.runInContext("administrativeCostDistributionInfo().recipientCount", context)).toBe(4);
  });

  it("mantém o rateio pendente quando falta o custo administrativo e aceita zero explícito", () => {
    expect(vm.runInContext("administrativeCostAllocationForCenter('Montagem').complete", distribution(""))).toBe(false);
    expect(vm.runInContext("administrativeCostAllocationForCenter('Montagem').monthlyCost", distribution("0"))).toBe(0);
  });
});
