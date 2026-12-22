import { readFileSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, it } from "vitest";

const html = readFileSync(new URL("../assets/cpq-tempos-processos.html", import.meta.url), "utf8");
const portfolioStart = html.indexOf('<section id="pricing-panel-portfolio"');
const portfolioEnd = html.indexOf("<script>", portfolioStart);
if (portfolioStart < 0 || portfolioEnd < 0) throw new Error("Painel de portfólio ausente");
const portfolioPanel = html.slice(portfolioStart, portfolioEnd);

function referenceContext() {
  const context = vm.createContext({});
  for (const name of ["numberValue", "calculatePricingExample", "textValue", "groupPercentageIncidences", "defaultProfitReference", "profitReferencePercent", "profitReferenceTierLabels", "cleanProfitReference", "setProfitReferenceValue", "defaultPricingPolicy", "cleanPricingPolicy", "defaultCommercialPricing", "cleanCommercialPricingNumber", "cleanCommercialPricing", "commercialRateFactor", "finishServiceMarginPercent", "calculateFinishAddOnPrice", "administrativePricingMonthlyAmount", "administrativePricingCalculation", "administrativePricingEstimateNote", "parseProcessAllocationTarget", "removeCenterFromState"]) {
    const start = html.indexOf("      function " + name + "(");
    const end = html.indexOf("\n      function ", start + 1);
    if (start < 0 || end < 0) throw new Error("Função ausente: " + name);
    vm.runInContext(html.slice(start, end), context);
  }
  return context;
}

describe("bases para futura formação de preço no CPQ", () => {
  it("remove um centro de qualquer posição e limpa equipe e processos vinculados", () => {
    const context = referenceContext();
    vm.runInContext(`
      model = {
        centers: [{ name: "Montagem de Letreiros" }, { name: "Corte Router" }],
        employees: [{
          centerAllocations: [
            { centerName: "Montagem de Letreiros", share: "60" },
            { centerName: "Corte Router", share: "40" }
          ],
          assignments: [
            { target: JSON.stringify(["Montagem de Letreiros", "Fixação"]), share: "100" },
            { target: JSON.stringify(["Corte Router", "Corte"]), share: "100" }
          ]
        }]
      };
      removed = removeCenterFromState(model, 0);
      blocked = removeCenterFromState({ centers: [{ name: "Único" }], employees: [] }, 0);
    `, context);
    expect(context.removed).toBe(true);
    expect(context.model.centers.map((center: Record<string, string>) => center.name)).toEqual(["Corte Router"]);
    expect(context.model.employees[0].centerAllocations).toEqual([{ centerName: "Corte Router", share: "40" }]);
    expect(context.model.employees[0].assignments).toEqual([{ target: JSON.stringify(["Corte Router", "Corte"]), share: "100" }]);
    expect(context.blocked).toBe(false);
  });

  it("inicia com imposto de 10%, comissão de 3,6% e as sete faixas de margem", () => {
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
    expect(migrated.version).toBe(3);
    expect(migrated.taxPercent).toBe("9");
    expect(migrated.tiers[0]).toEqual({ basic: "30", intermediate: "25", special: "36", premium: "38" });
    expect(migrated.tiers[1].basic).toBe("");
    context.reference = migrated;
    const reloaded = vm.runInContext("setProfitReferenceValue(reference, 'tier', 0, 'basic', '16'); cleanProfitReference(JSON.parse(JSON.stringify(reference)))", context);
    expect(reloaded.tiers[0].basic).toBe("16");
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

  it("soma centros do mesmo grupo e mantém bases diferentes separadas", () => {
    const context = referenceContext();
    vm.runInContext(`components = [
      { centerId: "adm", centerName: "ADM Geral", groupId: "venda", groupLabel: "Venda", baseKey: "preco-venda", baseLabel: "Preço de venda", referenceBaseValue: 100000, monthlyCost: 3000, percent: 3 },
      { centerId: "marketing", centerName: "Marketing", groupId: "venda", groupLabel: "Venda", baseKey: "preco-venda", baseLabel: "Preço de venda", referenceBaseValue: 100000, monthlyCost: 2500, percent: 2.5 },
      { centerId: "outro", centerName: "Outro centro", groupId: "material", groupLabel: "Material", baseKey: "custo-material", baseLabel: "Custo de material", referenceBaseValue: 25000, monthlyCost: 500, percent: 2 }
    ]; groups = groupPercentageIncidences(components)`, context);
    expect(context.groups).toHaveLength(2);
    expect(context.groups[0].id).toBe("venda");
    expect(context.groups[0].percent).toBe(5.5);
    expect(context.groups[0].components.map((component: Record<string, unknown>) => component.centerName)).toEqual(["ADM Geral", "Marketing"]);
    expect(context.groups[1].id).toBe("material");
    expect(context.groups[1].percent).toBe(2);
  });

  it("deixa o grupo pendente quando falta uma alíquota ou a base não combina", () => {
    const context = referenceContext();
    vm.runInContext(`groups = groupPercentageIncidences([
      { centerId: "adm", centerName: "ADM Geral", groupId: "venda", groupLabel: "Venda", baseKey: "preco-venda", baseLabel: "Preço de venda", referenceBaseValue: 100000, percent: 3 },
      { centerId: "marketing", centerName: "Marketing", groupId: "venda", groupLabel: "Venda", baseKey: "preco-venda", baseLabel: "Preço de venda", referenceBaseValue: 100000, percent: Number.NaN }
    ])`, context);
    expect(context.groups[0].complete).toBe(false);
    expect(Number.isNaN(context.groups[0].percent)).toBe(true);

    vm.runInContext(`groups = groupPercentageIncidences([
      { centerId: "adm", centerName: "ADM Geral", groupId: "venda", groupLabel: "Venda", baseKey: "preco-venda", baseLabel: "Preço de venda", referenceBaseValue: 100000, percent: 3 },
      { centerId: "marketing", centerName: "Marketing", groupId: "venda", groupLabel: "Venda", baseKey: "custo-material", baseLabel: "Custo de material", referenceBaseValue: 25000, percent: 2 }
    ])`, context);
    expect(context.groups[0].complete).toBe(false);
    expect(Number.isNaN(context.groups[0].percent)).toBe(true);
  });

  it("não transforma custos ausentes ou incompletos em zero", () => {
    const context = referenceContext();
    context.cost = { complete: false, laborEffectiveComplete: false, monthlyCost: Number.NaN, monthlySubtotal: Number.NaN, additional: { complete: false } };
    expect(vm.runInContext("Number.isNaN(administrativePricingMonthlyAmount(cost).monthlyCost)", context)).toBe(true);
  });

  it("simula matéria-prima, vários processos, embalagem e porcentagens na tabela escolhida", () => {
    const context = referenceContext();
    vm.runInContext("tiers = defaultProfitReference().tiers; result = calculatePricingExample({ materialCost: 100, processCosts: [50], packagingCost: 10, percentageIncidencePercent: 5, taxPercent: 10, commissionPercent: 3.6, marginGroup: 'intermediate', tiers: tiers })", context);
    expect(context.result.error).toBeUndefined();
    expect(context.result.directBase).toBe(160);
    expect(context.result.tierIndex).toBe(0);
    expect(context.result.marginPercent).toBe(33);
    expect(context.result.factor).toBeCloseTo(0.484, 10);
    expect(context.result.finalPrice).toBeCloseTo(160 / 0.484, 10);
    expect(context.result.percentageIncidenceAmount + context.result.taxAmount + context.result.commissionAmount + context.result.profitAmount + context.result.directBase).toBeCloseTo(context.result.finalPrice, 10);
  });

  it("seleciona a faixa pelo ticket após o rateio dos centros e bloqueia fatores inválidos", () => {
    const context = referenceContext();
    vm.runInContext("tiers = defaultProfitReference().tiers; atLimit = calculatePricingExample({ materialCost: 1425, processCosts: [], packagingCost: 0, percentageIncidencePercent: 5, taxPercent: 10, commissionPercent: 3.6, marginGroup: 'basic', tiers: tiers }); overLimit = calculatePricingExample({ materialCost: 1425.01, processCosts: [], packagingCost: 0, percentageIncidencePercent: 5, taxPercent: 10, commissionPercent: 3.6, marginGroup: 'basic', tiers: tiers }); invalid = calculatePricingExample({ materialCost: 100, processCosts: [], packagingCost: 0, percentageIncidencePercent: 80, taxPercent: 10, commissionPercent: 10, marginGroup: 'basic', tiers: tiers })", context);
    expect(context.atLimit.tierIndex).toBe(0);
    expect(context.overLimit.tierIndex).toBe(1);
    expect(context.overLimit.finalPrice).toBeGreaterThanOrEqual(context.atLimit.finalPrice);
    expect(context.overLimit.continuityApplied).toBe(true);
    expect(context.overLimit.effectiveMarginPercent).toBeGreaterThan(context.overLimit.marginPercent);
    expect(context.invalid.error).toBe("percentages-exceed-price");
  });

  it("impede quedas nos limites para as tres classes de produto", () => {
    const context = referenceContext();
    const results = vm.runInContext(`
      var tiers = defaultProfitReference().tiers;
      ["basic", "intermediate", "special"].map(group =>
        [1500, 3000, 6000, 10000, 20000, 35000].map(limit => {
          const input = { materialCost: limit, processCosts: [], packagingCost: 0, percentageIncidencePercent: 0, taxPercent: 0, commissionPercent: 0, marginGroup: group, tiers };
          const before = calculatePricingExample(input);
          const after = calculatePricingExample({ ...input, materialCost: limit + 0.01 });
          return before.finalPrice <= after.finalPrice && after.continuityApplied;
        })
      )
    `, context);
    expect(results.flat().every(Boolean)).toBe(true);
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

  it("exibe na quarta aba os campos editáveis e a regra dos grupos percentuais", () => {
    expect(html).toContain('data-pricing-tab="methodology"');
    expect(html).toContain('data-pricing-panel="methodology"');
    expect(html).toContain("Preço final = base direta ÷ [1 − (alíquotas dos grupos de centros + margem da faixa + impostos% + comissão%)]");
    expect(html).toContain("Ticket para a faixa = base direta ÷ [1 − (soma das alíquotas dos grupos de centros ÷ 100)]");
    expect(html).toContain('data-profit-reference-field="taxPercent" aria-describedby="methodology-profit-reference-feedback"');
    expect(html).toContain('data-profit-reference-field="commissionPercent" aria-describedby="methodology-profit-reference-feedback"');
    expect(html).toContain("data-methodology-profit-reference-rows");
    expect(html).toContain("data-method-revenue-2026");
    expect(html).toContain("custo mensal de cada centro ÷ faturamento médio mensal de 2026 × 100");
    expect(html).toContain("bloquear percentuais negativos ou cuja soma seja igual ou superior a 100%");
    expect(html).toContain('class="pricing-infographic-flow"');
    expect(html).toContain('data-pricing-example-field="material"');
    expect(html).toContain('data-pricing-example-processes');
    expect(html).toContain('data-action="pricing-example-select-family"');
    expect(html).toContain('data-pricing-example-final');
    expect(html).toContain('#cpq-tempos-processos .pricing-example-results > .pricing-example-breakdown { display: grid; }');
    expect(html).toContain("os valores digitados aqui ficam temporários nesta tela, não são salvos");
  });

  it("exibe o portfólio em três colunas com o nome do item e sua margem", () => {
    expect(html).toContain('data-pricing-tab="portfolio"');
    expect(html).toContain('data-pricing-panel="portfolio"');
    expect(portfolioPanel).toContain('class="portfolio-assignment-grid"');
    expect(portfolioPanel).toContain("Portfólio e margens de trabalho");
    expect(portfolioPanel).toContain("Letreiro em ACM</span><span class=\"portfolio-assignment-margin profit-intermediate\">Margem intermediária");
    expect(portfolioPanel).toContain("Letreiro em PVC</span><span class=\"portfolio-assignment-margin profit-basic\">Margem básica");
    expect(portfolioPanel).toContain("Letreiro em 3D</span><span class=\"portfolio-assignment-margin profit-basic\">Margem básica");
    expect(portfolioPanel).toContain("Letreiros em galvanizado cru</span><span class=\"portfolio-assignment-margin profit-basic\">Margem básica");
    expect(portfolioPanel).toContain("Letreiro em latão</span><span class=\"portfolio-assignment-margin profit-intermediate\">Margem intermediária");
    expect(portfolioPanel).toContain("Letreiro em inox</span><span class=\"portfolio-assignment-margin profit-intermediate\">Margem intermediária");
    expect(portfolioPanel).toContain("Letreiro em PVC cru e colorido de fábrica</span><span class=\"portfolio-assignment-margin profit-basic\">Margem básica");
    expect(portfolioPanel).toContain("Instalação de LED");
    expect(portfolioPanel).toContain("Acabamentos e projetos complexos");
    expect(portfolioPanel).toContain("Módulos e fitas de LED</span><span class=\"portfolio-assignment-margin profit-direct-sale\">31%");
    expect(portfolioPanel).not.toContain("Histórico MubiSys");
    expect(portfolioPanel).not.toContain("Ticket após rateio dos centros");
    expect(portfolioPanel).not.toContain("Margem do pacote no ERP");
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
    const reloaded = vm.runInContext("saved.finishServices[0].laborCostPerUnit = '12.5'; saved.finishServices[0].ticketBandIndex = '3'; saved.finishServices[0].extraPackagingCostPerUnit = '9'; saved.directSaleItems = [{ landedCostPerUnit: '100' }]; cleanCommercialPricing(JSON.parse(JSON.stringify(saved)))", context);
    expect(reloaded.finishServices[0].laborCostPerUnit).toBe("12.5");
    expect(reloaded.finishServices[0].ticketBandIndex).toBe("3");
    expect(reloaded.finishServices[0].extraPackagingCostPerUnit).toBeUndefined();
    expect(reloaded.directSaleItems).toBeUndefined();
  });

  it("usa a margem de acabamento independente e cobra tempos por objeto além da unidade do serviço", () => {
    const context = referenceContext();
    vm.runInContext("service = { marginPercent: '40' }; margin = finishServiceMarginPercent(service); result = calculateFinishAddOnPrice({ materialCostPerUnit: '20', laborCostPerUnit: '30', reworkReservePerUnit: '5', setupCostPerOrder: '12', hourlyLaborCost: '60', objectsCount: '2', smallObjectsCount: '1', minutesPerObject: '2', smallObjectExtraMinutes: '1', quantity: '2' }, 5, 10, 3.6, margin)", context);
    expect(context.margin).toBe(40);
    expect(context.result.unitCost).toBe(55);
    expect(context.result.laborSupplementMinutes).toBe(5);
    expect(context.result.laborSupplementCost).toBe(5);
    expect(context.result.unitPrice).toBeCloseTo(55 / 0.414, 10);
    expect(context.result.setupFee).toBeCloseTo(12 / 0.414, 10);
    expect(context.result.totalPrice).toBeCloseTo((12 + 5 + 55 * 2) / 0.414, 10);
    expect(vm.runInContext("finishServiceMarginPercent({ marginPercent: '36' })", context)).toBe(36);
  });

  it("deixa adicional pendente quando dados de custo ou faixa estão vazios e valida contagens e taxas", () => {
    const context = referenceContext();
    vm.runInContext("missing = calculateFinishAddOnPrice({ materialCostPerUnit: '20', laborCostPerUnit: '', reworkReservePerUnit: '0', setupCostPerOrder: '0', hourlyLaborCost: '60', objectsCount: '2', smallObjectsCount: '0', minutesPerObject: '2', smallObjectExtraMinutes: '1', quantity: '2' }, 5, 10, 3.6, 30); invalid = calculateFinishAddOnPrice({ materialCostPerUnit: '20', laborCostPerUnit: '10', reworkReservePerUnit: '0', setupCostPerOrder: '0', hourlyLaborCost: '60', objectsCount: '1', smallObjectsCount: '2', minutesPerObject: '2', smallObjectExtraMinutes: '1' }, 5, 10, 3.6, 30); rates = calculateFinishAddOnPrice({ materialCostPerUnit: '20', laborCostPerUnit: '10', reworkReservePerUnit: '0', setupCostPerOrder: '0', hourlyLaborCost: '60', objectsCount: '1', smallObjectsCount: '0', minutesPerObject: '2', smallObjectExtraMinutes: '1' }, 40, 30, 30, 30); missingBand = finishServiceMarginPercent(defaultProfitReference(), '')", context);
    expect(context.missing.error).toBe("missing-cost");
    expect(context.invalid.error).toBe("invalid-object-count");
    expect(context.rates.error).toBe("rates-exceed-price");
    expect(Number.isNaN(context.missingBand)).toBe(true);
  });

  it("associa todos os acabamentos e itens de venda direta às margens solicitadas", () => {
    expect(portfolioPanel).toContain("Instalação de LED</span><span class=\"portfolio-assignment-margin profit-premium\">Acabamentos e projetos complexos");
    expect(portfolioPanel).toContain("Colagem de acrílico</span><span class=\"portfolio-assignment-margin profit-premium\">Acabamentos e projetos complexos");
    expect(portfolioPanel).toContain("Pintura</span><span class=\"portfolio-assignment-margin profit-premium\">Acabamentos e projetos complexos");
    expect(portfolioPanel).toContain("Outros acabamentos relacionados</span><span class=\"portfolio-assignment-margin profit-premium\">Acabamentos e projetos complexos");
    expect(portfolioPanel).toContain("Fontes chaveadas e blindadas</span><span class=\"portfolio-assignment-margin profit-direct-sale\">31%");
    expect(portfolioPanel).toContain("Chapas</span><span class=\"portfolio-assignment-margin profit-direct-sale\">31%");
    expect(portfolioPanel).toContain("Outros itens de venda direta</span><span class=\"portfolio-assignment-margin profit-direct-sale\">31%");
    expect(portfolioPanel).not.toContain("data-finishing-pricing-services");
    expect(html).not.toContain("PVC pintado</th>");
    expect(html).toContain("Componentes vendidos direto: 31%.");
    expect(html).not.toContain("Básica + pintura");
    expect(html).not.toContain("Muito especial");
    expect(html).not.toContain("Itens de venda direta: fontes e LED");
    expect(html).not.toContain("directSaleItems");
    expect(html).toContain("embalagem é calculada na base por área do letreiro.");
  });
});
