import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const read = (rel) => readFileSync(join(root, rel), "utf8");
const front = (rel) => read(rel).split("---")[1];
const field = (rel, name) => new RegExp(`^${name}:\\s*(.*)$`, "m").exec(front(rel))?.[1];

function files(dir, out = []) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name === ".git") continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) files(path, out);
    else out.push(path);
  }
  return out;
}

// shortcut: regex scan, not a parser; a specifier built at runtime is not seen.
const IMPORT = /(?:\bimport\s*(?:[^'"()]*?\bfrom\s*)?|\bimport\s*\(\s*|\bexport\s[^'"()]*?\bfrom\s*)["']([^"']+)["']/g;

export function badImports(source) {
  return [...source.matchAll(IMPORT)].map((m) => m[1]).filter((spec) => !spec.startsWith("node:") && !spec.startsWith("./") && !spec.startsWith("../"));
}

describe("zero dependencies", () => {
  it("detects a bare import (the rule can fail)", () => {
    assert.deepEqual(badImports('import x from "left-pad";\nawait import("chalk");\nimport fs from "node:fs";\nimport y from "./y.mjs";'), ["left-pad", "chalk"]);
  });

  it("every .mjs under plugins/skuizops, scripts and bin imports only node: or relative paths", () => {
    const all = ["plugins/skuizops", "scripts", "bin"].flatMap((d) => files(join(root, d))).filter((f) => f.endsWith(".mjs") && f !== fileURLToPath(import.meta.url)); // this file holds bare imports as sample text
    assert.ok(all.length > 10);
    for (const file of all) assert.deepEqual(badImports(readFileSync(file, "utf8")), [], file);
  });

  it("no package.json declares dependencies", () => {
    const manifests = files(root).filter((f) => f.endsWith("/package.json"));
    assert.ok(manifests.length >= 1);
    for (const file of manifests) {
      const pkg = JSON.parse(readFileSync(file, "utf8"));
      for (const key of ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"]) assert.equal(pkg[key], undefined, `${file} has ${key}`);
    }
  });
});

// Each hook module exports its own entry points under these names.
const ENTRY = new Set(["run", "message", "main"]);
const EXPORTED = /^export\s+(?:async\s+)?function\s+(\w+)/gm;
const DECLARED = /^(?:export\s+)?(?:async\s+)?function\s+(\w+)|^(?:export\s+)?const\s+(\w+)\s*=\s*(?:async\s*)?\(/gm;

// sources: [file, text] pairs. Returns each declaration of a helper another module already exports.
export function redeclared(sources) {
  const owner = new Map();
  for (const [file, text] of sources) for (const m of text.matchAll(EXPORTED)) if (!ENTRY.has(m[1])) owner.set(m[1], file);
  const found = [];
  for (const [file, text] of sources) {
    for (const m of text.matchAll(DECLARED)) {
      const home = owner.get(m[1] ?? m[2]);
      if (home && home !== file) found.push(`${file}: ${m[1] ?? m[2]} (exported by ${home})`);
    }
  }
  return found;
}

describe("one home per helper", () => {
  it("flags a module that redeclares a sibling's export (the rule can fail)", () => {
    const sources = [["a.mjs", "export function isNewer(a, b) {}\nexport function run() {}"], ["b.mjs", "const isNewer = (x) => x;\nexport function run() {}"]];
    assert.deepEqual(redeclared(sources), ["b.mjs: isNewer (exported by a.mjs)"]);
  });

  it("plugin scripts and skills import an exported helper instead of redeclaring it", () => {
    const all = ["plugins/skuizops/scripts", "plugins/skuizops/skills"].flatMap((d) => files(join(root, d))).filter((f) => f.endsWith(".mjs") && !f.endsWith(".test.mjs"));
    assert.ok(all.length > 10);
    assert.deepEqual(redeclared(all.map((f) => [f.slice(root.length), readFileSync(f, "utf8")])), []);
  });
});

describe("agent-facing files", () => {
  it("AGENTS.md stays under 1 KB", () => {
    assert.ok(statSync(join(root, "AGENTS.md")).size < 1024);
  });

  it("read-only agents have no Edit or Write tool", () => {
    for (const name of ["cherry", "kiwi", "fig"]) {
      const tools = (field(`plugins/skuizops/agents/${name}.md`, "tools") ?? "").split(",").map((t) => t.trim());
      assert.ok(tools.length > 0 && tools[0] !== "", `${name} must declare a tools allowlist`);
      assert.ok(!tools.includes("Edit") && !tools.includes("Write"), `${name} can write`);
    }
  });

  it("human-only commands disable model invocation", () => {
    for (const name of ["trust", "install-hooks", "publish"]) assert.equal(field(`plugins/skuizops/commands/${name}.md`, "disable-model-invocation"), "true", name);
  });
});
