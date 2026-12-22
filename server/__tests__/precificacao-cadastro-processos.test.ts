import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const html = readFileSync(new URL("../assets/cpq-tempos-processos.html", import.meta.url), "utf8");

function functionSource(name: string, nextName: string) {
  const start = html.indexOf("      function " + name + "(");
  const end = html.indexOf("\n      function " + nextName, start + 1);
  if (start < 0 || end < 0) throw new Error("Funcao ausente: " + name);
  return html.slice(start, end);
}

describe("cadastro de processos nos centros percentuais", () => {
  it("oferece cadastro ou abertura de processos na tela do centro", () => {
    const source = functionSource("renderOrderPercentCenter", "renderMonthlyCostItems");

    expect(source).toContain('data-action="add-process"');
    expect(source).toContain('data-action="enable-process-mode"');
    expect(source).toContain("A taxa percentual permanece salva no cadastro");
  });

  it("troca o centro para o modo de processos antes de criar um processo", () => {
    expect(html).toContain('action === "enable-process-mode"');
    expect(html).toContain('processModeCenter.billingMode = "process"');
    expect(html).toContain('if (center.billingMode === "orderPercent")');
    expect(html).toContain('center.billingMode = "process"');
  });
});
