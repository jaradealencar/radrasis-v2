import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

type Regras = {
  parseDecimal(value: unknown): number;
  dismissalReserveInfo(employee: Record<string, unknown>, policy?: Record<string, unknown>): {
    complete: boolean;
    value: number;
    estimated: number;
    estimateComplete: boolean;
  };
  employeeMonthlyCostInfo(employee: Record<string, unknown>, policy?: Record<string, unknown>): {
    complete: boolean;
    monthlyCost: number;
    operatingMonthlyCost: number;
    directProvisions: number;
    riskReserve: number;
    reserveEstimateComplete?: boolean;
    riskExposure: number;
    riskFlags: string[];
    reason?: string;
  };
  employeeLiabilityInfo(employee: Record<string, unknown>): {
    complete: boolean;
    total: number;
    thirteenth: number;
    vacation: number;
    other: number;
  };
  aggregateByCenter(
    employees: Record<string, unknown>[],
    centerName: string,
    costInfoFor: (employee: Record<string, unknown>) => ReturnType<Regras["employeeMonthlyCostInfo"]>,
    shareFor: (employee: Record<string, unknown>, centerName: string) => number
  ): { hasAssignments: boolean; complete: boolean; monthlyCost: number; directProvisions: number };
};

const source = readFileSync(
  resolve(process.cwd(), "client/public/precificacao-equipe-regras.js"),
  "utf8"
);
const browserWindow: Record<string, unknown> = {};
runInNewContext(source, { window: browserWindow });
const regras = browserWindow.PrecificacaoEquipeRegras as Regras;

function employee(overrides: Record<string, unknown> = {}) {
  return {
    id: "employee-test",
    status: "Ativo",
    contractType: "CLT",
    monthlyRemuneration: "1200.00",
    monthlyOffBookPay: "0",
    offBookPayNature: "not_applicable",
    monthlyCostAllowance: "0",
    monthlyCostAllowanceNature: "non_remuneratory",
    monthlyBenefits: "0",
    monthlyEmployerCharges: "100.00",
    fgtsRate: "8",
    monthlyCompanyCosts: "0",
    severanceFineProvisionRate: "40",
    monthlyRiskReserve: "0",
    thirteenthAccruedMonths: "0",
    vacationAccruedMonths: "0",
    otherLiability: "0",
    centerAllocations: [{ centerName: "Solda", share: "100" }],
    ...overrides,
  };
}

describe("regras de custo da equipe da Precificação", () => {
  it("aceita no máximo duas casas decimais e distingue zero de campo vazio", () => {
    expect(regras.parseDecimal("160,00")).toBe(160);
    expect(regras.parseDecimal("3,0000")).toBeNaN();
    expect(regras.parseDecimal("2,000")).toBeNaN();
    expect(regras.parseDecimal(0)).toBe(0);
    expect(regras.parseDecimal("")).toBeNaN();
  });

  it("calcula CLT com provisão de 13º, férias + 1/3 e FGTS sobre a base mensal", () => {
    const cost = regras.employeeMonthlyCostInfo(employee());
    expect(cost.complete).toBe(true);
    expect(cost.operatingMonthlyCost).toBeCloseTo(1300, 6);
    expect(cost.directProvisions).toBeCloseTo(329.3333333, 6);
    expect(cost.monthlyCost).toBeCloseTo(1629.3333333, 6);
  });

  it("calcula provisões CLT sobre o salário registrado, sem complemento fora da folha", () => {
    const cost = regras.employeeMonthlyCostInfo(employee({
      monthlyRemuneration: "1000",
      monthlyOffBookPay: "200",
      offBookPayNature: "non_remuneratory",
      monthlyEmployerCharges: "0",
    }));
    expect(cost.directProvisions).toBeCloseTo(274.4444444, 6);
  });

  it("inclui FGTS sobre provisões somente quando a opção está habilitada", () => {
    const without = regras.employeeMonthlyCostInfo(employee());
    const withProvisions = regras.employeeMonthlyCostInfo(employee(), { fgtsIncludesProvisions: true });
    expect(without.directProvisions).toBeCloseTo(329.3333333, 6);
    expect(withProvisions.directProvisions).toBeCloseTo(348, 6);
  });

  it("preserva o aviso prévio mensal legado como reserva separada da estimativa", () => {
    const cost = regras.employeeMonthlyCostInfo(employee({ monthlyNoticeProvision: "25", severanceFineProvisionRate: "0" }));
    expect(cost.riskReserve).toBe(25);
  });

  it("mantém a multa antiga enquanto falta o saldo e a substitui quando a reserva nova está completa", () => {
    const policy = { annualTurnoverPercent: "12", averageNoticeMonths: "1", fgtsFinePercent: "40" };
    const partial = regras.employeeMonthlyCostInfo(employee(), policy);
    const complete = regras.employeeMonthlyCostInfo(employee({ fgtsAccumulatedBalance: "6000" }), policy);
    const includedWithoutBalance = regras.employeeMonthlyCostInfo(employee(), { ...policy, includeContingencyInPricing: true });
    const priorFine = (1200 + 1200 / 12 + 1200 * 4 / 3 / 12) * 0.08 * 0.4;
    expect(partial.riskReserve).toBeCloseTo((12 + priorFine) * 3, 6);
    expect(partial.reserveEstimateComplete).toBe(false);
    expect(complete.riskReserve).toBe(108);
    expect(complete.reserveEstimateComplete).toBe(true);
    expect(includedWithoutBalance.complete).toBe(true);
    expect(includedWithoutBalance.monthlyCost).toBeCloseTo(partial.monthlyCost + partial.riskReserve, 6);
  });

  it("calcula e mantém a provisão de demissão mesmo quando outro custo do cadastro está incompleto", () => {
    const incompleteEmployee = employee({ monthlyBenefits: "" });
    const reserve = regras.dismissalReserveInfo(incompleteEmployee, { dismissalReserveMultiplier: "3" });
    const monthlyFgtsFine = (1200 + 1200 / 12 + 1200 * 4 / 3 / 12) * 0.08 * 0.4;

    expect(regras.employeeMonthlyCostInfo(incompleteEmployee).complete).toBe(false);
    expect(reserve.complete).toBe(true);
    expect(reserve.value).toBeCloseTo(monthlyFgtsFine * 3, 6);
  });

  it("mantém complemento sem classificação no custo gerencial e expõe o reflexo como risco", () => {
    const cost = regras.employeeMonthlyCostInfo(employee({
      monthlyRemuneration: "1000",
      monthlyOffBookPay: "200",
      offBookPayNature: "unconfirmed",
      monthlyEmployerCharges: "0",
    }));
    expect(cost.complete).toBe(true);
    expect(cost.riskFlags.length).toBeGreaterThan(0);
    expect(cost.riskExposure).toBeCloseTo(58, 6);
  });

  it("mantém complemento fora da folha fora das provisões diretas mesmo se classificado como remuneratório", () => {
    const without = regras.employeeMonthlyCostInfo(employee({
      monthlyRemuneration: "1000",
      monthlyOffBookPay: "200",
      offBookPayNature: "non_remuneratory",
      monthlyEmployerCharges: "0",
    }));
    const withPayNature = regras.employeeMonthlyCostInfo(employee({
      monthlyRemuneration: "1000",
      monthlyOffBookPay: "200",
      offBookPayNature: "remuneratory",
      monthlyEmployerCharges: "0",
    }));
    expect(withPayNature.directProvisions).toBeCloseTo(without.directProvisions, 6);
    expect(withPayNature.riskExposure).toBe(0);
    expect(withPayNature.riskFlags.length).toBeGreaterThan(0);
  });

  it("estima benefício contratual de PJ pela probabilidade configurada e aceita probabilidade zero", () => {
    const base = employee({
      contractType: "PJ",
      monthlyRemuneration: "1200",
      monthlyEmployerCharges: "",
      monthlyCompanyCosts: "0",
      pjAnnualBenefitsEligible: true,
      pjAnnualProbabilityPercent: "50",
    });
    const fiftyPercent = regras.employeeMonthlyCostInfo(base);
    const zeroPercent = regras.employeeMonthlyCostInfo({ ...base, pjAnnualProbabilityPercent: "0" });
    expect(fiftyPercent.directProvisions).toBeCloseTo(116.6666667, 6);
    expect(zeroPercent.directProvisions).toBe(0);
  });

  it("trata pró-labore sem 13º nem férias e inclui encargos patronais informados", () => {
    const cost = regras.employeeMonthlyCostInfo(employee({
      contractType: "PRO_LABORE",
      monthlyRemuneration: "10000",
      monthlyEmployerCharges: "1500",
      fgtsRate: "8",
      proLaboreFgtsEnabled: true,
    }));
    expect(cost.complete).toBe(true);
    expect(cost.directProvisions).toBe(0);
    expect(cost.monthlyCost).toBe(11500);
  });

  it("deixa o custo parcial quando falta um campo exigido, sem converter vazio em zero", () => {
    const cost = regras.employeeMonthlyCostInfo(employee({ monthlyBenefits: "" }));
    expect(cost.complete).toBe(false);
    expect(cost.reason).toContain("benefícios");
  });

  it("não apresenta passivos como consolidados quando o vínculo está pendente", () => {
    const liability = regras.employeeLiabilityInfo(employee({ contractType: "Não informado" }));
    expect(liability.complete).toBe(false);
  });

  it("mantém pró-labore sem provisões de 13º e férias no passivo histórico", () => {
    const liability = regras.employeeLiabilityInfo(employee({
      contractType: "PRO_LABORE",
      thirteenthAccruedMonths: "12",
      vacationAccruedMonths: "12",
      otherLiability: "50",
    }));
    expect(liability.complete).toBe(true);
    expect(liability.thirteenth).toBe(0);
    expect(liability.vacation).toBe(0);
    expect(liability.total).toBe(50);
  });

  it("agrega custo e provisões por centro usando o rateio individual", () => {
    const employees = [employee(), employee({ id: "employee-2", monthlyRemuneration: "600", centerAllocations: [{ centerName: "Solda", share: "50" }] })];
    const total = regras.aggregateByCenter(
      employees,
      "Solda",
      item => regras.employeeMonthlyCostInfo(item),
      (item, centerName) => (item.centerAllocations as { centerName: string; share: string }[])
        .filter(allocation => allocation.centerName === centerName)
        .reduce((sum, allocation) => sum + Number(allocation.share), 0)
    );
    expect(total.hasAssignments).toBe(true);
    expect(total.complete).toBe(true);
    expect(total.monthlyCost).toBeCloseTo(1629.3333333 + 864.6666667 / 2, 6);
    expect(total.directProvisions).toBeCloseTo(329.3333333 + 164.6666667 / 2, 6);
  });
});
