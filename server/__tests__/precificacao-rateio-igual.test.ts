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

function equalShares(count: number) {
  const context = vm.createContext({
    center: {
      allocationPending: true,
      processes: Array.from({ length: count }, () => ({ share: 0 })),
    },
  });
  loadFunction(context, "setEqualProcessShares");
  return vm.runInContext("setEqualProcessShares(center); ({ shares: center.processes.map(process => process.share), pending: center.allocationPending })", context) as {
    shares: number[];
    pending: boolean;
  };
}

describe("rateio igualitário dos processos", () => {
  it("divide a Pintura entre quatro processos", () => {
    expect(equalShares(4)).toEqual({
      shares: [25, 25, 25, 25],
      pending: false,
    });
  });

  it("divide o Corte CO2 entre dois processos", () => {
    expect(equalShares(2)).toEqual({
      shares: [50, 50],
      pending: false,
    });
  });

  it("mantém 100% mesmo quando a divisão exige arredondamento", () => {
    const result = equalShares(3);
    expect(result.shares).toEqual([33.33, 33.33, 33.34]);
    expect(result.shares.reduce((total, share) => total + share, 0)).toBe(100);
  });
});
