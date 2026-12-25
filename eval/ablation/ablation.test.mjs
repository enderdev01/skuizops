import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { badImports, blindDiff, buildJudgePrompt, claudeArgs, interruption, median, parseAudit, parseJudge, parseTap, pickResultRef, scopeOk, scrubEnv, shuffle, verdict } from "./ablation.mjs";

describe("verdict", () => {
  it("applies the prune rule", () => {
    assert.equal(verdict(7, 5), "keep");
    assert.equal(verdict(6.9, 5), "drop");
    assert.equal(verdict(5, 5), "drop");
    assert.equal(verdict(3, 5), "hurt");
    assert.equal(verdict(3.1, 5), "drop");
  });
  it("takes the median", () => assert.deepEqual([median([3, 1, 2]), median([1, 2, 3, 4]), median([])], [2, 2.5, null]));
});

describe("pickResultRef", () => {
  const r = (ref, date) => ({ ref, sha: ref, date });
  it("takes the newest committer date and skips develop", () => {
    const refs = [r("refs/heads/develop", "2026-01-03T00:00:00Z"), r("refs/heads/fix/a", "2026-01-01T00:00:00Z"), r("refs/heads/feat/b", "2026-01-02T00:00:00+02:00")];
    assert.equal(pickResultRef(refs).ref, "refs/heads/feat/b"); // 01-02T00:00+02:00 is 01-01T22:00Z, after fix/a
  });
  it("returns null without a work branch", () => assert.equal(pickResultRef([r("refs/heads/develop", "2026-01-01T00:00:00Z")]), null));
});

describe("blindDiff", () => {
  it("removes index lines only", () => {
    const d = "diff --git a/x b/x\nindex 1a2b3c4..5d6e7f8 100644\n--- a/x\n+++ b/x\n+index.html\n";
    assert.equal(blindDiff(d), "diff --git a/x b/x\n--- a/x\n+++ b/x\n+index.html\n");
  });
});

describe("scrubEnv", () => {
  it("keeps only the allowlisted basics, so session vars and secrets never reach a run", () => {
    const env = scrubEnv({ HOME: "/h", PATH: "/p", USER: "u", TMPDIR: "/t", LANG: "en", LC_ALL: "C", CLAUDECODE: "1", CLAUDE_PROJECT_DIR: "x", CODEX_HOME: "c", SKUIZOPS_LANG: "en", ANTHROPIC_API_KEY: "k", OPENAI_API_KEY: "o", SSH_AUTH_SOCK: "s" });
    assert.deepEqual(Object.keys(env).sort(), ["HOME", "LANG", "LC_ALL", "PATH", "TMPDIR", "USER"]);
  });
  it("puts the prompt after --", () => {
    const a = claudeArgs({ model: "sonnet", pluginDir: "/pl", prompt: "do it" });
    assert.deepEqual(a.slice(-2), ["--", "do it"]);
    assert.equal(a[a.indexOf("--plugin-dir") + 1], "/pl");
  });
});

describe("interruption", () => {
  const success = (result) => JSON.stringify({ type: "result", subtype: "success", is_error: false, result });
  it("recognizes a quota notice even when the CLI reports success", () => {
    assert.equal(interruption(success("You've hit your 5-hour limit · resets 3:50pm (America/Lima)")), "quota reached");
    assert.equal(interruption(success("Fixed handling of You've hit your 5-hour limit")), null);
  });
  it("rejects missing, truncated and failed results", () => {
    assert.equal(interruption(), "missing result");
    assert.equal(interruption('{"type":"assistant"}'), "missing result");
    assert.equal(interruption('{"type":'), "invalid result");
    assert.equal(interruption('{"type":"result","is_error":true}'), "model error");
  });
});

describe("parseAudit", () => {
  const root = "/r";
  const tool = (name, input, parent) => JSON.stringify({ type: "assistant", parent_tool_use_id: parent ?? null, message: { content: [{ type: "tool_use", name, input }] } });
  const lines = [
    JSON.stringify({ type: "system", subtype: "init", agents: ["a"], skills: ["s"], slash_commands: [], plugins: [], mcp_servers: [], model: "m", cwd: "/r/runs/t1-A1" }),
    tool("Read", { file_path: "/r/runs/t1-A1/AGENTS.md" }),
    tool("Read", { file_path: "/r/runs/t1-A1/plugins/skuizops/scripts/check.mjs" }),
    tool("Glob", { path: "plugins/skuizops/skills", pattern: "**/SKILL.md" }, "toolu_1"),
    tool("Bash", { command: "cat .claude/verification/features/README.md && ls /tmp/x /Users/anthonirivera/DEV/factory-marketplace/plugins" }),
    tool("Skill", { skill: "push-up-the-ladder" }),
    tool("Agent", { subagent_type: "mango" }),
    "not json",
    JSON.stringify({ type: "result", total_cost_usd: 1.5, duration_ms: 1000, num_turns: 7, is_error: false }),
  ];
  const a = parseAudit(lines, { run: "t1-A1", root, home: "/home/u" });
  it("records what was loaded and the result", () => {
    assert.equal(a.loaded.model, "m");
    assert.deepEqual([a.costUsd, a.durationMs, a.numTurns, a.isError], [1.5, 1000, 7, false]);
    assert.deepEqual(a.toolCounts, { Read: 2, Glob: 1, Bash: 1, Skill: 1, Agent: 1 });
  });
  it("lists text files, skills and agents", () => {
    assert.deepEqual(a.textFilesOpened, [".claude/verification/features/README.md", "AGENTS.md", "plugins/skuizops/skills"]);
    assert.deepEqual([a.skillsInvoked, a.agentsSpawned], [["push-up-the-ladder"], ["mango"]]);
  });
  it("flags reads outside the run dir and the leak", () => {
    assert.deepEqual(a.outsideReads, ["/Users/anthonirivera/DEV/factory-marketplace/plugins"]);
    assert.equal(a.leak, true);
    assert.equal(parseAudit([tool("Read", { file_path: "/tmp/x" }), tool("Read", { file_path: "/etc/hosts" })], { run: "t1-A1", root }).leak, false);
  });
});

describe("grading helpers", () => {
  it("parses leaf cases from TAP", () => {
    const tap = ["TAP version 13", "# Subtest: d", "    # Subtest: a", "    ok 1 - a", "      ---", "      ...", "    # Subtest: b", "    not ok 2 - b", "not ok 1 - d"].join("\n");
    assert.deepEqual(parseTap(tap, "f"), { "f::d > a": true, "f::d > b": false });
  });
  it("finds non-node imports on added lines", () => {
    const d = "+++ b/plugins/skuizops/scripts/x.mjs\n+import a from \"node:fs\";\n+import b from \"./b.mjs\";\n+import c from \"lodash\";\n+const d = await import(\"fs\");\n+++ b/README.md\n+import z from \"zzz\";\n";
    assert.deepEqual(badImports(d), ["plugins/skuizops/scripts/x.mjs: lodash", "plugins/skuizops/scripts/x.mjs: fs"]);
  });
  it("accepts only the three scripts, their tests and Markdown", () => {
    assert.equal(scopeOk(["plugins/skuizops/scripts/check.mjs", "plugins/skuizops/scripts/install-hooks.test.mjs", "README.md", ".skuizops/plan.md"]), true);
    assert.equal(scopeOk(["plugins/skuizops/scripts/path-guard.mjs"]), false);
    assert.equal(scopeOk([]), true); // PREREG read literally: an empty diff touches nothing out of scope
  });
});

describe("judge helpers", () => {
  it("shuffles deterministically and differently per seed", () => {
    const xs = [..."abcdefghi"];
    assert.deepEqual(shuffle(xs, 1), shuffle(xs, 1));
    assert.notDeepEqual(shuffle(xs, 1), shuffle(xs, 2));
    assert.deepEqual([...shuffle(xs, 1)].sort(), xs);
  });
  it("tolerates a json fence and snaps scores to 0.5 steps", () => {
    const out = parseJudge('Here:\n```json\n[{"id":"abc","correctness":1,"minimality":0.7,"consistency":2,"note":"n"}]\n```');
    assert.deepEqual(out, [{ id: "abc", correctness: 1, minimality: 0.5, consistency: 1, note: "n" }]);
  });
  it("puts every diff under its id", () => {
    const p = buildJudgePrompt("task", "rubric", [{ id: "xyz", diff: "+a" }, { id: "uvw", diff: "" }]);
    assert.match(p, /=== DIFF xyz ===\n\+a/);
    assert.match(p, /=== DIFF uvw ===\n\(empty diff\)/);
  });
});
