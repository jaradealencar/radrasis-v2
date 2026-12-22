import { readFileSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, it } from "vitest";

const html = readFileSync(new URL("../assets/cpq-tempos-processos.html", import.meta.url), "utf8");

function loadFunction(context: vm.Context, name: string) {
  const start = html.indexOf("      function " + name + "(");
  const end = html.indexOf("\n      function ", start + 1);
  if (start < 0 || end < 0) throw new Error("Função ausente: " + name);
  vm.runInContext(html.slice(start, end), context);
}

function volumeReference(process: Record<string, unknown>, months: Array<{ quantity: string }>) {
  const context = vm.createContext({
    numberValue: (value: unknown) => Number(value),
    state: { months },
    process,
  });
  loadFunction(context, "processVolumeReference");
  return vm.runInContext("processVolumeReference(process)", context) as {
    monthlyAverage: number;
    periodTotal: number;
    months: number;
    fromHistory: boolean;
  };
}

describe("referência mensal de volume da precificação", () => {
  const months = [{ quantity: "3795" }, { quantity: "4244.6" }, { quantity: "2930.75" }];

  it("usa a média dos meses e preserva o total histórico", () => {
    const result = volumeReference(
      {
        quantity: "10970.35",
        monthlyVolumes: months,
        volumeReferenceMode: "historicalMonthlyAverage",
      },
      months,
    );

    expect(result.monthlyAverage).toBeCloseTo(3656.7833333333333, 10);
    expect(result.periodTotal).toBeCloseTo(10970.35, 10);
    expect(result.months).toBe(3);
    expect(result.fromHistory).toBe(true);
  });

  it("converte um total antigo sem histórico mensal para a referência mensal", () => {
    const result = volumeReference(
      { quantity: "1779", volumeReferenceMode: "historicalMonthlyAverage" },
      months,
    );

    expect(result.monthlyAverage).toBe(593);
    expect(result.periodTotal).toBe(1779);
    expect(result.months).toBe(3);
    expect(result.fromHistory).toBe(false);
  });

  it("respeita um volume mensal informado manualmente", () => {
    const result = volumeReference(
      {
        quantity: "600",
        monthlyVolumes: months,
        volumeReferenceMode: "manualMonthly",
      },
      months,
    );

    expect(result.monthlyAverage).toBe(600);
    expect(result.periodTotal).toBe(1800);
    expect(result.months).toBe(3);
    expect(result.fromHistory).toBe(false);
  });
});
