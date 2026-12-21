// `check.mjs` is what the read-only /skuizops:check command and the SessionStart notice run.
import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { appendFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { check, format, notice } from "./check.mjs";
import { DENY } from "./deny-rules.mjs";
import { installHooks } from "./install-hooks.mjs";
import { trust } from "./trust.mjs";

const script = fileURLToPath(new URL("./check.mjs", import.meta.url));
const { version } = JSON.parse(readFileSync(new URL("../.claude-plugin/plugin.json", import.meta.url), "utf8"));

// A project under <home>/DEV with everything configured, plus the user's plugin data.
function sandbox() {
  const home = realpathSync(mkdtempSync(join(tmpdir(), "check-")));
  const project = join(home, "DEV", "app");
  const env = { HOME: home };
  mkdirSync(join(project, ".claude", "verification"), { recursive: true });
  mkdirSync(join(home, ".claude", "plugins"), { recursive: true });
  spawnSync("git", ["init", "-q", project]);
  installHooks(project, env);
  trust(project, env);
  writeFileSync(join(project, ".claude", "settings.json"), JSON.stringify({ agent: "skuizops:lemon", permissions: { deny: DENY } }));
  writeFileSync(join(home, ".claude", "plugins", "installed_plugins.json"), JSON.stringify({ plugins: { "skuizops@juicebar": [{ scope: "user", version }] } }));
  const userSettings = (extra = {}) => writeFileSync(join(home, ".claude", "settings.json"), JSON.stringify({ enabledPlugins: { "skuizops@juicebar": true }, ...extra }));
  userSettings();
  const rows = () => check({ project, home, env });
  const row = (name) => rows().find((r) => r.name === name);
  const setAgent = (agent) => writeFileSync(join(project, ".claude", "settings.json"), JSON.stringify({ agent, permissions: { deny: DENY } }));
  return { home, project, env, rows, row, setAgent, userSettings };
}

// Every file under dir with its content, to prove nothing changed.
function snapshot(dir) {
  const out = {};
  for (const entry of readdirSync(dir, { recursive: true })) {
    const file = join(dir, entry);
    out[entry] = statSync(file).isFile() ? readFileSync(file, "utf8") : null;
  }
  return out;
}

describe("check: the layers Claude Code enforces", () => {
  it("fails when skuizops deny rules are missing, and names how many", () => {
    const s = sandbox();
    writeFileSync(join(s.project, ".claude", "settings.json"), JSON.stringify({ agent: "skuizops:lemon", permissions: { deny: DENY.slice(2) } }));
    assert.equal(s.row("deny rules").status, "fail");
    assert.match(s.row("deny rules").text, new RegExp(`^2 of ${DENY.length} missing`));
  });
  it("fails an autoMode list without $defaults and passes one with it", () => {
    const s = sandbox();
    assert.equal(s.row("auto mode defaults").status, "ok");
    s.userSettings({ autoMode: { environment: ["Trusted: acme/web"], soft_deny: ["$defaults"] } });
    assert.equal(s.row("auto mode defaults").status, "fail");
    assert.match(s.row("auto mode defaults").text, /autoMode\.environment/);
    s.userSettings({ autoMode: { environment: ["$defaults", "Trusted: acme/web"] } });
    assert.equal(s.row("auto mode defaults").status, "ok");
  });
  it("reports the sandbox and the CI workflow as information", () => {
    const s = sandbox();
    assert.deepEqual([s.row("sandbox").status, s.row("sandbox").text.startsWith("off")], ["info", true]);
    s.userSettings({ sandbox: { enabled: true } });
    assert.equal(s.row("sandbox").text, "on");
    assert.equal(s.row("CI verify").status, "info");
    mkdirSync(join(s.project, ".github", "workflows"), { recursive: true });
    writeFileSync(join(s.project, ".github", "workflows", "verify.yml"), "jobs:\n  verify:\n    steps:\n      - run: node scripts/control.mjs verify\n");
    assert.deepEqual(s.row("CI verify"), { status: "ok", name: "CI verify", text: ".github/workflows/verify.yml" });
  });
  it("leaves the Claude-only rows out for Codex", () => {
    const s = sandbox();
    const names = check({ project: s.project, home: s.home, env: s.env, host: "codex" }).map((r) => r.name);
    for (const name of ["deny rules", "auto mode defaults", "sandbox"]) assert.ok(!names.includes(name), name);
  });
});

describe("check", () => {
  it("passes a well-configured project", () => {
    const s = sandbox();
    assert.deepEqual(s.rows().filter((r) => r.status === "fail"), []);
    assert.match(format(s.row("plugin")), /^ok   plugin \(v\d/);
    assert.equal(format(s.row("effective language")).startsWith("info effective language: "), true);
    const run = spawnSync("node", [script], { env: { ...process.env, HOME: s.home, CLAUDE_PROJECT_DIR: s.project }, encoding: "utf8" });
    assert.equal(run.status, 0, run.stdout);
  });

  it("checks a session opened in a subfolder against the repo root, and the agent against the subfolder", () => {
    const s = sandbox();
    assert.equal(s.row("project root"), undefined);
    const sub = join(s.project, "Game");
    mkdirSync(sub);
    const rows = () => check({ project: s.project, session: sub, home: s.home, env: s.env });
    const row = (name) => rows().find((r) => r.name === name);
    assert.equal(row("project root").status, "info");
    for (const name of ["git hooks", "project guards", "trusted project"]) assert.equal(row(name).status, "ok", name);
    const agent = row("default agent");
    assert.equal(agent.status, "fail");
    assert.ok(agent.text.includes(`${sub}/.claude/settings.json`));
    mkdirSync(join(sub, ".claude"));
    writeFileSync(join(sub, ".claude", "settings.json"), JSON.stringify({ agent: "skuizops:lemon" }));
    assert.equal(row("default agent").status, "ok");
    rmSync(join(sub, ".claude"), { recursive: true });
    const run = (...args) => spawnSync("node", [script, ...args], { env: { ...process.env, HOME: s.home, CLAUDE_PROJECT_DIR: sub }, encoding: "utf8" });
    assert.equal(run().status, 1);
    const report = run("report");
    assert.equal(report.status, 0);
    assert.match(report.stdout, /^info project root/m);
    assert.match(report.stdout, /^ok   trusted project/m);
    assert.match(report.stdout, /^FAIL default agent/m);
  });

  it("fails the old default agent with the fix and lists it as a leftover", () => {
    const s = sandbox();
    s.setAgent("dev-factory:lemon");
    assert.match(format(s.row("default agent")), /^FAIL default agent {2}->  .*set "agent": "skuizops:lemon" in \.claude\/settings\.json/);
    assert.match(s.row("old-name leftovers").text, /dev-factory:lemon/);
    const run = spawnSync("node", [script], { env: { ...process.env, HOME: s.home, CLAUDE_PROJECT_DIR: s.project }, encoding: "utf8" });
    assert.equal(run.status, 1);
  });

  it("fails a missing agent, an unknown skuizops agent and invalid JSON", () => {
    const s = sandbox();
    writeFileSync(join(s.project, ".claude", "settings.json"), "{}");
    assert.equal(s.row("default agent").status, "fail");
    s.setAgent("skuizops:nope");
    assert.equal(s.row("default agent").status, "fail");
    writeFileSync(join(s.project, ".claude", "settings.json"), "{ nope");
    assert.equal(s.row("default agent").status, "fail");
  });

  it("informs instead of failing when the project opts out of a default agent", () => {
    const s = sandbox();
    const settings = (env) => writeFileSync(join(s.project, ".claude", "settings.json"), JSON.stringify({ env, permissions: { deny: DENY } }));
    settings({ SKUIZOPS_DEFAULT_AGENT: "none" });
    assert.equal(format(s.row("default agent")), "info default agent: none, by choice (env.SKUIZOPS_DEFAULT_AGENT)");
    assert.equal(notice(s.rows()), "");
    settings({ SKUIZOPS_DEFAULT_AGENT: "off" });
    assert.match(format(s.row("default agent")), /^FAIL default agent .*SKUIZOPS_DEFAULT_AGENT to "none"/);
  });

  it("fails the start time only when env, an agent and ponytail meet, and names the file with env", () => {
    const s = sandbox();
    const settings = (file, extra) => writeFileSync(join(s.project, ".claude", file), JSON.stringify(extra));
    const lemon = { agent: "skuizops:lemon", permissions: { deny: DENY } };
    const ponytail = (on) => s.userSettings({ enabledPlugins: { "skuizops@juicebar": true, "ponytail@ponytail": on } });
    ponytail(true);
    assert.equal(s.row("start time"), undefined);
    settings("settings.json", { ...lemon, env: { A: "1" } });
    assert.equal(s.row("start time").status, "fail");
    assert.match(s.row("start time").text, /"env" in \.claude\/settings\.json .*npx github:enderdev01\/skuizops, which fixes it/);
    ponytail(false);
    assert.equal(s.row("start time"), undefined);
    ponytail(true);
    settings("settings.json", { permissions: { deny: DENY }, env: { A: "1" } });
    assert.equal(s.row("start time"), undefined);
    settings("settings.json", lemon);
    settings("settings.local.json", { env: { A: "1" } });
    assert.match(s.row("start time").text, /"env" in \.claude\/settings\.local\.json /);
  });

  it("only informs about the user's own agent", () => {
    const s = sandbox();
    s.setAgent("mine");
    assert.equal(s.row("default agent").status, "info");
    assert.equal(s.row("old-name leftovers").status, "ok");
  });

  it("fails git hooks when a hook was edited", () => {
    const s = sandbox();
    appendFileSync(join(s.project, ".githooks", "pre-commit"), "# edited\n");
    assert.match(s.row("git hooks").text, /\/skuizops:install-hooks .*pre-commit was edited/);
  });

  it("fails git hooks as outdated when the hook differs from the plugin's but matches the manifest", () => {
    const s = sandbox();
    const manifest = join(s.project, ".githooks", ".skuizops.json");
    const content = "#!/bin/sh\n# older\n";
    writeFileSync(join(s.project, ".githooks", "pre-commit"), content);
    const m = JSON.parse(readFileSync(manifest, "utf8"));
    m.files[".githooks/pre-commit"] = createHash("sha256").update(content).digest("hex");
    writeFileSync(manifest, JSON.stringify(m));
    const r = s.row("git hooks");
    assert.equal(r.status, "fail");
    assert.match(r.text, /\/skuizops:install-hooks .*pre-commit is outdated/);
  });

  it("tells to update the plugin, not to reinstall hooks, when the manifest is newer than the plugin", () => {
    const s = sandbox();
    const manifest = join(s.project, ".githooks", ".skuizops.json");
    const content = "#!/bin/sh\n# newer\n";
    writeFileSync(join(s.project, ".githooks", "pre-commit"), content);
    writeFileSync(join(s.project, "scripts", "guard", "branch-guard.mjs"), content);
    const m = JSON.parse(readFileSync(manifest, "utf8"));
    m.version = "999.0.0";
    m.files[".githooks/pre-commit"] = createHash("sha256").update(content).digest("hex");
    m.files["scripts/guard/branch-guard.mjs"] = createHash("sha256").update(content).digest("hex");
    writeFileSync(manifest, JSON.stringify(m));
    for (const name of ["git hooks", "project guards"]) {
      const r = s.row(name);
      assert.equal(r.status, "fail", name);
      assert.match(r.text, /claude plugin update skuizops@juicebar/);
      assert.match(r.text, /v999\.0\.0/);
      assert.doesNotMatch(r.text, /install-hooks/);
      assert.doesNotMatch(r.text, /outdated/);
    }
  });

  it("the installer's check fails a plugin older than the installer, in this project and not in another", () => {
    const s = sandbox();
    const install = (...entries) => writeFileSync(join(s.home, ".claude", "plugins", "installed_plugins.json"), JSON.stringify({ plugins: { "skuizops@juicebar": entries } }));
    const row = () => check({ project: s.project, home: s.home, env: { HOME: s.home }, latest: "2.0.0" }).find((r) => r.name === "plugin");
    const [here, elsewhere] = [{ scope: "project", projectPath: s.project }, { scope: "project", projectPath: "/elsewhere" }];
    install({ ...elsewhere, version: "2.0.0" }, { ...here, version: "1.4.1" });
    assert.match(row().text, /v1\.4\.1 is installed here, v2\.0\.0 is out/);
    install({ ...elsewhere, version: "1.4.1" }, { ...here, version: "2.0.0" });
    assert.equal(row().status, "ok");
  });

  it("accepts identical hooks installed by another plugin version, and shows one plugin version", () => {
    const s = sandbox();
    const manifest = join(s.project, ".githooks", ".skuizops.json");
    writeFileSync(manifest, JSON.stringify({ ...JSON.parse(readFileSync(manifest, "utf8")), version: "0.0.1" }));
    writeFileSync(join(s.home, ".claude", "plugins", "installed_plugins.json"), JSON.stringify({ plugins: { "skuizops@juicebar": [{ scope: "user", version: "0.0.1" }] } }));
    const hooks = s.row("git hooks");
    assert.equal(hooks.status, "ok");
    assert.equal(format(hooks), `ok   git hooks (installed by v0.0.1, identical to v${version})`);
    assert.equal(format(s.row("plugin")), `ok   plugin (v${version})`);
    assert.equal(s.row("project guards").status, "ok");
    assert.equal(notice(s.rows()), "");
  });

  it("fails project guards when a copy was edited", () => {
    const s = sandbox();
    appendFileSync(join(s.project, "scripts", "guard", "branch-guard.mjs"), "// edited\n");
    assert.equal(s.row("project guards").status, "fail");
    assert.equal(s.row("git hooks").status, "ok");
  });

  it("lists .githooks/.dev-factory.json as a leftover", () => {
    const s = sandbox();
    writeFileSync(join(s.project, ".githooks", ".dev-factory.json"), "{}");
    assert.match(s.row("old-name leftovers").text, /\.githooks\/\.dev-factory\.json/);
  });

  it("lists the old env keys and user files as leftovers", () => {
    const s = sandbox();
    writeFileSync(join(s.project, ".claude", "settings.json"), JSON.stringify({ agent: "skuizops:lemon", env: { DEV_FACTORY_LANG: "en" } }));
    mkdirSync(join(s.home, ".config", "dev-factory"), { recursive: true });
    const text = s.row("old-name leftovers").text;
    assert.match(text, /env\.DEV_FACTORY_LANG/);
    assert.match(text, /\.config\/dev-factory/);
  });

  it("fails an untrusted project and a plugin that is not installed", () => {
    const s = sandbox();
    writeFileSync(join(s.home, ".config", "skuizops", "trusted-projects"), "");
    writeFileSync(join(s.home, ".claude", "plugins", "installed_plugins.json"), "{}");
    assert.equal(s.row("trusted project").text, "/skuizops:trust");
    assert.match(s.row("plugin").text, /npx github:enderdev01\/skuizops/);
  });

  it("reports FAIL for hooks outside a git repository and without a control script", () => {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), "check-bare-")));
    const rows = check({ project: dir, home: dir, env: { HOME: dir } });
    assert.equal(rows.find((r) => r.name === "git hooks").status, "fail");
    assert.equal(rows.find((r) => r.name === "verification map").status, "info");
  });

  it("shows the language and the verification map", () => {
    const s = sandbox();
    assert.equal(check({ project: s.project, home: s.home, env: { HOME: s.home, SKUIZOPS_LANG: "en" } }).find((r) => r.name === "effective language").text, "en");
    assert.equal(s.row("effective language").text, "es (default)");
  });

  it("modifies no file", () => {
    const s = sandbox();
    s.setAgent("dev-factory:lemon");
    const before = snapshot(s.home);
    s.rows();
    spawnSync("node", [script], { env: { ...process.env, HOME: s.home, CLAUDE_PROJECT_DIR: s.project } });
    spawnSync("node", [script, "notice"], { env: { ...process.env, HOME: s.home, CLAUDE_PROJECT_DIR: s.project }, input: "{}" });
    assert.deepEqual(snapshot(s.home), before);
  });
});

describe("check notice", () => {
  const run = (s) => spawnSync("node", [script, "notice"], { env: { ...process.env, HOME: s.home, CLAUDE_PROJECT_DIR: s.project }, input: "{}", encoding: "utf8" });

  it("prints one line when a check fails", () => {
    const s = sandbox();
    s.setAgent("dev-factory:lemon");
    const r = run(s);
    assert.equal(r.status, 0);
    assert.equal(r.stdout.trim().split("\n").length, 1);
    assert.match(r.stdout, /\/skuizops:check/);
  });

  it("prints nothing when all pass, and when the project is out of scope", () => {
    const s = sandbox();
    assert.deepEqual([run(s).status, run(s).stdout], [0, ""]);
    s.setAgent("dev-factory:lemon");
    const out = realpathSync(mkdtempSync(join(tmpdir(), "check-out-")));
    const r = spawnSync("node", [script, "notice"], { env: { ...process.env, HOME: s.home, CLAUDE_PROJECT_DIR: out }, input: "{}", encoding: "utf8" });
    assert.deepEqual([r.status, r.stdout], [0, ""]);
  });

  it("codex host skips the Claude-only checks but keeps trust", () => {
    const s = sandbox();
    rmSync(join(s.home, ".claude"), { recursive: true });
    rmSync(join(s.project, ".claude", "settings.json"));
    const rows = check({ project: s.project, home: s.home, env: s.env, host: "codex" });
    assert.deepEqual(rows.filter((r) => r.status === "fail"), []);
    assert.deepEqual(rows.filter((r) => ["plugin", "default agent"].includes(r.name)), []);
    assert.equal(check({ project: s.project, home: s.home, env: s.env }).find((r) => r.name === "plugin").status, "fail");
    const codex = (project) => spawnSync("node", [script, "notice", "codex"], { env: { ...process.env, HOME: s.home, CLAUDE_PROJECT_DIR: project }, input: "{}", encoding: "utf8" });
    assert.equal(codex(s.project).stdout, "");
    rmSync(join(s.home, ".config"), { recursive: true, force: true });
    assert.match(codex(s.project).stdout, /trusted project/);
  });

  it("informs and says to carry on, never to stop", () => {
    const s = sandbox();
    s.setAgent("dev-factory:lemon");
    const text = run(s).stdout;
    assert.match(text, /setup is incomplete \(default agent, old-name leftovers\)/);
    assert.match(text, /carry on/);
    assert.doesNotMatch(text, /Do not change anything/);
  });

  it("is empty for rows without a failure", () => assert.equal(notice([{ status: "ok", name: "x" }, { status: "info", name: "y", text: "z" }]), ""));
});

describe("linked git worktree", () => {
  // The manifest stays untracked (as in real projects); guards and hooks are committed, so the worktree has them.
  function withWorktree({ trusted }) {
    const s = sandbox();
    const g = (...args) => spawnSync("git", ["-C", s.project, "-c", "core.hooksPath=/dev/null", "-c", "user.name=t", "-c", "user.email=t@t", ...args], { encoding: "utf8" });
    appendFileSync(join(s.project, ".git", "info", "exclude"), ".githooks/.skuizops.json\n.claude/verification\n");
    g("add", "-A");
    g("commit", "-q", "-m", "init");
    const worktree = join(s.home, "DEV", "app-wt");
    assert.equal(g("worktree", "add", "-q", worktree, "-b", "feat/x").status, 0);
    if (!trusted) writeFileSync(join(s.home, ".config", "skuizops", "trusted-projects"), "");
    const run = (dir) => spawnSync("node", [script, "notice"], { env: { ...process.env, HOME: s.home, CLAUDE_PROJECT_DIR: dir }, input: "{}", encoding: "utf8" });
    return { s, worktree, run };
  }

  it("reads the main worktree's manifest but does not inherit its trust", () => {
    const { s, worktree, run } = withWorktree({ trusted: true });
    assert.equal(run(s.project).stdout, "");
    const rows = check({ project: worktree, home: s.home, env: s.env });
    assert.equal(rows.find((r) => r.name === "git hooks").status, "ok");
    assert.equal(rows.find((r) => r.name === "project guards").status, "ok");
    assert.equal(rows.find((r) => r.name === "trusted project").status, "fail");
    assert.doesNotMatch(run(worktree).stdout, /manifest/);
  });

  it("still reports a worktree of an untrusted repo", () => {
    const { worktree, run } = withWorktree({ trusted: false });
    assert.match(run(worktree).stdout, /trusted project/);
  });
});
