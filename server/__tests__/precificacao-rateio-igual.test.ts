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

function equalEmployeeProcessAssignments(count: number) {
  const context = vm.createContext({
    numberValue: (value: unknown) => Number(value),
    center: {
      name: "Pintura",
      billingMode: "process",
      processes: Array.from({ length: count }, (_, index) => ({ name: "Processo " + (index + 1) })),
    },
    employees: [
      {
        id: "employee-1",
        status: "Ativo",
        centerAllocations: [{ centerName: "Pintura", share: "50" }],
        assignments: [{ target: '["Pintura","Processo antigo"]', share: "100" }],
      },
      {
        id: "employee-2",
        status: "Ativo",
        centerAllocations: [{ centerName: "Pintura", share: "50" }],
        assignments: [],
      },
    ],
  });
  loadFunction(context, "processAllocationTarget");
  loadFunction(context, "parseProcessAllocationTarget");
  loadFunction(context, "employeeCenterShare");
  loadFunction(context, "setEqualProcessEmployeeAssignments");
  return vm.runInContext(
    "setEqualProcessEmployeeAssignments(center, employees); employees.map(employee => employee.assignments.map(assignment => Number(assignment.share)))",
    context,
  ) as number[][];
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

  it("divide a disponibilidade de cada colaborador entre todos os processos", () => {
    expect(equalEmployeeProcessAssignments(4)).toEqual([
      [25, 25, 25, 25],
      [25, 25, 25, 25],
    ]);
  });

  it("redistribui a alocação dos colaboradores quando entra um novo processo", () => {
    expect(equalEmployeeProcessAssignments(2)).toEqual([
      [50, 50],
      [50, 50],
    ]);
  });
});
