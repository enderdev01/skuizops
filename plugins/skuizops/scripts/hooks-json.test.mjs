import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

const { hooks } = JSON.parse(readFileSync(new URL("../hooks/hooks.json", import.meta.url), "utf8"));
const all = hooks.PreToolUse.flatMap((entry) => entry.hooks.map((hook) => hook.command));
const commands = all.filter((command) => command.includes("|| exit 2"));

// A plugin root whose guard scripts are replaced by `source`.
function run(command, source) {
  const root = mkdtempSync(join(tmpdir(), "hooks-json-"));
  mkdirSync(join(root, "scripts"));
  for (const name of ["human-only-guard.mjs", "background-guard.mjs"]) writeFileSync(join(root, "scripts", name), source);
  return spawnSync("sh", ["-c", command], { input: "{}", env: { ...process.env, CLAUDE_PLUGIN_ROOT: root } }).status;
}

const readJson = (rel) => JSON.parse(readFileSync(new URL(rel, import.meta.url), "utf8"));
const scriptsIn = (file) =>
  [...new Set(Object.values(readJson(file).hooks).flat().flatMap((e) => e.hooks).map((h) => h.command.match(/scripts\/([\w-]+\.mjs)/)?.[1]).filter(Boolean))];

describe("codex-hooks.json", () => {
  const codex = scriptsIn("../hooks/codex-hooks.json");
  // check-file.mjs reads tool_input.file_path, which an apply_patch payload lacks: no Codex entry yet.
  it("references every guard script of hooks.json except agent-emoji and check-file", () => {
    for (const name of scriptsIn("../hooks/hooks.json").filter((n) => !["agent-emoji.mjs", "check-file.mjs"].includes(n))) assert.ok(codex.includes(name), `${name} missing`);
  });
  it("references only scripts that exist", () => {
    for (const name of [...codex, ...scriptsIn("../hooks/hooks.json")]) assert.ok(existsSync(new URL(`./${name}`, import.meta.url)), `${name} missing`);
  });
});

// Agent commands are judged by Claude Code deny rules, auto mode and the sandbox, and branches by git hooks and the
// GitHub ruleset. A plugin hook that parses shell text again only adds latency and false positives.
describe("no shell-parsing guards", () => {
  for (const file of ["../hooks/hooks.json", "../hooks/codex-hooks.json"]) {
    it(`${file} runs neither branch-guard nor path-guard`, () => {
      for (const name of scriptsIn(file)) assert.ok(!["branch-guard.mjs", "path-guard.mjs"].includes(name), `${name} is back in ${file}`);
    });
  }
});

// It runs on every tool call and only marks the session as alive: waiting for it slows every Read and Grep.
describe("session heartbeat", () => {
  for (const file of ["../hooks/hooks.json", "../hooks/codex-hooks.json"]) {
    it(`${file} runs it in the background, and only it`, () => {
      const background = Object.values(readJson(file).hooks).flat().flatMap((e) => e.hooks).filter((h) => h.async);
      assert.deepEqual(background.map((h) => h.command.split(" ").pop()), ["touch"]);
    });
  }
});

describe("manifests", () => {
  it("the Claude and Codex manifests have the same name and version", () => {
    const [a, b] = [readJson("../.claude-plugin/plugin.json"), readJson("../.codex-plugin/plugin.json")];
    assert.equal(b.name, a.name);
    assert.equal(b.version, a.version);
  });
});

describe("PreToolUse hook commands", () => {
  it("has the human-only and background guards as its only fail-closed commands", () => assert.equal(commands.length, 2));
  it("tags agents with a cosmetic hook that is not fail-closed", () => {
    const agent = hooks.PreToolUse.find((entry) => entry.matcher === "Agent");
    assert.ok(agent, "Agent entry missing");
    assert.ok(agent.hooks.every((hook) => !hook.command.includes("|| exit 2") && hook.onFailure !== "block"));
  });
  for (const command of commands) {
    it(`blocks when the guard throws: ${command}`, () => assert.equal(run(command, 'throw new Error("boom");\n'), 2));
    it(`blocks when the guard cannot be parsed: ${command}`, () => assert.equal(run(command, "const = ;\n"), 2));
    it(`allows when the guard exits 0: ${command}`, () => assert.equal(run(command, "process.exit(0);\n"), 0));
  }
});
