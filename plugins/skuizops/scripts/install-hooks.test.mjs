// `install-hooks.mjs` is what the human-only /skuizops:install-hooks command runs.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { accessSync, constants, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { commitHint, HOOK_PATHS, installHooks, pendingSetup } from "./install-hooks.mjs";

const scripts = fileURLToPath(new URL(".", import.meta.url));
const script = join(scripts, "install-hooks.mjs");
const templates = join(scripts, "..", "templates", "githooks");
const repo = () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), "install-hooks-")));
  execFileSync("git", ["init", "-q", dir]);
  return dir;
};
const hooksPath = (dir) => execFileSync("git", ["-C", dir, "config", "core.hooksPath"], { encoding: "utf8" }).trim();

describe("installHooks", () => {
  it("installs executable hooks, identical guards and the hooks path", () => {
    const dir = repo();
    const { root } = installHooks(dir);
    assert.equal(root, dir);
    for (const name of readdirSync(templates)) {
      accessSync(join(dir, ".githooks", name), constants.X_OK);
      assert.equal(readFileSync(join(dir, ".githooks", name), "utf8"), readFileSync(join(templates, name), "utf8"));
    }
    for (const name of ["branch-guard.mjs", "scope.mjs", "attribution-guard.mjs"]) {
      assert.equal(readFileSync(join(dir, "scripts", "guard", name), "utf8"), readFileSync(join(scripts, name), "utf8"));
    }
    assert.equal(hooksPath(dir), ".githooks");
  });

  const manifest = (dir) => JSON.parse(readFileSync(join(dir, ".githooks", ".skuizops.json"), "utf8"));
  const backupsOf = (dir) => readdirSync(join(dir, ".githooks")).filter((f) => f.includes(".local-"));

  it("writes a manifest on a fresh install", () => {
    const dir = repo();
    installHooks(dir);
    const m = manifest(dir);
    assert.equal(m.version, JSON.parse(readFileSync(join(scripts, "..", ".claude-plugin", "plugin.json"), "utf8")).version);
    assert.equal(m.files[".githooks/pre-commit"], createHash("sha256").update(readFileSync(join(templates, "pre-commit"))).digest("hex"));
    assert.ok(m.files["scripts/guard/scope.mjs"]);
  });

  it("re-running reports up to date and makes no backup", () => {
    const dir = repo();
    installHooks(dir);
    const { actions, backups } = installHooks(dir);
    assert.deepEqual(backups, []);
    assert.ok(actions.includes(".githooks/pre-commit is up to date"));
    assert.deepEqual(backupsOf(dir), []);
  });

  it("backs up an edited file, then replaces it, and keeps other files", () => {
    const dir = repo();
    installHooks(dir);
    writeFileSync(join(dir, ".githooks", "pre-commit"), "my edit");
    writeFileSync(join(dir, ".githooks", "mine"), "keep");
    const { backups, actions } = installHooks(dir);
    assert.equal(backups.length, 1);
    assert.match(backups[0], /pre-commit\.local-\d{8}-\d{6}$/);
    assert.equal(readFileSync(backups[0], "utf8"), "my edit");
    assert.ok(actions.some((a) => a.startsWith("Backed up your edits of .githooks/pre-commit")));
    assert.equal(readFileSync(join(dir, ".githooks", "pre-commit"), "utf8"), readFileSync(join(templates, "pre-commit"), "utf8"));
    assert.equal(readFileSync(join(dir, ".githooks", "mine"), "utf8"), "keep");
  });

  it("overwrites without a backup a file still matching the manifest", () => {
    const dir = repo();
    installHooks(dir);
    // Pretend an older plugin wrote "stale" and recorded it.
    writeFileSync(join(dir, ".githooks", "pre-commit"), "stale");
    const m = manifest(dir);
    m.files[".githooks/pre-commit"] = createHash("sha256").update("stale").digest("hex");
    writeFileSync(join(dir, ".githooks", ".skuizops.json"), JSON.stringify(m));
    const { backups, actions } = installHooks(dir);
    assert.deepEqual(backups, []);
    assert.ok(actions.includes("Updated .githooks/pre-commit"));
    assert.equal(readFileSync(join(dir, ".githooks", "pre-commit"), "utf8"), readFileSync(join(templates, "pre-commit"), "utf8"));
  });

  it("refuses to downgrade hooks installed by a newer plugin, writing nothing", () => {
    const dir = repo();
    installHooks(dir);
    const guardFile = join(dir, "scripts", "guard", "branch-guard.mjs");
    const manifestFile = join(dir, ".githooks", ".skuizops.json");
    writeFileSync(guardFile, "newer guard");
    const m = manifest(dir);
    m.version = "999.0.0";
    m.files["scripts/guard/branch-guard.mjs"] = createHash("sha256").update("newer guard").digest("hex");
    writeFileSync(manifestFile, JSON.stringify(m));
    const before = readFileSync(manifestFile, "utf8");
    assert.throws(() => installHooks(dir), /newer/);
    assert.equal(readFileSync(guardFile, "utf8"), "newer guard");
    assert.equal(readFileSync(manifestFile, "utf8"), before);
    assert.deepEqual(backupsOf(dir), []);
    assert.deepEqual(readdirSync(join(dir, "scripts", "guard")).filter((f) => f.includes(".local-")), []);
  });

  it("reports a previous, different hooks path", () => {
    const dir = repo();
    execFileSync("git", ["-C", dir, "config", "core.hooksPath", ".husky"]);
    assert.ok(installHooks(dir).actions.some((a) => a.includes(".husky")));
    assert.equal(hooksPath(dir), ".githooks");
  });

  it("resolves the git top-level from a subdirectory", () => {
    const dir = repo();
    mkdirSync(join(dir, "sub"));
    assert.equal(installHooks(join(dir, "sub")).root, dir);
  });

  it("rejects a directory outside a git repository", () => {
    assert.throws(() => installHooks(realpathSync(mkdtempSync(join(tmpdir(), "no-git-")))), /not inside a git repository/);
  });
});

describe("install-hooks.mjs entry point", () => {
  it("installs in the directory argument and prints the root", () => {
    const dir = repo();
    const r = spawnSync("node", [script, dir], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(r.stdout.includes(`Hooks installed in: ${dir}`));
  });

  // Pastes the hint in a shell, as the human does, and returns the files of the new commit.
  const paste = (dir, hint, cwd = dir) => {
    const r = spawnSync("sh", ["-c", hint.trim().split("\n").at(-1).replace(/^Commit the setup on a work branch: /, "")], { cwd, encoding: "utf8" });
    assert.equal(r.status, 0, `${hint}\n${r.stderr}`);
    return execFileSync("git", ["-C", dir, "-c", "core.quotePath=false", "show", "--name-only", "--format=", "HEAD"], { encoding: "utf8" }).trim().split("\n");
  };
  const project = (...files) => {
    const dir = repo();
    for (const [key, value] of [["user.name", "t"], ["user.email", "t@t"]]) execFileSync("git", ["-C", dir, "config", key, value]);
    for (const file of files) {
      mkdirSync(join(dir, file, ".."), { recursive: true });
      writeFileSync(join(dir, file), "{}");
    }
    execFileSync("git", ["-C", dir, "add", "."]);
    execFileSync("git", ["-C", dir, "commit", "-q", "--allow-empty", "-m", "x"]);
    return dir;
  };
  const branchOf = (dir) => execFileSync("git", ["-C", dir, "branch", "--show-current"], { encoding: "utf8" }).trim();

  it("prints a commit command that works from a subfolder, and stays quiet once committed", () => {
    const dir = project("packages/app/x");
    const cwd = join(dir, "packages", "app");
    const files = paste(dir, spawnSync("node", [script], { cwd, encoding: "utf8" }).stdout, cwd);
    assert.ok(files.includes(".githooks/pre-commit") && files.includes("scripts/guard/scope.mjs"), files.join());
    assert.equal(branchOf(dir), "feat/skuizops-setup");
    assert.ok(!spawnSync("node", [script, dir], { encoding: "utf8" }).stdout.includes("Commit the setup"));
  });

  it("commits a tracked, modified file and names a shell or git would change", () => {
    const paths = [".claude/settings.json", "diseño/.claude/settings.json", "my app/x", "a$b/x", "it's/x"];
    const dir = project(...paths);
    for (const p of paths) writeFileSync(join(dir, p), "changed");
    assert.deepEqual(paste(dir, commitHint(dir, paths, dir)).sort(), [...paths].sort());
  });

  it("stays on a feat/ branch, and picks another name when the setup branch exists", () => {
    const dir = project("x");
    execFileSync("git", ["-C", dir, "branch", "feat/skuizops-setup"]);
    installHooks(dir);
    paste(dir, commitHint(dir, HOOK_PATHS, dir));
    assert.match(branchOf(dir), /^feat\/skuizops-setup-\d{8}-\d{6}$/);
    writeFileSync(join(dir, "x"), "changed");
    assert.ok(!commitHint(dir, ["x"], dir).includes("git switch"));
  });

  it("leaves what the user has staged outside the setup folders staged", () => {
    const dir = project("scripts/guard/scope.mjs", "mine.txt");
    for (const file of ["scripts/guard/scope.mjs", "scripts/guard/new.mjs", "mine.txt"]) writeFileSync(join(dir, file), "changed");
    execFileSync("git", ["-C", dir, "add", "mine.txt"]);
    assert.deepEqual(paste(dir, commitHint(dir, HOOK_PATHS, dir)).sort(), ["scripts/guard/new.mjs", "scripts/guard/scope.mjs"]);
    assert.equal(execFileSync("git", ["-C", dir, "status", "--porcelain"], { encoding: "utf8" }), "M  mine.txt\n");
  });

  it("leaves the backups of the user's edits out of the commit", () => {
    const dir = project("x");
    installHooks(dir);
    writeFileSync(join(dir, ".githooks", "pre-commit"), "my edit");
    const { backups } = installHooks(dir);
    assert.equal(backups.length, 1);
    const files = paste(dir, commitHint(dir, HOOK_PATHS, dir));
    assert.ok(files.includes(".githooks/pre-commit") && !files.some((f) => f.includes(".local-")), files.join());
    assert.equal(commitHint(dir, HOOK_PATHS, dir), "");
  });

  it("asks git for the status once, however many paths there are", () => {
    // Decomposed as macOS can report a folder, and a staged rename: git prints both in another form than the path we pass.
    const paths = ["disen\u0303o/x", "b/new", ".githooks", "clean"];
    const dir = project("disen\u0303o/x", "b/old", "clean");
    writeFileSync(join(dir, paths[0]), "changed");
    execFileSync("git", ["-C", dir, "mv", "b/old", "b/new"]);
    const trace = join(realpathSync(mkdtempSync(join(tmpdir(), "git-trace-"))), "log");
    process.env.GIT_TRACE = trace;
    try {
      assert.deepEqual(pendingSetup(dir, paths).specs, paths.slice(0, 2));
    } finally {
      delete process.env.GIT_TRACE;
    }
    assert.equal(readFileSync(trace, "utf8").match(/built-in: git status/g).length, 1);
  });

  it("exits non-zero with a message outside a git repository", () => {
    const r = spawnSync("node", [script, realpathSync(mkdtempSync(join(tmpdir(), "no-git-")))], { encoding: "utf8" });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /not inside a git repository/);
  });
});
