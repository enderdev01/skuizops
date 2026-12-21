import { afterEach, describe, it } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { ES, setLang, tr } from "./lang.mjs";
import { rowLine } from "./setup.mjs";
import { check } from "../plugins/skuizops/scripts/check.mjs";

afterEach(() => setLang("en"));

describe("tr", () => {
  it("shows English unless Spanish is chosen", () => {
    for (const code of ["en", "fr", undefined]) {
      setLang(code);
      assert.equal(tr("already set"), "already set");
    }
    for (const code of ["es", "es-PE", "Spanish"]) {
      setLang(code);
      assert.equal(tr("already set"), "ya estaba");
    }
  });
  it("keeps what varies, the spaces around it, and a text it does not know", () => {
    setLang("es");
    assert.equal(tr("  Install ponytail, engram? [y/N] "), "  ¿Instalar ponytail, engram? [s/N] ");
    assert.equal(tr("still v1.4.1, v1.5.0 is out"), "sigue en v1.4.1 y ya salió la v1.5.0");
    assert.equal(tr("npm error code E404"), "npm error code E404");
    assert.equal(tr("npm error boom, installed"), "npm error boom, installed", "never half a text");
    assert.equal(tr(""), "");
    assert.equal(tr("constructor"), "constructor");
  });
  it("takes the most specific text, and translates the texts inside it", () => {
    setLang("es");
    assert.equal(tr("2 to fix: deny rules, plugin"), "2 por arreglar: reglas deny, plugin");
    assert.equal(tr("2 to fix: plugin, deny rules"), "2 por arreglar: plugin, reglas deny");
    assert.equal(tr("skuizops v1.5.0 is installed. Still to fix: plugin, deny rules"), "skuizops v1.5.0 está instalado. Falta arreglar: plugin, reglas deny");
    assert.equal(tr("/skuizops:install-hooks (core.hooksPath is not .githooks; .githooks/pre-push is missing)"), "/skuizops:install-hooks (core.hooksPath no es .githooks; falta .githooks/pre-push)");
  });
  it("leaves the long output of a tool as it is", () => {
    setLang("es");
    for (const text of ["run ".repeat(20000), "{0} to fix: ".repeat(5000), "a, ".repeat(20000)]) assert.equal(tr(text), text);
    assert.doesNotThrow(() => tr("run ".repeat(499)));
  });
});

describe("the table", () => {
  it("has the same placeholders in both languages", () => {
    const holes = (s) => (s.match(/\{\d\}/g) ?? []).sort();
    for (const [en, es] of Object.entries(ES)) assert.deepEqual(holes(es), holes(en), en);
  });
  // A text changed in the code and not here would go back to English without a failure anywhere.
  it("holds only texts that are still in the code", () => {
    const files = ["setup.mjs", "ui.mjs", "uninstall.mjs", "codex.mjs", ...["check", "install-hooks", "publish"].map((f) => `../plugins/skuizops/scripts/${f}.mjs`)];
    const code = files.map((f) => readFileSync(new URL(f, import.meta.url), "utf8")).join("\n").replaceAll('\\"', '"').replaceAll("${HOOKS}", "/skuizops:install-hooks");
    for (const en of Object.keys(ES)) for (const chunk of en.split(/\{\d\}/)) assert.ok(code.includes(chunk.trim()), `${JSON.stringify(chunk)} of: ${en}`);
  });
  it("shows a row of the check in Spanish", () => {
    setLang("es");
    assert.equal(rowLine({ status: "fail", name: "deny rules", text: "3 of 42 missing from .claude/settings.json: run npx x" }), "✗ reglas deny: faltan 3 de 42 en .claude/settings.json: ejecuta npx x");
    assert.equal(rowLine({ status: "ok", name: "deny rules", text: "42 rules" }), "✓ reglas deny: 42 reglas");
    assert.equal(rowLine({ status: "ok", name: "auto mode defaults" }), "✓ valores de auto mode");
  });
  it("covers every row of the check, on a machine with nothing set up", () => {
    setLang("es");
    for (const row of check({ project: "/nowhere", home: "/nowhere", env: {} })) {
      const text = rowLine(row);
      assert.ok(!/\b(the|is|not|no agent|missing|run|set|from|rules|installed|exists|project|default)\b/.test(text.replace(/`[^`]*`|"[^"]*"|\S*[/.]\S*/g, "")), text);
    }
  });
});
