import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";
import { JSDOM } from "jsdom";

const path = new URL("../artifacts/calculadora-cpq-processos.html", import.meta.url);
const outer = new JSDOM(readFileSync(path, "utf8"));
const inner = new JSDOM(outer.window.document.querySelector("iframe").getAttribute("data-srcdoc"));
const script = [...inner.window.document.scripts]
  .map(node => node.textContent)
  .find(source => source.includes("function defaultState()"));
assert(script, "Script da calculadora não encontrado");
new vm.Script(script); // Confere também a sintaxe do script completo após decodificar o HTML.
const context = vm.createContext({});
vm.runInContext([
  script.slice(script.indexOf("var consumptionUnits ="), script.indexOf("var savedState = null;")),
  script.slice(script.indexOf("function numberValue("), script.indexOf("function formatNumber(")),
  script.slice(script.indexOf("function normalizeShares("), script.indexOf("function centerCapacityMinutes(")),
  "var state = defaultState();",
].join("\n"), context);
outer.window.close();
inner.window.close();

const copy = value => JSON.parse(JSON.stringify(value));
const defaults = () => copy(context.defaultState());
const clean = saved => copy(context.cleanState(saved));
const solda = state => state.centers.find(center => center.name === "Solda");
const process = (state, name) => solda(state).processes.find(item => item.name === name);
const months = quantities => ["Setembro 2026", "Outubro 2026", "Novembro 2026"]
  .map((label, index) => ({ label, quantity: String(quantities[index]) }));

function legacyState() {
  const state = defaults();
  state.modelVersion = 10;
  Object.assign(process(state, "Solda Galvanizado"), {
    quantity: "7734", monthlyVolumes: months([2665, 3023, 2046]),
    description: "Perímetro dos itens de galvanizado qualificados por produtividade de solda. Volume: 7.734 m. Inclui os 211 m da O.S. 7398: o produto ACM somente corte registra produtividade de Galvanizado.",
  });
  Object.assign(process(state, "Solda ACM"), {
    quantity: "0", monthlyVolumes: months([0, 0, 0]),
    description: "Não foi identificado volume de ACM Montado por produtividade de solda: 0 m. Zero identificado não confirma ausência de trabalho físico; a O.S. 7398 ficou em Solda Galvanizado.",
  });
  return state;
}

function assertCorrectVolumes(state) {
  assert.equal(process(state, "Solda Galvanizado").quantity, "7523");
  assert.deepEqual(process(state, "Solda Galvanizado").monthlyVolumes, months([2665, 2812, 2046]));
  assert.equal(process(state, "Solda ACM").quantity, "211");
  assert.deepEqual(process(state, "Solda ACM").monthlyVolumes, months([0, 211, 0]));
  assert.equal(solda(state).processes.reduce((sum, item) => sum + Number(item.quantity), 0), 10226);
  assert.deepEqual([0, 1, 2].map(index => solda(state).processes.reduce(
    (sum, item) => sum + Number(item.monthlyVolumes[index].quantity), 0,
  )), [3391, 4076, 2759]);
}

test("transfere somente 211 m de outubro para ACM, preservando os totais", () => {
  const state = defaults();
  assert.equal(state.modelVersion, 11);
  assertCorrectVolumes(state);
  assert.match(process(state, "Solda ACM").description, /49º.*ID 4559/);
  assert.match(process(state, "Solda ACM").description, /não altera a O.S., os custos históricos/);
});

test("corrige estado salvo original sem perder parâmetros e sem modificar a entrada", () => {
  const original = legacyState();
  Object.assign(solda(original), { employees: "5", monthlyCost: "42000", dedication: "80", allocationPending: false });
  process(original, "Solda Galvanizado").locked = true;
  process(original, "Solda Galvanizado").lockedMinutes = 12;
  const snapshot = copy(original);
  const migrated = clean(original);
  assertCorrectVolumes(migrated);
  assert.equal(solda(migrated).employees, "5");
  assert.equal(solda(migrated).monthlyCost, "42000");
  assert.equal(solda(migrated).dedication, "80");
  assert.equal(process(migrated, "Solda Galvanizado").lockedMinutes, 12);
  assert.equal(process(migrated, "Solda Galvanizado").locked, true);
  assert.match(process(migrated, "Solda ACM").description, /49º/);
  assert.deepEqual(original, snapshot);
  assert.deepEqual(solda(clean(migrated)), solda(migrated));
});

test("corrige os totais antigos quando o estado não tinha detalhamento mensal", () => {
  const state = legacyState();
  delete state.modelVersion;
  delete process(state, "Solda Galvanizado").monthlyVolumes;
  delete process(state, "Solda ACM").monthlyVolumes;
  assertCorrectVolumes(clean(state));
});

test("preserva volumes personalizados dos dois processos sem transferência parcial", () => {
  const state = legacyState();
  process(state, "Solda ACM").quantity = "300";
  process(state, "Solda ACM").monthlyVolumes = months([0, 300, 0]);
  const result = clean(state);
  assert.equal(process(result, "Solda Galvanizado").quantity, "7734");
  assert.equal(process(result, "Solda ACM").quantity, "300");
});

test("preserva meses personalizados e descrições próprias", () => {
  const state = legacyState();
  process(state, "Solda ACM").monthlyVolumes[1].label = "Outro período";
  assert.equal(process(clean(state), "Solda Galvanizado").quantity, "7734");
  const custom = legacyState();
  process(custom, "Solda ACM").description = "Nota própria da equipe";
  const result = clean(custom);
  assertCorrectVolumes(result);
  assert.equal(process(result, "Solda ACM").description, "Nota própria da equipe");
});

test("não reaplica a correção em estados da versão atual", () => {
  const state = legacyState();
  state.modelVersion = 11;
  const result = clean(state);
  assert.equal(process(result, "Solda Galvanizado").quantity, "7734");
  assert.equal(process(result, "Solda ACM").quantity, "0");
});
