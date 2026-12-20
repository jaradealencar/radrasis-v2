import { readFileSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, it } from "vitest";

const html = readFileSync(new URL("../assets/cpq-tempos-processos.html", import.meta.url), "utf8");

function referenceContext() {
  const context = vm.createContext({});
  for (const name of ["numberValue", "calculatePricingExample", "textValue", "defaultProfitReference", "profitReferencePercent", "profitReferenceTierLabels", "cleanProfitReference", "setProfitReferenceValue", "defaultPricingPolicy", "cleanPricingPolicy", "defaultCommercialPricing", "cleanCommercialPricingNumber", "cleanCommercialPricing", "commercialRateFactor", "finishServiceMarginPercent", "calculateFinishAddOnPrice", "calculateDirectSalePrice", "administrativePricingMonthlyAmount", "administrativePricingCalculation", "administrativePricingEstimateNote"]) {
    const start = html.indexOf("      function " + name + "(");
    const end = html.indexOf("\n      function ", start + 1);
    if (start < 0 || end < 0) throw new Error("Função ausente: " + name);
    vm.runInContext(html.slice(start, end), context);
  }
  return context;
}

describe("bases para futura formação de preço no CPQ", () => {
  it("inicia com imposto de 10%, comissão de 3,6% e as sete faixas de quatro classes", () => {
    const reference = vm.runInContext("cleanProfitReference(undefined)", referenceContext());
    expect(reference.taxPercent).toBe("10");
    expect(reference.commissionPercent).toBe("3.6");
    expect(reference.tiers.map((tier: Record<string, string>) => Object.values(tier))).toEqual([
      ["30", "33", "36", "38"], ["29", "32", "35", "37"], ["28", "31", "34", "36"],
      ["27", "30", "33", "35"], ["26", "29", "32", "34"], ["25", "28", "31", "33"], ["24", "27", "30", "32"],
    ]);
  });

  it("atualiza margens padrão antigas e preserva edições existentes, inclusive depois de recarregar", () => {
    const context = referenceContext();
    const migrated = vm.runInContext("cleanProfitReference({ taxPercent: '9', tiers: [{ basic: '16', intermediate: '25', special: '20' }, { basic: '', intermediate: '17', special: '19' }] })", context);
    expect(migrated.version).toBe(2);
    expect(migrated.taxPercent).toBe("9");
    expect(migrated.tiers[0]).toEqual({ basic: "30", intermediate: "25", special: "36", premium: "38" });
    expect(migrated.tiers[1].basic).toBe("");
    context.reference = migrated;
    const reloaded = vm.runInContext("setProfitReferenceValue(reference, 'tier', 0, 'basic', '16'); setProfitReferenceValue(reference, 'tier', 0, 'premium', '40'); cleanProfitReference(JSON.parse(JSON.stringify(reference)))", context);
    expect(reloaded.tiers[0].basic).toBe("16");
    expect(reloaded.tiers[0].premium).toBe("40");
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

  it("calcula a participação do ADM com o custo completo quando salários e encargos estão informados", () => {
    const context = referenceContext();
    context.cost = { complete: true, laborEffectiveComplete: true, monthlyCost: 12000, monthlySubtotal: 11000 };
    expect(vm.runInContext("administrativePricingMonthlyAmount(cost)", context)).toEqual({ monthlyCost: 12000, estimated: false });
  });

  it("usa o subtotal mensal já informado enquanto os encargos do ADM estão pendentes", () => {
    const context = referenceContext();
    context.cost = {
      complete: true,
      laborEffectiveComplete: false,
      monthlyCost: Number.NaN,
      monthlySubtotal: 10000,
      additional: { complete: true },
      roster: { assigned: [{}, {}], salaryKnownCount: 2 },
    };
    expect(vm.runInContext("administrativePricingCalculation(cost, 398585.86)", context)).toEqual({ monthlyCost: 10000, estimated: true, percent: 10000 / 398585.86 * 100 });
    expect(vm.runInContext("administrativePricingEstimateNote(cost)", context)).toContain("Encargos, benefícios");
  });

  it("não transforma custos ausentes ou incompletos em zero", () => {
    const context = referenceContext();
    context.cost = { complete: false, laborEffectiveComplete: false, monthlyCost: Number.NaN, monthlySubtotal: Number.NaN, additional: { complete: false } };
    expect(vm.runInContext("Number.isNaN(administrativePricingMonthlyAmount(cost).monthlyCost)", context)).toBe(true);
  });

  it("simula matéria-prima, vários processos, embalagem e porcentagens na tabela escolhida", () => {
    const context = referenceContext();
    vm.runInContext("tiers = defaultProfitReference().tiers; result = calculatePricingExample({ materialCost: 100, processCosts: [50], packagingCost: 10, adminPercent: 5, taxPercent: 10, commissionPercent: 3.6, marginGroup: 'intermediate', tiers: tiers })", context);
    expect(context.result.error).toBeUndefined();
    expect(context.result.directBase).toBe(160);
    expect(context.result.tierIndex).toBe(0);
    expect(context.result.marginPercent).toBe(33);
    expect(context.result.factor).toBeCloseTo(0.484, 10);
    expect(context.result.finalPrice).toBeCloseTo(160 / 0.484, 10);
    expect(context.result.adminAmount + context.result.taxAmount + context.result.commissionAmount + context.result.profitAmount + context.result.directBase).toBeCloseTo(context.result.finalPrice, 10);
  });

  it("seleciona a faixa pelo ticket antes do lucro e bloqueia fatores inválidos", () => {
    const context = referenceContext();
    vm.runInContext("tiers = defaultProfitReference().tiers; atLimit = calculatePricingExample({ materialCost: 1296, processCosts: [], packagingCost: 0, adminPercent: 0, taxPercent: 10, commissionPercent: 3.6, marginGroup: 'basic', tiers: tiers }); overLimit = calculatePricingExample({ materialCost: 1296.01, processCosts: [], packagingCost: 0, adminPercent: 0, taxPercent: 10, commissionPercent: 3.6, marginGroup: 'basic', tiers: tiers }); invalid = calculatePricingExample({ materialCost: 100, processCosts: [], packagingCost: 0, adminPercent: 80, taxPercent: 10, commissionPercent: 10, marginGroup: 'basic', tiers: tiers })", context);
    expect(context.atLimit.tierIndex).toBe(0);
    expect(context.overLimit.tierIndex).toBe(1);
    expect(context.overLimit.finalPrice).toBeGreaterThanOrEqual(context.atLimit.finalPrice);
    expect(context.overLimit.continuityApplied).toBe(true);
    expect(context.overLimit.effectiveMarginPercent).toBeGreaterThan(context.overLimit.marginPercent);
    expect(context.invalid.error).toBe("percentages-exceed-price");
  });

  it("aplica a margem de acabamentos e projetos complexos e impede quedas nos limites", () => {
    const context = referenceContext();
    const results = vm.runInContext(`
      var tiers = defaultProfitReference().tiers;
      ["basic", "intermediate", "special", "premium"].map(group =>
        [1500, 3000, 6000, 10000, 20000, 35000].map(limit => {
          const input = { materialCost: limit, processCosts: [], packagingCost: 0, adminPercent: 0, taxPercent: 0, commissionPercent: 0, marginGroup: group, tiers };
          const before = calculatePricingExample(input);
          const after = calculatePricingExample({ ...input, materialCost: limit + 0.01 });
          return before.finalPrice <= after.finalPrice && after.continuityApplied;
        })
      )
    `, context);
    expect(results.flat().every(Boolean)).toBe(true);
    const premium = vm.runInContext("calculatePricingExample({ materialCost: 100, processCosts: [], packagingCost: 0, adminPercent: 0, taxPercent: 10, commissionPercent: 3.6, marginGroup: 'premium', tiers: defaultProfitReference().tiers })", context);
    expect(premium.marginPercent).toBe(38);
    expect(premium.finalPrice).toBeCloseTo(100 / 0.484, 8);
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
    expect(html).toContain("base direta semiacabada ÷ [1 − (ADM% + impostos% + comissão%)]");
    expect(html).toContain('data-profit-reference-field="taxPercent" aria-describedby="methodology-profit-reference-feedback"');
    expect(html).toContain('data-profit-reference-field="commissionPercent" aria-describedby="methodology-profit-reference-feedback"');
    expect(html).toContain("data-methodology-profit-reference-rows");
    expect(html).toContain("data-method-revenue-2026");
    expect(html).toContain("custo mensal do ADM ÷ faturamento médio mensal de 2026 × 100");
    expect(html).toContain("bloquear percentuais negativos ou cuja soma seja igual ou superior a 100%");
    expect(html).toContain('class="pricing-infographic-flow"');
    expect(html).toContain('data-pricing-example-field="material"');
    expect(html).toContain('data-pricing-example-processes');
    expect(html).toContain('data-action="pricing-example-select-family"');
    expect(html).toContain('data-pricing-example-final');
    expect(html).toContain("os valores digitados aqui ficam temporários nesta tela, não são salvos");
  });

  it("exibe a quinta aba e compartilha a tabela com as demais", () => {
    expect(html).toContain('data-pricing-tab="portfolio"');
    expect(html).toContain('data-pricing-panel="portfolio"');
    expect(html).toContain("data-portfolio-profit-reference-rows");
    expect(html).toContain('data-action="apply-portfolio-margins"');
    expect(html).toContain("Acabamentos e projetos complexos<small>Pintura, LED, acrílico, latão e exceções técnicas</small>");
    expect(html).toContain("Galvanizado com pintura, acrílico e LED");
    expect(html).toContain("R$ 188 mil");
  });

  it("separa os três serviços de acabamento e persiste os custos ainda pendentes", () => {
    const context = referenceContext();
    const defaults = vm.runInContext("defaultCommercialPricing()", context);
    expect(defaults.finishServices.map((service: Record<string, string>) => [service.id, service.unit])).toEqual([
      ["acrylic", "m de perímetro"], ["led-installation", "módulo"], ["painting", "m² líquido"],
    ]);
    expect(defaults.finishServices.every((service: Record<string, string>) => service.materialCostPerUnit === "" && service.reworkReservePerUnit === "")).toBe(true);
    expect(defaults.finishServices[1].minutesPerObject).toBe("2");
    expect(defaults.finishServices[1].smallObjectExtraMinutes).toBe("1");
    expect(defaults.finishServices[0].minutesPerObject).toBe("");
    context.saved = defaults;
    const reloaded = vm.runInContext("saved.finishServices[0].laborCostPerUnit = '12.5'; saved.finishServices[0].ticketBandIndex = '3'; saved.finishServices[0].extraPackagingCostPerUnit = '9'; saved.directSaleItems[0].landedCostPerUnit = '100'; cleanCommercialPricing(JSON.parse(JSON.stringify(saved)))", context);
    expect(reloaded.finishServices[0].laborCostPerUnit).toBe("12.5");
    expect(reloaded.finishServices[0].ticketBandIndex).toBe("3");
    expect(reloaded.finishServices[0].extraPackagingCostPerUnit).toBeUndefined();
    expect(reloaded.directSaleItems[0].landedCostPerUnit).toBe("100");
  });

  it("usa a quarta coluna da faixa escolhida e cobra tempos por objeto além da unidade do serviço", () => {
    const context = referenceContext();
    vm.runInContext("reference = defaultProfitReference(); margin = finishServiceMarginPercent(reference, '3'); result = calculateFinishAddOnPrice({ materialCostPerUnit: '20', laborCostPerUnit: '30', reworkReservePerUnit: '5', setupCostPerOrder: '12', hourlyLaborCost: '60', objectsCount: '2', smallObjectsCount: '1', minutesPerObject: '2', smallObjectExtraMinutes: '1', quantity: '2' }, 5, 10, 3.6, margin)", context);
    expect(context.margin).toBe(35);
    expect(context.result.unitCost).toBe(55);
    expect(context.result.laborSupplementMinutes).toBe(5);
    expect(context.result.laborSupplementCost).toBe(5);
    expect(context.result.unitPrice).toBeCloseTo(55 / 0.464, 10);
    expect(context.result.setupFee).toBeCloseTo(12 / 0.464, 10);
    expect(context.result.totalPrice).toBeCloseTo((12 + 5 + 55 * 2) / 0.464, 10);
    expect(vm.runInContext("finishServiceMarginPercent(reference, '6')", context)).toBe(32);
  });

  it("deixa adicional pendente quando dados de custo ou faixa estão vazios e valida contagens e taxas", () => {
    const context = referenceContext();
    vm.runInContext("missing = calculateFinishAddOnPrice({ materialCostPerUnit: '20', laborCostPerUnit: '', reworkReservePerUnit: '0', setupCostPerOrder: '0', hourlyLaborCost: '60', objectsCount: '2', smallObjectsCount: '0', minutesPerObject: '2', smallObjectExtraMinutes: '1', quantity: '2' }, 5, 10, 3.6, 30); invalid = calculateFinishAddOnPrice({ materialCostPerUnit: '20', laborCostPerUnit: '10', reworkReservePerUnit: '0', setupCostPerOrder: '0', hourlyLaborCost: '60', objectsCount: '1', smallObjectsCount: '2', minutesPerObject: '2', smallObjectExtraMinutes: '1' }, 5, 10, 3.6, 30); rates = calculateFinishAddOnPrice({ materialCostPerUnit: '20', laborCostPerUnit: '10', reworkReservePerUnit: '0', setupCostPerOrder: '0', hourlyLaborCost: '60', objectsCount: '1', smallObjectsCount: '0', minutesPerObject: '2', smallObjectExtraMinutes: '1' }, 40, 30, 30, 30); missingBand = finishServiceMarginPercent(defaultProfitReference(), '')", context);
    expect(context.missing.error).toBe("missing-cost");
    expect(context.invalid.error).toBe("invalid-object-count");
    expect(context.rates.error).toBe("rates-exceed-price");
    expect(Number.isNaN(context.missingBand)).toBe(true);
  });

  it("calcula preço mínimo de revenda e exibe que dobrar o custo dá 50% antes das taxas", () => {
    const context = referenceContext();
    vm.runInContext("result = calculateDirectSalePrice({ landedCostPerUnit: '100', handlingWarrantyPerUnit: '8', taxPercent: '10', paymentFeePercent: '3', commissionPercent: '2', targetContributionPercent: '25', currentPricePerUnit: '160' }, 5)", context);
    expect(context.result.directCost).toBe(108);
    expect(context.result.minimumPrice).toBeCloseTo(108 / 0.55, 10);
    expect(context.result.targetMultiplier).toBeCloseTo(1 / 0.55, 10);
    expect(context.result.currentMultiplier).toBeCloseTo(160 / 108, 10);
    expect(context.result.currentGrossMarginPercent).toBe(32.5);
    expect(context.result.scenarios[2].price).toBe(216);
    expect(context.result.scenarios[2].grossMarginPercent).toBe(50);
    const missingRates = vm.runInContext("calculateDirectSalePrice({ landedCostPerUnit: '100', handlingWarrantyPerUnit: '0', taxPercent: '', paymentFeePercent: '3', commissionPercent: '2', targetContributionPercent: '25' }, 5)", context);
    expect(missingRates.error).toBe("missing-rate");
  });

  it("documenta a classe da base, a quarta margem de acabamentos e os tempos por objeto", () => {
    expect(html).toContain("Três classes para a base; acabamentos e projetos complexos à parte");
    expect(html).toContain("Tabela especial de acabamentos");
    expect(html).toContain("Acabamentos e projetos complexos");
    expect(html).toContain("Colagem de acrílico");
    expect(html).toContain("Fixação de LED");
    expect(html).toContain("smallObjectsCount");
    expect(html).toContain("ticketBandIndex");
    expect(html).toContain("PVC pintado</th><td><span class=\"portfolio-class profit-basic\">Básica</span>");
    expect(html).not.toContain("Básica + pintura");
    expect(html).not.toContain("Muito especial");
    expect(html).toContain("Itens de venda direta: fontes e LED");
    expect(html).toContain("data-action=\"direct-sale-add-item\"");
    expect(html).toContain("embalagem é calculada na base por área do letreiro.");
  });
});
