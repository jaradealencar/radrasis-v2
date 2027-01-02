import { readFileSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, it } from "vitest";

const html = readFileSync(new URL("../assets/cpq-tempos-processos.html", import.meta.url), "utf8");
const functions = ["calculatePricingExample", "monthlyCostItemsInfo", "monthlyCostTotalsInfo", "monthlyCostValueLabel", "centerDirectMonthlyCostInfo", "administrativePricingMonthlyAmount", "administrativePricingCalculation", "pricingCenterCalculation", "percentageGroupCalculation", "percentageGroupCostBucket", "centerMonthlyCostInfo", "centerCostForPeriod", "centerHourlyCostInfo", "centerCostSummaryInfo"];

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
    centerCapacityHours: () => 921.6,
    centerEmployeeCount: () => 2,
    pricingAverageMonthlyRevenue: () => 300000,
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
      expect(result.summary.totalLabel).toBe("400.00 (parcial)");
      expect(result.summary.hourlyLabel).toContain("(parcial)");
      expect(Number.isNaN(result.cost.monthlyCost)).toBe(true);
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

describe("totais adicionais e grupos percentuais", () => {
  it("inclui custos adicionais conhecidos mesmo quando a mão de obra ainda está pendente", () => {
    const result = calculator({ hasEmployeeRoster: () => false });
    result.center = { name: "Logistica", monthlyCost: "", monthlyCosts: [{ name: "Frete", monthlyCost: "99" }] };
    vm.runInContext("cost = centerMonthlyCostInfo(center); hourly = centerHourlyCostInfo(center, cost); summary = centerCostSummaryInfo(center, cost, hourly)", result);

    expect(result.cost.additionalCost).toBe(99);
    expect(result.cost.monthlySubtotal).toBe(99);
    expect(result.cost.complete).toBe(false);
    expect(Number.isNaN(result.cost.monthlyCost)).toBe(true);
    expect(result.summary.totalLabel).toBe("99.00 (parcial)");
    expect(result.summary.note).toContain("Para completar:");
    expect(vm.runInContext("monthlyCostValueLabel(cost.additionalCost, cost.additionalSubtotal, cost.additional.complete)", result)).toBe("99.00");

    result.state.centers = [result.center];
    vm.runInContext("pricing = pricingCenterCalculation('Logistica', 300000)", result);
    expect(result.pricing.monthlyCost).toBe(99);
    expect(result.pricing.percent).toBeCloseTo(0.033);
    expect(result.pricing.estimated).toBe(true);
  });

  it("preserva linhas conhecidas como estimativa e bloqueia o preço definitivo com outra linha incompleta", () => {
    const result = calculator({ hasEmployeeRoster: () => false });
    result.center = { name: "Logistica", monthlyCost: "200", monthlyCosts: [
      { name: "Frete", monthlyCost: "99" },
      { name: "Seguro", monthlyCost: "" },
    ] };
    vm.runInContext("cost = centerMonthlyCostInfo(center); pricingAmount = administrativePricingMonthlyAmount(cost)", result);

    expect(result.cost.additionalSubtotal).toBe(99);
    expect(result.cost.monthlySubtotal).toBe(299);
    expect(result.cost.complete).toBe(false);
    expect(result.pricingAmount.monthlyCost).toBe(299);
    expect(result.pricingAmount.estimated).toBe(true);
    expect(vm.runInContext("monthlyCostValueLabel(cost.additionalCost, cost.additionalSubtotal, cost.additional.complete)", result)).toBe("99.00 (parcial)");
  });

  it("preserva subtotais conhecidos sem marcar estimativas como completas", () => {
    const result = calculator();
    const totals = vm.runInContext("monthlyCostTotalsInfo([{ complete: false, total: NaN, subtotal: 99 }, { complete: true, total: 300, subtotal: 300 }])", result);
    expect(Number.isNaN(totals.total)).toBe(true);
    expect(totals.knownTotal).toBe(399);
    expect(totals.knownCount).toBe(2);
    expect(totals.completeCount).toBe(1);

    const bucket = vm.runInContext("percentageGroupCostBucket([{ monthlyCost: 99, estimated: true }, { monthlyCost: 300, estimated: false }])", result);
    expect(Number.isNaN(bucket.total)).toBe(true);
    expect(bucket.knownTotal).toBe(399);
    expect(bucket.estimatedCount).toBe(1);
  });

  it("soma a estimativa conhecida do grupo sem apresentá-la como total definitivo", () => {
    const result = calculator({ hasEmployeeRoster: () => false });
    result.center = { name: "Logistica", monthlyCost: "", monthlyCosts: [{ name: "Frete", monthlyCost: "99" }], pricingGroupId: "rateado" };
    result.state.centers = [result.center];
    vm.runInContext("group = percentageGroupCalculation({ id: 'rateado' })", result);

    expect(result.group.knownMonthlyCost).toBe(99);
    expect(Number.isNaN(result.group.monthlyCost)).toBe(true);
    expect(result.group.percent).toBeCloseTo(0.033);
    expect(result.group.estimated).toBe(true);
  });
});

describe("somatorios gerais e calculadora interna", () => {
  it("mantém os custos de cada centro separados e soma os adicionais", () => {
    const result = calculator({ hasEmployeeRoster: () => false });
    result.state.centers = [
      { name: "ADM Geral", monthlyCost: "1200", monthlyCosts: [] },
      { name: "Montagem", monthlyCost: "300", monthlyCosts: [{ name: "Consumíveis", monthlyCost: "30" }] },
      { name: "Pintura", monthlyCost: "600", monthlyCosts: [{ name: "Consumíveis", monthlyCost: "60" }] },
    ];
    const totals = vm.runInContext("state.centers.map(centerMonthlyCostInfo)", result);
    expect(totals.map((item: { monthlyCost: number }) => item.monthlyCost)).toEqual([1200, 330, 660]);
  });

  it("preserva valores conhecidos mesmo quando a descrição ou outro valor está pendente", () => {
    const result = calculator({ hasEmployeeRoster: () => false });
    const items = vm.runInContext("monthlyCostItemsInfo([{ name: '', monthlyCost: '99' }, { name: 'Seguro', monthlyCost: '' }])", result);
    expect(items.complete).toBe(false);
    expect(Number.isNaN(items.monthlyCost)).toBe(true);
    expect(items.subtotal).toBe(99);
    expect(items.knownCount).toBe(1);
    expect(items.pendingCount).toBe(2);
  });

  it("inclui custo adicional parcial na estimativa do grupo sem marcar o custo como completo", () => {
    const result = calculator({ hasEmployeeRoster: () => false });
    result.center = { name: "Logistica", monthlyCost: "200", monthlyCosts: [
      { name: "Frete", monthlyCost: "99" },
      { name: "Seguro", monthlyCost: "" },
    ], pricingGroupId: "rateado" };
    result.state.centers = [result.center];
    vm.runInContext("group = percentageGroupCalculation({ id: 'rateado' })", result);

    expect(result.group.knownMonthlyCost).toBe(299);
    expect(Number.isNaN(result.group.monthlyCost)).toBe(true);
    expect(result.group.percent).toBeCloseTo(299 / 300000 * 100);
    expect(result.group.estimated).toBe(true);
  });

  it("soma a base direta uma vez e aplica as incidências sobre o preço final", () => {
    const result = calculator();
    const tiers = Array.from({ length: 7 }, () => ({ basic: 20, intermediate: 20, special: 20 }));
    result.tiers = tiers;
    vm.runInContext("example = calculatePricingExample({ materialCost: 99, processCosts: [1], packagingCost: 0, percentageIncidencePercent: 3.6, taxPercent: 0, commissionPercent: 0, marginGroup: 'basic', tiers: tiers })", result);

    expect(result.example.directBase).toBe(100);
    expect(result.example.finalPrice).toBeCloseTo(100 / (1 - 0.236));
    expect(result.example.percentageIncidenceAmount).toBeCloseTo(result.example.finalPrice * 0.036);
  });

  it("mostra totais parciais de setores sem chamar o valor de completo", () => {
    const result = calculator();
    const totals = vm.runInContext("monthlyCostTotalsInfo([{ complete: false, total: NaN, subtotal: 99 }, { complete: true, total: 300, subtotal: 300 }])", result);
    expect(totals.complete).toBe(false);
    expect(Number.isNaN(totals.total)).toBe(true);
    expect(totals.knownTotal).toBe(399);
    expect(totals.knownCount).toBe(2);
    expect(totals.completeCount).toBe(1);
  });
});
