// Read-only check of a project's skuizops configuration. Never writes, creates or deletes a file.
//   node check.mjs           print one row per check (ok / FAIL -> fix / info), exit 1 when any is FAIL
//   node check.mjs report    same rows, always exit 0 (/skuizops:check: a non-zero exit shows as "Shell command failed")
//   node check.mjs notice    SessionStart hook: one line only when a check FAILs; never fails the session
//   a trailing `codex` argument (host) skips the Claude-only checks: plugin installed/enabled, default agent
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { DENY, missingDeny } from "./deny-rules.mjs";
import { sources } from "./install-hooks.mjs";
import { isNewer } from "./update-check.mjs";
import { fold, inScope, isMain, isTrusted, mainWorktree, projectDir, real, sessionDir } from "./scope.mjs";

const ID = "skuizops@juicebar";
const LEMON = "skuizops:lemon";
const INSTALL = "npx github:enderdev01/skuizops";
const HOOKS = "/skuizops:install-hooks";

const readJson = (file) => {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null;
  }
};
const sha = (buf) => createHash("sha256").update(buf).digest("hex");
const ok = (name, text) => ({ status: "ok", name, text });
const fail = (name, text) => ({ status: "fail", name, text });
const info = (name, text) => ({ status: "info", name, text });

export function format({ status, name, text }) {
  if (status === "ok") return `ok   ${name}${text ? ` (${text})` : ""}`;
  if (status === "fail") return `FAIL ${name}  ->  ${text}`;
  return `info ${name}: ${text}`;
}

// Settings of the project: { settings } or { problem } when the file is not a JSON object. A missing file is {}.
function projectSettings(project) {
  const file = join(project, ".claude", "settings.json");
  if (!existsSync(file)) return { settings: {} };
  const settings = readJson(file);
  return settings && typeof settings === "object" && !Array.isArray(settings) ? { settings } : { problem: "invalid JSON" };
}

function pluginRow(home, project, version, latest) {
  const entries = readJson(join(home, ".claude", "plugins", "installed_plugins.json"))?.plugins?.[ID] ?? [];
  const here = (e) => typeof e.projectPath === "string" && fold(real(e.projectPath)) === fold(real(project));
  const entry = entries.find(here) ?? entries.find((e) => e.scope === "user") ?? entries[0];
  const flags = [join(home, ".claude", "settings.json"), join(project, ".claude", "settings.json")].map((f) => readJson(f)?.enabledPlugins?.[ID]);
  if (!entry) return fail("plugin", `not installed. Run the installer: ${INSTALL}`);
  if (!flags.includes(true) || flags.includes(false)) return fail("plugin", `installed but not enabled. Run the installer: ${INSTALL}`);
  if (isNewer(latest, entry.version)) return fail("plugin", `v${entry.version} is installed here, v${latest} is out. Run the installer: ${INSTALL}`);
  return ok("plugin", `v${version}`);
}

// `session` is the session folder when it differs from the repo root: Claude Code reads its settings there.
function agentRow({ settings, problem }, pluginRoot, session) {
  const fix = session ? `set "agent": "${LEMON}" in ${session}/.claude/settings.json (run ${INSTALL} from ${session})` : `set "agent": "${LEMON}" in .claude/settings.json`;
  if (problem) return fail("default agent", `.claude/settings.json is ${problem}: fix it, then ${fix}`);
  const agent = settings.agent;
  if (agent === undefined && settings.env?.SKUIZOPS_DEFAULT_AGENT === "none") return info("default agent", "none, by choice (env.SKUIZOPS_DEFAULT_AGENT)");
  if (agent === undefined) return fail("default agent", `no agent is set: ${fix}, or set env.SKUIZOPS_DEFAULT_AGENT to "none" to run without one`);
  if (typeof agent !== "string") return fail("default agent", `agent must be a string: ${fix}`);
  if (agent.startsWith("dev-factory:")) return fail("default agent", `${agent} is the old name: ${fix}`);
  const name = agent.startsWith("skuizops:") ? agent.slice("skuizops:".length) : null;
  if (name === null) return info("default agent", `${agent} (not a skuizops agent, not checked)`);
  if (!/^[\w-]+$/.test(name) || !existsSync(join(pluginRoot, "agents", `${name}.md`))) return fail("default agent", `${agent} does not exist: ${fix}`);
  return ok("default agent", agent);
}

function denyRow({ settings, problem }, session) {
  if (problem) return fail("deny rules", `.claude/settings.json is ${problem}: fix it, then run ${INSTALL}`);
  const missing = missingDeny(settings);
  if (!missing.length) return ok("deny rules", `${DENY.length} rules`);
  return fail("deny rules", `${missing.length} of ${DENY.length} missing from ${session ? `${session}/` : ""}.claude/settings.json: run ${INSTALL}${session ? ` from ${session}` : ""}`);
}

// Auto mode reads its lists from the user's settings only. A list without "$defaults" replaces the built-in entries.
export const bareAutoMode = (settings) => ["environment", "allow", "soft_deny", "hard_deny"].filter((k) => Array.isArray(settings?.autoMode?.[k]) && !settings.autoMode[k].includes("$defaults"));

function autoModeRow(home) {
  const bare = bareAutoMode(readJson(join(home, ".claude", "settings.json")));
  if (!bare.length) return ok("auto mode defaults");
  return fail("auto mode defaults", `autoMode.${bare.join(", autoMode.")} in ~/.claude/settings.json has no "$defaults", so it replaces the built-in entries: run ${INSTALL}, which adds it`);
}

// The sandbox stops what a command it runs can reach (files outside the project, other hosts), which deny rules cannot.
function sandboxRow(home, settings) {
  const on = [readJson(join(home, ".claude", "settings.json")), settings].some((s) => s?.sandbox?.enabled === true);
  return info("sandbox", on ? "on" : "off: turn it on in ~/.claude/settings.json (README, Sandbox)");
}

// Claude Code bug (anthropics/claude-code#113630, seen on 2.1.353): "env" in the project's settings, a default agent and a
// plugin that ships hooks modules, all three, leave the screen blank for 30 s on every start.
// Returns the settings file whose "env" causes it, null when it does not happen. setup: judge what the installer is about to
// leave (it sets the agent and drops its own key); ponytail: it is about to install it.
// shortcut: knows ponytail only, the one the setup offers; read the plugins' manifests if another one ships modules, and
// delete this when the bug is fixed.
export const PONYTAIL = "ponytail@ponytail";
export function slowStart(home, session, { setup = false, ponytail = false } = {}) {
  const [local, settings, user] = [[session, "settings.local.json"], [session, "settings.json"], [home, "settings.json"]].map(([dir, name]) => readJson(join(dir, ".claude", name)));
  const first = (pick) => [local, settings, user].map(pick).find((v) => v !== undefined);
  const optOut = settings?.env?.SKUIZOPS_DEFAULT_AGENT === "none";
  if (!(first((s) => s?.agent) ?? (setup && !optOut)) || !(first((s) => s?.enabledPlugins?.[PONYTAIL]) ?? ponytail)) return null;
  if (Object.keys(settings?.env ?? {}).some((key) => !setup || key !== "SKUIZOPS_DEFAULT_AGENT")) return "settings.json";
  return Object.keys(local?.env ?? {}).length ? "settings.local.json" : null;
}
function startRow(home, session) {
  const file = slowStart(home, session);
  return file ? [fail("start time", `blank screen for 30 s on every start, a Claude Code bug with "env" in .claude/${file} and ponytail on: run ${INSTALL}, which fixes it`)] : [];
}

// CI runs the same verify on every PR, whatever the session did; /skuizops:publish makes it a required check.
function ciRow(project) {
  const dir = join(project, ".github", "workflows");
  let files = [];
  try {
    files = readdirSync(dir).filter((f) => /\.ya?ml$/.test(f) && /control\.mjs verify|npm run verify/.test(readFileSync(join(dir, f), "utf8")));
  } catch {}
  return files.length ? ok("CI verify", `.github/workflows/${files[0]}`) : info("CI verify", "no workflow runs verify on pull requests: the create-verification-skill skill adds one");
}

// Problems of the git hooks and of the guard copies, compared by content with what the plugin installs now.
function hookProblems(project, pluginVersion) {
  const hooks = [];
  const guards = [];
  const path = spawnSync("git", ["-C", project, "config", "--local", "--get", "core.hooksPath"], { encoding: "utf8" });
  if (path.stdout?.trim() !== ".githooks") hooks.push("core.hooksPath is not .githooks");
  // The manifest is untracked: a linked worktree reads the one of its main worktree.
  const manifest = readJson(join(project, ".githooks", ".skuizops.json")) ?? readJson(join(mainWorktree(project) ?? project, ".githooks", ".skuizops.json"));
  if (!manifest?.files) return { hooks: [...hooks, "no .githooks/.skuizops.json manifest"], guards: ["no manifest"] };
  // The plugin's copies are older than what is installed: comparing against them would call newer files outdated.
  if (isNewer(manifest.version, pluginVersion)) return { hooks, guards: [], installedBy: manifest.version, newer: true };
  for (const { from, rel, mode } of sources()) {
    const file = join(project, rel);
    const isGuard = rel.startsWith("scripts/guard/");
    let problem = null;
    try {
      const current = sha(readFileSync(file));
      if (current !== sha(readFileSync(from))) problem = `${rel} ${current === manifest.files[rel] ? "is outdated" : "was edited"}`;
      else if (mode && !(statSync(file).mode & 0o111)) problem = `${rel} is not executable`;
    } catch {
      problem = `${rel} is missing`;
    }
    if (problem) (isGuard ? guards : hooks).push(problem);
  }
  return { hooks, guards, installedBy: manifest.version };
}

// What remains of the old name dev-factory, read from the rename commit: files, settings keys, user config.
function oldNames(project, home, { settings }, installed) {
  const found = [];
  if (existsSync(join(project, ".githooks", ".dev-factory.json"))) found.push("delete .githooks/.dev-factory.json");
  if (typeof settings?.agent === "string" && settings.agent.startsWith("dev-factory:")) found.push(`change "agent": "${settings.agent}" to "${LEMON}" in .claude/settings.json`);
  for (const key of Object.keys(settings?.env ?? {})) {
    if (key.startsWith("DEV_FACTORY_")) found.push(`rename env.${key} to env.${key.replace("DEV_FACTORY_", "SKUIZOPS_")} in .claude/settings.json`);
  }
  if (existsSync(join(home, ".config", "dev-factory"))) found.push("move ~/.config/dev-factory/trusted-projects to ~/.config/skuizops and delete ~/.config/dev-factory");
  if (existsSync(join(home, ".claude", "dev-factory-update-check.json"))) found.push("delete ~/.claude/dev-factory-update-check.json");
  for (const id of Object.keys(installed ?? {})) if (id.startsWith("dev-factory@")) found.push(`uninstall the old plugin ${id}`);
  return found;
}

// Hooks, guards and trust belong to the repo root; Claude Code reads settings from the folder the session started in.
const rootRow = (project, session) =>
  real(project) === real(session) ? [] : [info("project root", `session in ${session}, repo root ${project}`)];

// Returns one row per check: { status: "ok" | "fail" | "info", name, text }.
// `project` is the repo root, `session` the folder the session opened in.
// host "codex" skips the Claude-only rows (plugin installed/enabled, default agent).
// latest: the installer's own version. It checks from a copy npx just brought, so the installed plugin may be older. Not set
// inside a session, where a newer local copy (--plugin-dir) is someone developing the plugin.
export function check({ project, session = project, home = homedir(), env = process.env, pluginRoot = fileURLToPath(new URL("..", import.meta.url)), host = "claude", latest }) {
  const { version } = readJson(join(pluginRoot, ".claude-plugin", "plugin.json")) ?? {};
  const config = projectSettings(session);
  const { hooks, guards, installedBy, newer } = hookProblems(project, version);
  const update = `installed by v${installedBy}, newer than the plugin v${version}: update the plugin with claude plugin marketplace update juicebar, then claude plugin update skuizops@juicebar`;
  const installed = readJson(join(home, ".claude", "plugins", "installed_plugins.json"))?.plugins;
  const old = oldNames(project, home, config, installed);
  const where = real(project) === real(session) ? undefined : session;
  const claudeOnly = host === "codex" ? [] : [pluginRow(home, session, version, latest), agentRow(config, pluginRoot, where), denyRow(config, where), autoModeRow(home), ...startRow(home, session), sandboxRow(home, config.settings)];
  return [
    ...rootRow(project, session),
    ...claudeOnly,
    newer
      ? fail("git hooks", `${update}${hooks.length ? ` (${hooks.join("; ")})` : ""}`)
      : hooks.length ? fail("git hooks", `${HOOKS} (${hooks.join("; ")})`) : ok("git hooks", installedBy === version ? undefined : `installed by v${installedBy}, identical to v${version}`),
    newer ? fail("project guards", update) : guards.length ? fail("project guards", `${HOOKS} (${guards.join("; ")})`) : ok("project guards"),
    isTrusted(project, { ...env, HOME: home }) ? ok("trusted project") : fail("trusted project", "/skuizops:trust"),
    old.length ? fail("old-name leftovers", old.join("; ")) : ok("old-name leftovers"),
    ciRow(project),
    info("effective language", env.SKUIZOPS_LANG || "es (default)"),
    existsSync(join(project, ".claude", "verification"))
      ? info("verification map", ".claude/verification exists")
      : info("verification map", "none: run the create-verification-skill skill to map how to verify this project"),
  ];
}

export function notice(rows) {
  const failed = rows.filter((r) => r.status === "fail").map((r) => r.name);
  return failed.length ? `skuizops: this project's setup is incomplete (${failed.join(", ")}). Mention it to the human, who fixes it with /skuizops:check. It does not block your task: carry on.` : "";
}

function main() {
  const quiet = process.argv[2] === "notice";
  try {
    const input = quiet ? JSON.parse(readFileSync(0, "utf8") || "{}") : {};
    const project = projectDir(input);
    if (quiet && !inScope(project)) return;
    const rows = check({ project, session: sessionDir(input), host: process.argv.includes("codex") ? "codex" : "claude" });
    if (quiet) {
      const text = notice(rows);
      if (text) process.stdout.write(`${text}\n`);
      return;
    }
    process.stdout.write(`${rows.map(format).join("\n")}\n`);
    if (process.argv[2] !== "report" && rows.some((r) => r.status === "fail")) process.exitCode = 1;
  } catch (error) {
    if (!quiet) {
      process.stderr.write(`skuizops: ${error.message}\n`);
      process.exitCode = 1;
    }
  }
}

if (isMain(import.meta.url)) main();
