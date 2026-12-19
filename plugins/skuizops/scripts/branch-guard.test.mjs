import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { commitViolation, isProtected, pushViolation } from "./branch-guard.mjs";

const guard = join(dirname(fileURLToPath(import.meta.url)), "branch-guard.mjs");
const repoOn = (branch) => {
  const repo = mkdtempSync(join(tmpdir(), "guard-repo-"));
  spawnSync("git", ["init", "-q", "-b", branch], { cwd: repo });
  return repo;
};

describe("isProtected", () => {
  for (const ref of ["develop", "desarrollo", "desa", "main", "master", "production", "prod", "test", "release", "release/1.2", "refs/heads/main", "MAIN"]) {
    it(`protects ${ref}`, () => assert.equal(isProtected(ref), true));
  }
  for (const ref of ["feat/login", "feat/main-menu", "testing", "maintenance"]) {
    it(`does not protect ${ref}`, () => assert.equal(isProtected(ref), false));
  }
});

describe("commitViolation", () => {
  it("allows feat/ branches", () => assert.equal(commitViolation("feat/login"), null));
  it("blocks protected branches", () => assert.match(commitViolation("main"), /protected/));
  for (const branch of ["fix/null-total", "hotfix/prod-crash"]) {
    it(`allows ${branch}`, () => assert.equal(commitViolation(branch), null));
  }
  it("blocks other prefixes", () => assert.match(commitViolation("chore/deps"), /not a feat\//));
  it("blocks detached HEAD", () => assert.match(commitViolation(null), /detached/));
});

describe("pushViolation", () => {
  it("allows feat/ targets", () => assert.equal(pushViolation("refs/heads/feat/login"), null));
  it("allows fix/ and hotfix/ targets", () => {
    assert.equal(pushViolation("refs/heads/fix/bug"), null);
    assert.equal(pushViolation("refs/heads/hotfix/urgent"), null);
  });
  it("blocks protected targets", () => assert.match(pushViolation("refs/heads/develop"), /protected/));
});

describe("git hook entry points", () => {
  it("pre-commit blocks a commit on main, through a symlinked path too", () => {
    const base = mkdtempSync(join(tmpdir(), "guard-link-"));
    symlinkSync(dirname(guard), join(base, "link"));
    const r = spawnSync("node", [join(base, "link", "branch-guard.mjs"), "pre-commit"], { cwd: repoOn("main"), input: "", encoding: "utf8" });
    assert.equal(r.status, 2, r.stderr);
  });
  it("pre-commit allows a feat/ branch", () => {
    const r = spawnSync("node", [guard, "pre-commit"], { cwd: repoOn("feat/x"), input: "", encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
  });
  it("pre-push blocks a protected remote ref and allows a feat/ one", () => {
    const line = (ref) => `refs/heads/feat/x 1111 ${ref} 0000\n`;
    assert.equal(spawnSync("node", [guard, "pre-push"], { input: line("refs/heads/main"), encoding: "utf8" }).status, 2);
    assert.equal(spawnSync("node", [guard, "pre-push"], { input: line("refs/heads/feat/x"), encoding: "utf8" }).status, 0);
  });
  it("rejects the removed claude mode", () => {
    const r = spawnSync("node", [guard, "claude"], { input: "{}", encoding: "utf8" });
    assert.equal(r.status, 2);
    assert.match(r.stderr, /unknown mode/);
  });
});
