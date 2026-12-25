import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, relative } from "node:path";
import { changedPaths, changedVerifyPlan, parseVerifyArgs, versionProblem } from "../../../scripts/control.mjs";
import { markerPath, recordState, treeState } from "./verify-gate.mjs";

const repo = new URL("../../../", import.meta.url);

describe("verify --changed plan", () => {
  it("parses paths and rejects an unknown flag", () => {
    assert.deepEqual(parseVerifyArgs(["--changed", "--", "src/a.ts"]), { changed: true, paths: ["src/a.ts"] });
    assert.deepEqual(parseVerifyArgs([]), { changed: false, paths: [] });
    assert.match(parseVerifyArgs(["--changed", "--nope"]).error, /unknown verify flag/);
  });

  it("syntax-checks a script and runs its sibling test", () => {
    const plan = changedVerifyPlan(["plugins/skuizops/scripts/branch-guard.mjs"], (p) => p.includes("branch-guard"));
    assert.deepEqual(plan.map((s) => s.kind), ["syntax", "test"]);
    assert.deepEqual(plan[1].files, ["plugins/skuizops/scripts/branch-guard.test.mjs"]);
  });

  it("skips the syntax check of a deleted script", () => {
    assert.deepEqual(changedVerifyPlan(["plugins/skuizops/scripts/gone.mjs", "plugins/skuizops/scripts/gone.test.mjs"], () => false), []);
  });

  it("runs the agent tests when an agent or skill changes, and ignores a readme", () => {
    const exists = (p) => p.endsWith("lemon-agent.test.mjs") || p.endsWith("orchestration.test.mjs");
    const plan = changedVerifyPlan(["plugins/skuizops/agents/lemon.md", "README.md"], exists);
    assert.deepEqual(plan.map((s) => s.kind), ["test"]);
    assert.ok(plan[0].files.includes("plugins/skuizops/scripts/lemon-agent.test.mjs"));
    assert.ok(plan[0].files.includes("plugins/skuizops/scripts/orchestration.test.mjs"));
  });

  it("validates the marketplace json and the plugin manifest, and nothing for a readme alone", () => {
    assert.deepEqual(changedVerifyPlan([".claude-plugin/marketplace.json"], () => false).map((s) => s.kind), ["validate-marketplace"]);
    const plugin = changedVerifyPlan(["plugins/skuizops/.claude-plugin/plugin.json"], (p) => p.endsWith("hooks-json.test.mjs"));
    assert.deepEqual(plugin.map((s) => s.kind), ["test", "validate-plugin"]);
    assert.deepEqual(changedVerifyPlan(["README.md"], () => false), []);
  });

  it("lists untracked paths and returns null when git cannot", () => {
    const dir = mkdtempSync(join(tmpdir(), "changed-paths-"));
    assert.equal(changedPaths(dir), null);
    const git = (...args) => spawnSync("git", ["-c", "user.email=t@example.com", "-c", "user.name=t", ...args], { cwd: dir });
    git("init", "-q");
    git("commit", "-q", "--allow-empty", "-m", "init");
    writeFileSync(join(dir, "README.md"), "x");
    assert.deepEqual(changedPaths(dir), ["README.md"]);
  });
});

describe("version", () => {
  const project = () => {
    const dir = mkdtempSync(join(tmpdir(), "version-"));
    const git = (...args) => spawnSync("git", ["-c", "user.email=t@example.com", "-c", "user.name=t", ...args], { cwd: dir });
    const write = (file, text) => {
      mkdirSync(dirname(join(dir, file)), { recursive: true });
      writeFileSync(join(dir, file), text);
    };
    const version = (v) => write("plugins/skuizops/.claude-plugin/plugin.json", JSON.stringify({ version: v }));
    const commit = () => (git("add", "."), git("commit", "-q", "-m", "x"));
    git("init", "-q");
    version("1.6.2");
    write("bin/setup.mjs", "a");
    commit();
    git("update-ref", "refs/remotes/origin/develop", "HEAD");
    return { dir, git, write, version, commit };
  };

  it("asks for a higher version when what users install changed, committed or not", () => {
    for (const file of ["bin/setup.mjs", "plugins/skuizops/agents/lemon.md", "package.json"]) {
      const p = project();
      p.write(file, "b");
      assert.match(versionProblem(p.dir), new RegExp(`^${file} changed and the version is 1\\.6\\.2, not higher`));
      p.commit();
      assert.match(versionProblem(p.dir), /not higher than 1\.6\.2 of origin\/develop/);
      p.version("1.6.1");
      assert.ok(versionProblem(p.dir), "a lower version is no bump");
      p.version("1.6.3");
      assert.equal(versionProblem(p.dir), null);
    }
  });
  it("asks for nothing when users get the same", () => {
    const p = project();
    for (const file of ["README.md", "scripts/control.mjs", "bin/setup.test.mjs", "plugins/skuizops/README.md", ".github/workflows/verify.yml"]) p.write(file, "b");
    assert.equal(versionProblem(p.dir), null);
    p.commit();
    assert.equal(versionProblem(p.dir), null);
  });
  it("asks again when develop took that version meanwhile", () => {
    const p = project();
    p.git("switch", "-q", "-c", "feat/x");
    p.write("bin/setup.mjs", "mine");
    p.version("1.6.3");
    p.commit();
    p.git("switch", "-q", "--detach", "origin/develop");
    p.version("1.6.3");
    p.commit();
    p.git("update-ref", "refs/remotes/origin/develop", "HEAD");
    p.git("switch", "-q", "feat/x");
    assert.match(versionProblem(p.dir), /not higher than 1\.6\.3/);
  });
  it("without the ref: an error in CI, nothing in a local clone", () => {
    const { dir } = project();
    assert.match(versionProblem(dir, "v9", { required: true }), /cannot read v9/);
    assert.equal(versionProblem(dir, "v9", { required: false }), null);
  });
});

describe("verify --changed on this repo", { concurrency: false }, () => {
  const root = repo.pathname;
  const run = (...args) => spawnSync(process.execPath, ["scripts/control.mjs", ...args], { cwd: root, encoding: "utf8" });

  it("a readme has no checks and does not record the tree", () => {
    const marker = markerPath(root);
    const before = marker && existsSync(marker) ? readFileSync(marker, "utf8") : null;
    const r = run("verify", "--changed", "README.md");
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /no checks for these paths/);
    const after = marker && existsSync(marker) ? readFileSync(marker, "utf8") : null;
    assert.equal(after, before);
  });

  it("parses independent modules without executing them and reports every bad file", () => {
    const dir = mkdtempSync(join(tmpdir(), "syntax-"));
    try {
      const files = ["a.mjs", "b.mjs"].map((name) => join(dir, name));
      for (const file of files) writeFileSync(file, '#!/usr/bin/env node\nexport const x = await import("./missing.mjs");');
      const paths = files.map((file) => relative(root, file));
      const valid = run("verify", "--changed", ...paths);
      assert.equal(valid.status, 0, valid.stdout);
      for (const file of files) writeFileSync(file, "export const = ;");
      const invalid = run("verify", "--json", "--changed", ...paths);
      assert.equal(invalid.status, 1);
      const output = JSON.parse(invalid.stdout).steps[0].output;
      for (const file of files) assert.ok(output.includes(file), output);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("uses the real module format for symlinks", () => {
    const dir = mkdtempSync(join(tmpdir(), "syntax-link-"));
    try {
      const link = join(dir, "link.mjs");
      writeFileSync(join(dir, "target.cjs"), "export default 1;");
      symlinkSync("target.cjs", link);
      const result = run("verify", "--changed", relative(root, link));
      assert.equal(result.status, 1, result.stdout);
      assert.match(result.stdout, /target.cjs/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("an unknown flag fails", () => {
    const r = run("verify", "--changed", "--nope");
    assert.equal(r.status, 1);
    assert.match(r.stdout, /unknown verify flag/);
  });

  it("a full verify skips when the marker already matches the tree", () => {
    const state = treeState(root);
    assert.ok(state, "this checkout has a HEAD");
    const marker = markerPath(root);
    const previous = existsSync(marker) ? readFileSync(marker, "utf8") : null;
    recordState(root, state);
    try {
      const r = run("verify");
      assert.equal(r.status, 0, r.stderr);
      assert.match(r.stdout, /tree already verified, skipped/);
    } finally {
      if (previous === null) rmSync(marker, { force: true });
      else writeFileSync(marker, previous);
    }
  });
});
