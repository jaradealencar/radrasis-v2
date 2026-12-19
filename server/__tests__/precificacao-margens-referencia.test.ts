import { readFileSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, it } from "vitest";

const html = readFileSync(new URL("../assets/cpq-tempos-processos.html", import.meta.url), "utf8");

function referenceContext() {
  const context = vm.createContext({});
  for (const name of ["numberValue", "textValue", "defaultProfitReference", "profitReferencePercent", "cleanProfitReference", "setProfitReferenceValue", "defaultPricingPolicy", "cleanPricingPolicy"]) {
    const start = html.indexOf("      function " + name + "(");
    const end = html.indexOf("\n      function ", start + 1);
    if (start < 0 || end < 0) throw new Error("Função ausente: " + name);
    vm.runInContext(html.slice(start, end), context);
  }
  return context;
}

describe("bases para futura formação de preço no CPQ", () => {
  it("inicia com imposto de 10%, comissão de 3,6% e as sete faixas solicitadas", () => {
    const reference = vm.runInContext("cleanProfitReference(undefined)", referenceContext());
    expect(reference.taxPercent).toBe("10");
    expect(reference.commissionPercent).toBe("3.6");
    expect(reference.tiers.map((tier: Record<string, string>) => Object.values(tier))).toEqual([
      ["16", "18", "20"], ["15", "17", "19"], ["14", "16", "18"],
      ["13", "15", "17"], ["12", "14", "16"], ["11", "13", "15"], ["10", "12", "14"],
    ]);
  });

  it("preserva alterações e campos vazios após serializar e recarregar", () => {
    const context = referenceContext();
    vm.runInContext("reference = defaultProfitReference(); setProfitReferenceValue(reference, 'commissionPercent', 0, null, '4,2'); setProfitReferenceValue(reference, 'tier', 2, 'special', '22'); setProfitReferenceValue(reference, 'taxPercent', 0, null, '')", context);
    const reloaded = vm.runInContext("cleanProfitReference(JSON.parse(JSON.stringify(reference)))", context);
    expect(reloaded.commissionPercent).toBe("4.2");
    expect(reloaded.taxPercent).toBe("");
    expect(reloaded.tiers[2].special).toBe("22");
  });

  it("rejeita percentuais inválidos sem alterar a referência válida", () => {
    const context = referenceContext();
    vm.runInContext("reference = defaultProfitReference()", context);
    for (const value of ["-1", "101", "NaN", null, {}, Infinity]) {
      context.input = value;
      expect(vm.runInContext("setProfitReferenceValue(reference, 'taxPercent', 0, null, input)", context)).toBe(false);
    }
    expect(vm.runInContext("reference.taxPercent", context)).toBe("10");
    expect(vm.runInContext("setProfitReferenceValue(reference, 'tier', -1, 'basic', '20')", context)).toBe(false);
    expect(vm.runInContext("setProfitReferenceValue(reference, 'tier', 0, 'unknown', '20')", context)).toBe(false);
  });

  it("preserva a média mensal oficial de 2026 e sua cobertura", () => {
    const context = referenceContext();
    vm.runInContext("policy = defaultPricingPolicy(); policy.averageMonthlyRevenue2026 = '1850000.75'; policy.monthsAvailable = 11; policy.monthsExpected = 11; policy.period = 'jan a nov/2026'; cleanedPolicy = cleanPricingPolicy(JSON.parse(JSON.stringify(policy)))", context);
    expect(context.cleanedPolicy.averageMonthlyRevenue2026).toBe("1850000.75");
    expect(context.cleanedPolicy.source).toBe("official");
    expect(context.cleanedPolicy.monthsAvailable).toBe(11);
    expect(context.cleanedPolicy.period).toBe("jan a nov/2026");
  });

  it("mantém as bases do CPQ separadas dos custos operacionais atuais", () => {
    const context = referenceContext();
    vm.runInContext("state = { profitReference: defaultProfitReference(), pricingPolicy: defaultPricingPolicy(), centers: [{ monthlyCost: '1234' }], expedition: { monthlyPackagingCost: '456' } }; before = JSON.stringify(state); setProfitReferenceValue(state.profitReference, 'taxPercent', 0, null, '8'); setProfitReferenceValue(state.profitReference, 'tier', 0, 'basic', '21'); state.pricingPolicy.averageMonthlyRevenue2026 = '1000000'", context);
    const before = JSON.parse(context.before);
    expect(context.state.centers).toEqual(before.centers);
    expect(context.state.expedition).toEqual(before.expedition);
    expect(context.state.profitReference.taxPercent).toBe("8");
    expect(context.state.pricingPolicy.averageMonthlyRevenue2026).toBe("1000000");
  });

  it("exibe na quarta aba os campos editáveis e a regra automática do ADM para 2026", () => {
    expect(html).toContain('data-pricing-tab="methodology"');
    expect(html).toContain('data-pricing-panel="methodology"');
    expect(html).toContain("Preço final = base direta ÷ [1 − (ADM% + impostos% + comissão% + margem%)]");
    expect(html).toContain("base direta ÷ [1 − (ADM% + impostos% + comissão%)]");
    expect(html).toContain('data-profit-reference-field="taxPercent" aria-describedby="methodology-profit-reference-feedback"');
    expect(html).toContain('data-profit-reference-field="commissionPercent" aria-describedby="methodology-profit-reference-feedback"');
    expect(html).toContain("data-methodology-profit-reference-rows");
    expect(html).toContain("data-method-revenue-2026");
    expect(html).toContain("custo mensal do ADM ÷ faturamento médio mensal de 2026 × 100");
    expect(html).toContain("bloquear percentuais negativos ou cuja soma seja igual ou superior a 100%");
  });
});
