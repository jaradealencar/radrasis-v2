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

describe("observações dos custos mensais", () => {
  it("preserva a observação ao normalizar um custo", () => {
    const context = vm.createContext({});
    loadFunction(context, "cleanMonthlyCosts");

    const result = vm.runInContext(
      'cleanMonthlyCosts([{ id: "cost-1", name: "Prestação", monthlyCost: "3374,91", observation: "Contrato anual" }], "center")',
      context,
    ) as Array<{ id: string; name: string; monthlyCost: string; observation: string }>;

    expect(result).toEqual([{
      id: "cost-1",
      name: "Prestação",
      monthlyCost: "3374,91",
      observation: "Contrato anual",
    }]);
  });

  it("cria a observação vazia para custos antigos", () => {
    const context = vm.createContext({});
    loadFunction(context, "cleanMonthlyCosts");

    const result = vm.runInContext(
      'cleanMonthlyCosts([{ name: "Energia", monthlyCost: "100" }], "center")',
      context,
    ) as Array<{ observation: string }>;

    expect(result[0].observation).toBe("");
  });
});
