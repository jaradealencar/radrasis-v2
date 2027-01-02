import { readFileSync } from "node:fs";
import vm from "node:vm";
import { describe, expect, it } from "vitest";

const html = readFileSync(new URL("../assets/cpq-tempos-processos.html", import.meta.url), "utf8");

function loadFunctions(context: vm.Context, names: string[]) {
  for (const name of names) {
    const start = html.indexOf("      function " + name + "(");
    const end = html.indexOf("\n      function ", start + 1);
    if (start < 0 || end < 0) throw new Error("Função ausente: " + name);
    vm.runInContext(html.slice(start, end), context);
  }
}

function allocationContext() {
  const context = vm.createContext({
    state: { employees: [] },
    numberValue: (value: unknown) => value == null || String(value).trim() === "" ? Number.NaN : Number(value),
    employeeNumberConflict: () => false,
    formatNumber: (value: number, digits = 1) => value.toFixed(digits),
    sortEmployeesByName: (employees: Array<Record<string, unknown>>) => employees.slice().sort((a, b) => String(a.name).localeCompare(String(b.name))),
    escapeHtml: (value: unknown) => String(value ?? ""),
  });
  loadFunctions(context, [
    "defaultCenterMergeIsLegacy",
    "shouldRemoveRequestedLogisticaCenter",
    "centerListAfterLogisticaMigration",
    "cleanDeletedCenterNames",
    "removeEmployeeCenterAllocationForDeletion",
    "parseProcessAllocationTarget",
    "removeCenterFromState",
    "employeeCenterShare",
    "employeeCenterAllocationState",
    "employeeCenterAvailableShare",
    "employeeOtherCenterAllocationLabel",
    "employeeCenterAvailabilityLabel",
    "normalizeCenterEmployeeSearch",
    "renderCenterEmployeeOptions",
  ]);
  return context;
}

describe("integração entre equipe e custos por centro", () => {
  it("preserva centros padrão removidos no modelo atual", () => {
    const context = allocationContext();
    const result = vm.runInContext(
      "cleanDeletedCenterNames([], [{ name: 'Supervisão' }], [{ name: 'ADM Geral' }, { name: 'Logística' }, { name: 'Supervisão' }], 41, true)",
      context,
    );

    expect(result).toEqual(["ADM Geral", "Logística"]);
    expect(vm.runInContext("defaultCenterMergeIsLegacy(41)", context)).toBe(false);
  });

  it("continua completando o catálogo ao migrar estados anteriores ao modelo 39", () => {
    const context = allocationContext();

    expect(vm.runInContext("defaultCenterMergeIsLegacy(40)", context)).toBe(true);
    expect(
      vm.runInContext(
        "cleanDeletedCenterNames([], [{ name: 'Supervisão' }], [{ name: 'ADM Geral' }, { name: 'Logística' }, { name: 'Supervisão' }], 40, true)",
        context,
      ),
    ).toEqual([]);
  });

  it("aplica a remoção de Logística ao migrar do modelo 39 para o 40", () => {
    const context = allocationContext();

    expect(vm.runInContext("shouldRemoveRequestedLogisticaCenter(41)", context)).toBe(true);
    expect(vm.runInContext("shouldRemoveRequestedLogisticaCenter(42)", context)).toBe(false);
  });

  it("remove logística da lista salva e do fallback ao migrar para o modelo 42", () => {
    const context = allocationContext();
    context.defaultCenters = [{ name: "ADM Geral" }, { name: "Logística" }, { name: "Supervisão" }];

    expect(
      vm.runInContext(
        "centerListAfterLogisticaMigration([{ name: 'Logística' }, { name: 'Supervisão' }], 41, defaultCenters)",
        context,
      ),
    ).toEqual([{ name: "Supervisão" }]);
    expect(vm.runInContext("centerListAfterLogisticaMigration([], 41, defaultCenters)", context)).toEqual([
      { name: "ADM Geral" },
      { name: "Supervisão" },
    ]);
    expect(
      vm.runInContext(
        "centerListAfterLogisticaMigration([{ name: 'Logística' }, { name: 'Supervisão' }], 42, defaultCenters)",
        context,
      ),
    ).toEqual([{ name: "Logística" }, { name: "Supervisão" }]);
  });

  it("mantém uma exclusão manual registrada e limpa a marca se o centro voltar", () => {
    const context = allocationContext();

    expect(
      vm.runInContext(
        "cleanDeletedCenterNames(['Logística'], [{ name: 'Supervisão' }], [{ name: 'ADM Geral' }, { name: 'Logística' }, { name: 'Supervisão' }], 42, true)",
        context,
      ),
    ).toEqual(["Logística", "ADM Geral"]);
    expect(
      vm.runInContext(
        "cleanDeletedCenterNames(['Logística'], [{ name: 'Logística' }, { name: 'Supervisão' }], [{ name: 'ADM Geral' }, { name: 'Logística' }, { name: 'Supervisão' }], 42, true)",
        context,
      ),
    ).toEqual(["ADM Geral"]);
  });

  it("remove equipe e processos ligados ao centro excluído e registra a exclusão", () => {
    const context = allocationContext();
    context.model = {
      centers: [{ name: "ADM Geral" }, { name: "Logística" }, { name: "Supervisão" }],
      employees: [{
        centerAllocations: [{ centerName: "Logística", share: "100" }, { centerName: "Supervisão", share: "0" }],
        assignments: [
          { target: JSON.stringify(["Logística", "Transporte"]), share: "100" },
          { target: JSON.stringify(["Supervisão", "Supervisão"]), share: "10" },
        ],
      }],
    };

    vm.runInContext("removeCenterFromState(model, 1)", context);

    expect(context.model.centers.map((center: { name: string }) => center.name)).toEqual(["ADM Geral", "Supervisão"]);
    expect(context.model.deletedCenterNames).toEqual(["Logística"]);
    expect(context.model.employees[0].centerAllocations).toEqual([{ centerName: "Supervisão", share: "0" }]);
    expect(context.model.employees[0].assignments).toEqual([
      { target: JSON.stringify(["Supervisão", "Supervisão"]), share: "10" },
    ]);
  });

  it("mantém Débora pesquisável e informa qual centro consome a alocação", () => {
    const context = allocationContext();
    context.state.employees = [{
      id: "debora",
      name: "Débora",
      number: "42",
      status: "Ativo",
      centerAllocations: [{ centerName: "Supervisão", share: "100" }],
    }];

    const options = vm.runInContext("renderCenterEmployeeOptions('Logística', '', 'debora')", context) as string;

    expect(options).toContain("Débora");
    expect(options).toContain("0% disponível");
    expect(options).toContain("Supervisão 100.0%");
  });

  it("soma o saldo livre e a parte transferível do ADM Geral", () => {
    const context = allocationContext();
    context.employee = {
      centerAllocations: [
        { centerName: "Supervisão", share: "60" },
        { centerName: "ADM Geral", share: "20" },
      ],
    };

    expect(vm.runInContext("employeeCenterAvailableShare(employee, 'Logística')", context)).toBe(40);
    expect(vm.runInContext("employeeCenterAvailabilityLabel(employee, 'Logística')", context)).toBe(
      "40.0% disponível · Supervisão 60.0% · ADM Geral 20.0%",
    );
  });
});
