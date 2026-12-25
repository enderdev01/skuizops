import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./bash-guard.mjs", import.meta.url));

// Runs the hook with a `git` first in PATH that leaves a mark when it is called.
function guard(input, { inRoots = true } = {}) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "bash-guard-")));
  writeFileSync(join(dir, "git"), `#!/bin/sh\ntouch "${dir}/ran"\nexit 1\n`, { mode: 0o755 });
  const r = spawnSync("node", [script], {
    encoding: "utf8",
    env: { ...process.env, HOME: join(dir, "home"), PATH: `${dir}${delimiter}${process.env.PATH}`, SKUIZOPS_ROOTS: inRoots ? dir : "", CLAUDE_PROJECT_DIR: dir },
    input: JSON.stringify(input),
  });
  return { status: r.status, stderr: r.stderr, git: existsSync(join(dir, "ran")) };
}
const background = { agent_id: "a1", tool_input: { command: "npm run dev", run_in_background: true } };
const publish = { tool_input: { command: "node scripts/publish.mjs o/r" } };

describe("bash-guard", () => {
  it("blocks what each guard blocks, with that guard's message", () => {
    assert.match(guard(publish).stderr, /^skuizops: this script is run by the human only/);
    assert.match(guard(background).stderr, /^Background policy: subagents run commands in the foreground/);
    assert.deepEqual([guard(publish).status, guard(background).status], [2, 2]);
  });
  it("allows any other command without running git", () => {
    assert.deepEqual(guard({ tool_input: { command: "npm test" } }), { status: 0, stderr: "", git: false });
    assert.equal(guard({}).status, 0);
  });
  it("does not act outside the scope roots", () => assert.equal(guard(publish, { inRoots: false }).status, 0));
});
