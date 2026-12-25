import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./check-file.mjs", import.meta.url));

// A project whose local eslint is a shell script, edited through the hook. `trusted` lists it in the trust file.
function edit(eslint, { trusted = true, name = "a.mjs", mode = 0o755 } = {}) {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "check-file-")));
  const project = join(home, "my app");
  mkdirSync(join(project, "node_modules", ".bin"), { recursive: true });
  if (eslint) writeFileSync(join(project, "node_modules", ".bin", "eslint"), `#!/bin/sh\n${eslint}\n`);
  if (eslint) chmodSync(join(project, "node_modules", ".bin", "eslint"), mode);
  writeFileSync(join(project, "node_modules", ".bin", "mytool"), "#!/bin/sh\necho from-bin\n", { mode: 0o755 });
  mkdirSync(join(home, ".config", "skuizops"), { recursive: true });
  if (trusted) writeFileSync(join(home, ".config", "skuizops", "trusted-projects"), `${project}\n`);
  const file = join(project, name);
  return spawnSync("node", [script], {
    encoding: "utf8",
    env: { ...process.env, HOME: home, SKUIZOPS_ROOTS: home, CLAUDE_PROJECT_DIR: project },
    input: JSON.stringify({ tool_input: { file_path: file } }),
  });
}

describe("check-file", () => {
  it("sends the lint errors of the project's own eslint back to the agent", () => {
    const r = edit('echo "args: $*"; echo "cwd: $(pwd)"; exit 1');
    assert.equal(r.status, 2);
    assert.match(r.stderr, /args: --no-warn-ignored .*my app\/a\.mjs\ncwd: .*my app\n/);
  });
  it("lets eslint find the project's other tools in PATH", () => assert.match(edit("mytool; exit 1").stderr, /from-bin/));
  it("says why when eslint cannot start", () => {
    const r = edit("exit 0", { mode: 0o644 });
    assert.equal(r.status, 2);
    assert.match(r.stderr, /EACCES/);
  });
  it("passes when eslint passes", () => assert.equal(edit("exit 0").status, 0));
  it("runs nothing in an untrusted project, without eslint or for another file type", () => {
    assert.equal(edit("exit 1", { trusted: false }).status, 0);
    assert.equal(edit(null).status, 0);
    assert.equal(edit("exit 1", { name: "a.md" }).status, 0);
  });
});
