#!/usr/bin/env node
// One-command setup for a human: npx github:enderdev01/skuizops
// In a terminal it opens a menu: install or update, check, protect the branches on GitHub, add skills, uninstall. The setup
// itself installs the plugin for this project (project scope), turns on its auto-update, sets the git hooks, the trust entry
// and the settings, then says what is left to do and offers to start Claude Code. ui.mjs draws it, lang.mjs translates it.
import { execFile, spawn } from "node:child_process";
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, delimiter, dirname, join, relative } from "node:path";
import { promisify } from "node:util";
import { setupCodex, withoutLemon } from "./codex.mjs";
import { setLang, tr } from "./lang.mjs";
import { saveJson } from "./save-json.mjs";
import { ask, busy, closePanel, dim, interactive, intro, isYes, MARK, menu, openPanel, out, paint, step } from "./ui.mjs";
import { bareAutoMode, check, PONYTAIL, slowStart } from "../plugins/skuizops/scripts/check.mjs";
import { denyFor, recordAdded, withDeny } from "../plugins/skuizops/scripts/deny-rules.mjs";
import { commitHint, installHooks, pendingSetup, SETUP_COMMIT, sources } from "../plugins/skuizops/scripts/install-hooks.mjs";
import { applyRuleset, realExec, rulesetState } from "../plugins/skuizops/scripts/publish.mjs";
import { fold, isMain, isTrusted, real } from "../plugins/skuizops/scripts/scope.mjs";
import { trust } from "../plugins/skuizops/scripts/trust.mjs";
import { isNewer } from "../plugins/skuizops/scripts/update-check.mjs";

const run = promisify(execFile);
const MARKETPLACE = "juicebar";
const PLUGIN = `skuizops@${MARKETPLACE}`;
const REPO = "enderdev01/skuizops";

// The version this package carries: npx brings the latest one, whatever Claude Code has installed.
export const VERSION = JSON.parse(readFileSync(new URL("../plugins/skuizops/.claude-plugin/plugin.json", import.meta.url), "utf8")).version;
const readJson = (file) => {
  try {
    const value = JSON.parse(readFileSync(file, "utf8"));
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
};

// --- pure helpers (tested) ---

export const pickMarketplaceAction = (list) => (list.some((m) => m.name === MARKETPLACE) ? "update" : "add");
// The plugin is installed per project: its hooks and guards must not run in every session of the user.
// `claude plugin list --json` lists the project-scope installs of every project, so match the one of dir.
export const pluginHere = (list, dir) => list.find((p) => p.id === PLUGIN && p.scope === "project" && typeof p.projectPath === "string" && fold(p.projectPath) === fold(dir)) ?? null;
export const pickPluginAction = (list, dir) => (pluginHere(list, dir) ? "update" : "install");
export const pluginVersion = (list, dir) => pluginHere(list, dir)?.version ?? null;
export const hasUserPlugin = (list) => list.some((p) => p.id === PLUGIN && p.scope === "user");

const LEMON = "skuizops:lemon";
// The plugin's name before the rename: that agent no longer exists, so it is ours to replace, not the user's choice.
const OLD_LEMON = "dev-factory:lemon";
const WEB_DEPS = ["vite", "next", "react", "react-dom", "vue", "svelte", "@sveltejs/kit", "nuxt", "astro", "@angular/core", "solid-js", "preact", "@remix-run/react"];

// Sets "agent": "skuizops:lemon" in <root>/.claude/settings.json without ever overwriting what the user has.
export function setLemonAgent(root) {
  const file = join(root, ".claude", "settings.json");
  let settings = {};
  if (existsSync(file)) {
    try {
      settings = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      settings = null;
    }
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) return { status: "fail", message: "fix .claude/settings.json (invalid JSON) and re-run" };
    if (settings.agent === undefined && settings.env?.SKUIZOPS_DEFAULT_AGENT === "none") return { status: "skip", message: "none, by choice (env.SKUIZOPS_DEFAULT_AGENT)" };
    // With an agent set our key does nothing, and any "env" in a project can cost 30 s on every start (slowStart).
    const stale = settings.agent !== undefined && settings.env?.SKUIZOPS_DEFAULT_AGENT !== undefined;
    if (stale) {
      delete settings.env.SKUIZOPS_DEFAULT_AGENT;
      if (!Object.keys(settings.env).length) delete settings.env;
    }
    if (settings.agent !== undefined && settings.agent !== OLD_LEMON) {
      if (!stale) return { status: "skip", message: settings.agent === LEMON ? "already set" : `kept your agent ${settings.agent}` };
      writeFileSync(file, `${JSON.stringify(settings, null, 2)}\n`);
      return { status: "ok", message: "removed env.SKUIZOPS_DEFAULT_AGENT, it does nothing with an agent set" };
    }
  }
  mkdirSync(join(root, ".claude"), { recursive: true });
  writeFileSync(file, `${JSON.stringify({ ...settings, agent: LEMON }, null, 2)}\n`);
  return { status: "ok", message: settings.agent === OLD_LEMON ? `migrated from ${OLD_LEMON}` : "set" };
}

// Adds the skuizops deny rules to permissions.deny in <dir>/.claude/settings.json, after any rule the user has, and
// records which ones it added so the uninstaller removes only those. `root` is the repo root when dir is a subfolder.
export function setDenyRules(dir, { root = dir, env = process.env } = {}) {
  const file = join(real(dir), ".claude", "settings.json");
  let settings = {};
  if (existsSync(file)) {
    try {
      settings = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      settings = null;
    }
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) return { status: "fail", message: "fix .claude/settings.json (invalid JSON) and re-run" };
  }
  const next = withDeny(settings, denyFor(dir, root));
  if (!next.added.length) return { status: "skip", message: "already set" };
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify(next.settings, null, 2)}\n`);
  recordAdded(file, next.added, env);
  return { status: "ok", message: `added ${next.added.length} rules` };
}

// The user's own settings: {} when there is no file, null when it is not a JSON object or a link to a file that is not
// there (dotfiles on a disk that is not mounted): writing would replace the link.
const userSettings = (home) => join(home, ".claude", "settings.json");
const readUser = (home) => (existsSync(userSettings(home)) ? readJson(userSettings(home)) : lstatSync(userSettings(home), { throwIfNoEntry: false }) ? null : {});
const BAD_USER = { status: "fail", message: "fix ~/.claude/settings.json (invalid JSON or a broken link) and re-run" };
const saveUser = (home, settings) => saveJson(userSettings(home), settings);
const withMarketplace = (settings, entry) => ({ ...settings, extraKnownMarketplaces: { ...settings.extraKnownMarketplaces, [MARKETPLACE]: entry } });

// The human's language: the installer's, and the one the agents write to them in. Sessions get SKUIZOPS_LANG from the
// user's settings. Null when never chosen.
export const savedLang = (home, env = {}) => env.SKUIZOPS_LANG || readUser(home)?.env?.SKUIZOPS_LANG || null;
export function saveLang(home, code) {
  const settings = readUser(home);
  // A file or an "env" that Claude Code itself would reject is the human's to fix: the choice lasts for this run only.
  if (settings && typeof (settings.env ?? {}) === "object") saveUser(home, { ...settings, env: { ...settings.env, SKUIZOPS_LANG: code } });
}

// Turns on Claude Code's auto-update for this marketplace in the user's settings (what /plugin > Marketplaces
// toggles), so new versions reach every session without re-running the setup. Never overrides an explicit false.
export function setAutoUpdate(home) {
  const settings = readUser(home);
  if (!settings) return BAD_USER;
  const entry = settings.extraKnownMarketplaces?.[MARKETPLACE];
  if (entry?.autoUpdate === true) return { status: "skip", message: "already on" };
  if (entry?.autoUpdate === false) return { status: "skip", message: "kept your setting (off)" };
  const source = entry?.source ?? readJson(join(home, ".claude", "plugins", "known_marketplaces.json"))?.[MARKETPLACE]?.source;
  if (!source) return { status: "skip", message: "marketplace source unknown, turn it on in /plugin > Marketplaces" };
  saveUser(home, withMarketplace(settings, { ...entry, source, autoUpdate: true }));
  return { status: "ok", message: "on" };
}

// A marketplace added from a folder: `marketplace update` only reads that folder again, so a stale one keeps every
// project on its version, auto-update or not. Returns { path, version } when the folder is older than `latest`, else null.
export function staleFolder(list, latest = VERSION) {
  const entry = list.find((m) => m.name === MARKETPLACE);
  if (entry?.source !== "directory") return null;
  const version = readJson(join(entry.path, "plugins", "skuizops", ".claude-plugin", "plugin.json"))?.version ?? null;
  return version && !isNewer(latest, version) ? null : { path: entry.path, version };
}

// Points the marketplace at GitHub. Claude Code refuses to add it while the user's settings name another source, so that
// entry goes first and comes back if the add fails. The plugins installed from it stay, and update from GitHub from then on.
export async function useGithub(home, exec) {
  const existed = existsSync(userSettings(home));
  const settings = readUser(home);
  if (!settings) throw new Error(BAD_USER.message);
  const before = settings.extraKnownMarketplaces?.[MARKETPLACE];
  saveUser(home, withMarketplace(settings, { ...before, source: { source: "github", repo: REPO } }));
  try {
    await exec("claude", ["plugin", "marketplace", "add", REPO]);
  } catch (error) {
    const now = withMarketplace(readUser(home) ?? settings, before);
    if (!before) delete now.extraKnownMarketplaces[MARKETPLACE];
    if (!settings.extraKnownMarketplaces && !Object.keys(now.extraKnownMarketplaces).length) delete now.extraKnownMarketplaces;
    if (existed || Object.keys(now).length) saveUser(home, now);
    else rmSync(userSettings(home));
    throw error;
  }
}

// Auto mode: a list without "$defaults" replaces Claude Code's own entries, trusting the current repo among them. Adds it
// first in each list that lacks it and keeps the user's entries. A list the user never set needs nothing.
export function keepAutoModeDefaults(home) {
  const settings = readUser(home);
  if (!settings) return BAD_USER;
  const bare = bareAutoMode(settings);
  if (!bare.length) return { status: "skip", message: "nothing to add" };
  saveUser(home, { ...settings, autoMode: { ...settings.autoMode, ...Object.fromEntries(bare.map((k) => [k, ["$defaults", ...settings.autoMode[k]]])) } });
  return { status: "ok", message: `added "$defaults" to autoMode.${bare.join(", autoMode.")}` };
}

const OUTPUT_STYLE = "brief";

// Copies the brief output style into <root>/.claude/output-styles and sets "outputStyle" in <root>/.claude/settings.json.
// Changes nothing when the user, project or local settings already choose a style.
export function setOutputStyle(root, home = homedir(), source = new URL("../plugins/skuizops/output-styles/brief.md", import.meta.url)) {
  const file = join(root, ".claude", "settings.json");
  let settings = {};
  if (existsSync(file)) {
    settings = readJson(file);
    if (!settings) return { status: "fail", message: "fix .claude/settings.json (invalid JSON) and re-run" };
  }
  const chosen = [join(home, ".claude", "settings.json"), file, join(root, ".claude", "settings.local.json")]
    .map((f) => (existsSync(f) ? readJson(f)?.outputStyle : undefined))
    .find((v) => v !== undefined);
  if (chosen !== undefined) return { status: "skip", message: `kept your output style ${chosen}` };
  const style = join(root, ".claude", "output-styles", `${OUTPUT_STYLE}.md`);
  mkdirSync(dirname(style), { recursive: true });
  // One that is already there may hold edits of the user: the uninstall only removes it unedited.
  if (!existsSync(style)) writeFileSync(style, readFileSync(source));
  writeFileSync(file, `${JSON.stringify({ ...settings, outputStyle: OUTPUT_STYLE }, null, 2)}\n`);
  return { status: "ok", message: "set" };
}

// --- recommended third-party skills ---
// shortcut: installs the latest version, pin a ref when a release process exists
const SKILLS = [
  { name: "ponytail", license: "MIT", webOnly: false, commands: [["claude", "plugin", "marketplace", "add", "DietrichGebert/ponytail"], ["claude", "plugin", "install", "ponytail@ponytail"]] },
  { name: "engram", license: "MIT", webOnly: false, commands: [["brew", "install", "gentleman-programming/tap/engram"], ["engram", "setup", "claude-code"]] },
  { name: "unslop", license: "CC-BY-4.0", webOnly: true, commands: [["git", "clone", "--depth", "1", "https://github.com/heydamir/unslop"], ["copy", "skills/unslop", "~/.claude/skills/unslop"]] },
  { name: "stageshow", license: "MIT", webOnly: true, commands: [["npx", "skills", "add", "benjitaylor/skills", "--skill", "stageshow", "-g", "-a", "claude-code", "-y"]] },
];
const ENGRAM_DOCS = "https://github.com/Gentleman-Programming/engram/blob/main/docs/INSTALLATION.md";

export const recommendedSkills = (webUi) => SKILLS.filter((s) => webUi || !s.webOnly);
export const onPath = (cmd, path = process.env.PATH ?? "") => path.split(delimiter).some((d) => d && existsSync(join(d, cmd)));

// Installed in any of the ways Claude Code loads it, for the user or in this project (dirs: repo root and session folder):
// a plugin from any marketplace, a skill folder, or an MCP server. plugins: `claude plugin list --json`, which also lists
// the installs of other projects; those do not count here.
export function isInstalled({ name }, { plugins = [], home, dirs = [] }) {
  const isHere = (path) => dirs.some((d) => fold(path) === fold(d));
  const user = readJson(join(home, ".claude.json"));
  // `claude mcp add` writes to projects["<path>"] of ~/.claude.json unless it is given another scope.
  const mcp = [user, ...Object.entries(user?.projects ?? {}).filter(([path]) => isHere(path)).map(([, p]) => p), ...dirs.map((d) => readJson(join(d, ".mcp.json")))];
  return (
    plugins.some((p) => p.id.split("@")[0] === name && (!p.projectPath || isHere(p.projectPath))) ||
    [home, ...dirs].some((base) => existsSync(join(base, ".claude", "skills", name))) ||
    mcp.some((m) => m?.mcpServers?.[name] !== undefined)
  );
}
export const missingSkills = ({ webUi, ...where }) => recommendedSkills(webUi).filter((s) => !isInstalled(s, where));

// Lists the missing skills with the command of each and asks ONE yes/no. Asks nothing when none is missing.
export async function offerRecommended({ skills, isTTY, ask, say }) {
  if (!skills.length || !isTTY) return false;
  say("  Recommended skills you do not have (third party, installed for your user in ~/.claude, latest version of each):");
  for (const s of skills) for (const c of s.commands) say(`    ${s.name} (${s.license}): ${c.join(" ")}`);
  say(`  ${USAGE_NOTE}`);
  return isYes(await ask(`  Install ${skills.map((s) => s.name).join(", ")}? [y/N] `));
}

// exec(cmd, args) -> Promise, throws on failure. Never throws itself: returns one { name, status: "ok" | "skip" | "fail", text } per skill.
export async function installRecommended({ skills, home, exec, has = onPath }) {
  const results = [];
  for (const skill of skills) {
    const done = (status, text) => results.push({ name: skill.name, status, text });
    if (skill.name === "engram" && !has("engram") && !has("brew")) {
      done("skip", `brew not found, not installed. Run: brew install gentleman-programming/tap/engram && engram setup claude-code (other methods: ${ENGRAM_DOCS})`);
      continue;
    }
    try {
      if (skill.name === "unslop") await installUnslop(home, exec);
      else for (const [cmd, ...args] of skill.commands) if (cmd !== "brew" || !has("engram")) await exec(cmd, args);
      done("ok", "installed");
    } catch (error) {
      done("fail", firstErrorLine(error.stderr || error.message));
    }
  }
  return results;
}

// Recommended skills are not a requirement: a failed one is reported in the details and does not fail the installer.
const skillsStep = (results) => ({ status: results.some((r) => r.status === "ok") ? "ok" : "skip", details: results.map((r) => `${{ ok: "✓", skip: "•", fail: "✗" }[r.status]} ${r.name}: ${tr(r.text)}`) });

// Clones into a temp dir and copies only skills/unslop plus the repo's LICENSE (CC-BY-4.0 asks to keep the credit); nothing is bundled in skuizops.
async function installUnslop(home, exec) {
  const tmp = mkdtempSync(join(tmpdir(), "skuizops-unslop-"));
  try {
    const repo = join(tmp, "repo");
    await exec("git", ["clone", "--depth", "1", "https://github.com/heydamir/unslop", repo]);
    const src = join(repo, "skills", "unslop");
    const license = join(repo, "LICENSE");
    // The clone is third-party content: a symlink in it would make the copy write outside dest. Checked before any copy.
    const plain = lstatSync(join(repo, "skills")).isDirectory() && lstatSync(src).isDirectory() && lstatSync(license).isFile() && !readdirSync(src, { recursive: true, withFileTypes: true }).some((e) => e.isSymbolicLink());
    if (!plain) throw new Error("unslop: the repo holds a symlink or lacks skills/unslop or LICENSE, nothing was copied");
    const dest = join(home, ".claude", "skills", "unslop");
    // existsSync is false for a dangling symlink, and cpSync onto one aborts the whole Node process.
    if (lstatSync(dest, { throwIfNoEntry: false })) throw new Error(`unslop: ${dest} already exists as a broken link, remove it and re-run`);
    mkdirSync(join(home, ".claude", "skills"), { recursive: true });
    cpSync(src, dest, { recursive: true });
    cpSync(license, join(dest, "LICENSE"));
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

const USAGE_NOTE = "Installing or first using these skills can consume your plan usage; how much depends on the project size and your plan.";
const readPackage = (root) => {
  try {
    return JSON.parse(readFileSync(join(root, "package.json"), "utf8"));
  } catch {
    return null;
  }
};
export const hasWebUi = (pkg) => WEB_DEPS.some((d) => d in { ...pkg?.dependencies, ...pkg?.devDependencies });
// @playwright/test ships the same `playwright` binary, so adding `playwright` next to it only duplicates it.
export const hasPlaywright = (pkg) => ["playwright", "@playwright/test"].some((d) => d in { ...pkg?.dependencies, ...pkg?.devDependencies });
// Package manager by lockfile (files: names present in the project root) -> [command, ...args] that adds playwright as a dev dependency.
export function playwrightInstallCommand(files) {
  const has = (f) => files.includes(f);
  if (has("pnpm-lock.yaml")) return ["pnpm", "add", "-D", "playwright"];
  if (has("yarn.lock")) return ["yarn", "add", "-D", "playwright"];
  if (has("bun.lock") || has("bun.lockb")) return ["bun", "add", "-d", "playwright"];
  return ["npm", "install", "-D", "playwright"];
}

export const firstErrorLine = (text) => {
  const lines = String(text).split("\n").map((l) => l.trim()).filter(Boolean);
  return lines.find((l) => /error|ERR!|failed/i.test(l)) ?? lines[0] ?? "install failed";
};

// --- menu ---

const tilde = (path, home = homedir()) => (path === home || path.startsWith(`${home}/`) ? `~${path.slice(home.length)}` : path);

// state: what look() returns. Only what this project needs is offered: no GitHub entry when the branches are protected,
// no skills entry when none is missing.
export function menuView({ installed, github, missing, failing }, project, latest = VERSION) {
  const old = Boolean(installed) && isNewer(latest, installed);
  const problems = failing.filter((name) => name !== "plugin");
  const [label, hint] = !installed
    ? [`Install v${latest}`, "Plugin, git hooks, deny rules and lemon, only for this project"]
    : old
      ? [`Update to v${latest}`, `From v${installed}. Also repairs the setup`]
      : failing.length
        ? ["Repair the setup", `Fixes ${failing.join(", ")}`]
        : ["Run the setup again", "Everything is up to date"];
  const can = github.state === "missing" || github.state === "outdated";
  const row = (name, style, text) => [["dim", tr(name).padEnd(9)], [style, text]];
  return {
    title: "↑ ↓ Enter · q leaves",
    level: installed ? Math.max(0.2, 1 - (problems.length + (old ? 2 : 0)) / 9) : 0,
    status: [
      row("Project", null, tilde(project)),
      row("Plugin", installed && !old ? "green" : "yellow", !installed ? "not installed" : old ? `v${installed}, v${latest} is out` : `v${installed}`),
      row("Setup", installed && !problems.length ? "green" : "yellow", !installed ? "not done yet" : problems.length ? `${problems.length} to fix: ${problems.join(", ")}` : "complete"),
      row("GitHub", github.state === "ok" ? "green" : can ? "yellow" : "dim", { ok: "branches protected", missing: "branches not protected", outdated: "protected with an old ruleset", none: github.why }[github.state]),
    ],
    items: [
      { value: "install", label, hint },
      { value: "check", label: "Check the setup", hint: "One line per check. Changes nothing" },
      ...(can ? [{ value: "github", label: "Protect the branches on GitHub", hint: `Ruleset on ${github.repo}. Asks first` }] : []),
      ...(missing.length ? [{ value: "skills", label: `Add skills: ${missing.map((s) => s.name).join(", ")}`, hint: "Third party. Only the ones you do not have" }] : []),
      ...(installed ? [{ value: "uninstall", label: "Uninstall", hint: "Shows what it removes and asks first" }] : []),
      { value: "lang", label: "Idioma · Language", hint: "Español, English" },
      { value: "exit", label: "Exit", hint: "Changes nothing" },
    ],
  };
}

// --- steps of the machine ---

const claudeJson = async (exec, ...args) => JSON.parse((await exec("claude", args)).stdout);
// Runs a slow command and hands its latest output to seen(), so a long download shows how far it is.
const runWatched = (cmd, args, cwd, seen) =>
  new Promise((resolve, reject) => {
    let tail = "";
    const child = spawn(cmd, args, { cwd, stdio: ["ignore", "pipe", "pipe"] });
    for (const stream of [child.stdout, child.stderr]) stream.on("data", (data) => seen((tail = (tail + data).slice(-4000))));
    child.on("error", reject);
    child.on("close", (code, signal) => (code === 0 ? resolve() : reject(Object.assign(new Error(`${cmd} ${args.join(" ")} failed with ${signal ?? `exit code ${code}`}`), { stderr: tail }))));
  });
// Opens Claude Code in this terminal and ends with it.
const openClaude = (args) => new Promise((resolve) => spawn("claude", args, { stdio: "inherit" }).on("error", () => resolve(1)).on("exit", (code) => resolve(code ?? 0)));
// What the flow touches outside its own files. Tests pass their own.
const MACHINE = { home: homedir(), env: process.env, exec: (cmd, args, opts) => run(cmd, args, { maxBuffer: 1 << 24, ...opts }), github: realExec, watch: runWatched, open: openClaude, ask, menu, interactive };

const settle = ({ status, message }) => {
  if (status === "fail") throw new Error(message);
  return { status, text: message };
};

// Where the setup acts. Claude Code reads its settings and enabledPlugins from the folder the session starts in, so a
// subfolder session needs its own copy; hooks and trust belong to the repo root.
export async function place(cwd = process.cwd(), { exec } = MACHINE) {
  let root = null;
  try {
    root = (await exec("git", ["-C", cwd, "rev-parse", "--show-toplevel"])).stdout.trim();
  } catch {}
  const project = root ?? cwd;
  const sub = root && real(cwd) !== real(root) ? cwd : null;
  return { cwd, root, project, sub, dirs: sub ? [project, sub] : [project] };
}

// What is already there. Only reads. GitHub is asked only when there is someone to offer it to.
export async function look({ cwd, root, project, dirs }, { home, env, exec, github: gh, interactive } = MACHINE) {
  const [plugins, markets, github] = await Promise.all([
    claudeJson(exec, "plugin", "list", "--json"),
    claudeJson(exec, "plugin", "marketplace", "list", "--json"),
    root && interactive ? rulesetState({ exec: gh, cwd: root }) : { state: "none", why: "not a git repository" },
  ]);
  const rows = check({ project, session: cwd, home, env, latest: VERSION });
  return {
    installed: pluginVersion(plugins, project),
    folder: staleFolder(markets),
    github,
    missing: missingSkills({ webUi: hasWebUi(readPackage(project)), plugins, home, dirs }),
    rows,
    failing: rows.filter((r) => r.status === "fail").map((r) => r.name),
  };
}

const say = (s) => out(dim(s));
// A row of the check. Its name and its text are translated apart: they are separate texts.
export const rowLine = ({ status, name, text }) => `${{ ok: "✓", fail: "✗", info: "•" }[status]} ${tr(name)}${text ? `: ${tr(text)}` : ""}`;

const askGithub = async ({ repo, requireVerify }, { ask }) => {
  say(`  GitHub ruleset on ${repo}: no direct push, force push or deletion on the default, main, develop and release branches.`);
  say(requireVerify ? "  Changes go through pull requests with their threads resolved, and the verify check must pass." : "  Changes go through pull requests with their threads resolved.");
  say("  It applies to every collaborator, you included. Whether the repo is public or private does not change.");
  return isYes(await ask("  Protect them? [y/N] "));
};
const protect = (github, root, { github: gh }) => step("GitHub ruleset", async () => {
  await applyRuleset({ ...github, exec: gh, cwd: root });
  return { status: "ok", text: `${github.repo}${github.requireVerify ? ", verify must pass" : ""}` };
});
const addSkills = (skills, { home, exec }) => step("Recommended skills", async () => skillsStep(await installRecommended({ skills, home, exec })));

// What is left of the project's settings without the keys the setup writes.
const theirs = (text) => {
  const { agent, outputStyle, enabledPlugins, env: { SKUIZOPS_DEFAULT_AGENT, ...env } = {}, permissions: { deny, ...permissions } = {}, ...rest } = JSON.parse(text ?? "{}");
  return JSON.stringify([env, permissions, rest]);
};
// The files the setup writes in the project (paths relative to its root), each with a test of a text not committed yet
// against the committed one (null: none): is every difference ours? An earlier setup may have left them loose.
function setupFiles(root, dirs) {
  const style = readFileSync(new URL(`../plugins/skuizops/output-styles/${OUTPUT_STYLE}.md`, import.meta.url), "utf8");
  return new Map([
    ...dirs.map((d) => join(relative(real(root), real(d)), ".claude")).flatMap((dir) => [
      [join(dir, "settings.json"), (was, now) => theirs(was) === theirs(now)],
      [join(dir, "output-styles", `${OUTPUT_STYLE}.md`), (was, now) => now === style],
    ]),
    [".codex/config.toml", (was, now) => withoutLemon(was ?? "") === withoutLemon(now)],
    ...sources().map(({ from, rel }) => [rel, (was, now) => now === readFileSync(from, "utf8")]),
    [".githooks/.skuizops.json", () => true],
  ]);
}
const PACKAGE_FILES = ["package.json", "package-lock.json", "pnpm-lock.yaml", "yarn.lock", "bun.lock", "bun.lockb"];

const gitIn = (root, exec) => async (...args) => (await exec("git", args, { cwd: root, timeout: 60_000, env: { ...process.env, GIT_TERMINAL_PROMPT: "0" } })).stdout;

// The files of the setup whose uncommitted changes are not all ours. The staged version counts too: a commit replaces it.
async function withUserEdits(root, files, exec) {
  const git = gitIn(root, exec);
  const found = [];
  for (const file of pendingSetup(root, [...files.keys()])?.specs ?? []) {
    const [was, staged] = await Promise.all(["HEAD", ""].map((at) => git("show", `${at}:${file}`).catch(() => null)));
    const ours = (text) => {
      try {
        return text === was || files.get(file)(was, text);
      } catch {
        return false; // invalid JSON
      }
    };
    const path = join(root, file);
    // An empty staged version is what `git add -N` leaves.
    if (!existsSync(path) || !ours(readFileSync(path, "utf8")) || (staged && !ours(staged))) found.push(file);
  }
  return found;
}
const theirEdits = (found) => `${found.join(", ")} also has edits of yours, commit it yourself`;

// Commits what the setup wrote on a work branch and opens its pull request, so nothing stays loose in the project.
// Returns { status, text, url?, left? }; left is what the human still has to do about it. It never publishes what is not the setup's: edits of the user in the same files, or
// commits the remote does not have yet.
async function deliver(root, files, repo, { exec, github: gh }) {
  const git = gitIn(root, exec);
  const pending = pendingSetup(root, [...files.keys()]);
  if (!pending) return { status: "skip", text: "nothing to commit" };
  if (!(await git("rev-parse", "--verify", "-q", "HEAD").catch(() => ""))) return { status: "skip", text: "the repo has no commits yet" };
  const { specs, current, branch } = pending;
  const edited = await withUserEdits(root, files, exec);
  if (edited.length) return { status: "skip", text: theirEdits(edited) };
  // On a work branch the commit goes out with that branch's own pull request.
  const config = async (key) => (await git("config", `branch.${current}.${key}`).catch(() => "")).trim();
  const pushed = branch && repo && (await git("merge-base", "--is-ancestor", "HEAD", "@{upstream}").then(() => true, () => false));
  const [remote, base] = pushed ? [await config("remote"), (await config("merge")).replace("refs/heads/", "")] : [];
  if (branch) await git("switch", "-q", "-c", branch);
  // -N: git learns the new files without staging anything, so a commit that fails leaves nothing in the user's next one.
  await git("add", "-N", "--", ...specs);
  await git("commit", "-q", "-m", SETUP_COMMIT, "--", ...specs);
  const done = `committed on ${branch || current}`;
  if (!pushed) {
    const on = branch || current;
    const remotes = (await git("remote")).split("\n").filter(Boolean);
    const to = remotes.find((r) => r === "origin") ?? remotes[0];
    // Not run here: it also publishes commits of the user.
    const push = to ? [`To push it, with your other commits on that branch: git push -u ${to} ${on}`] : [];
    return { status: "ok", text: done, left: [`You are on the branch ${on}, with the setup committed only on this machine.`, ...push] };
  }
  try {
    await git("push", "-q", "-u", remote, branch);
    const body = tr(`What the skuizops v${VERSION} setup wrote in this project: git hooks, guards and agent settings.`);
    const url = (await gh("gh", ["pr", "create", "--base", base, "--title", SETUP_COMMIT, "--body", body], { cwd: root })).stdout.trim();
    const left = [`Review and merge the pull request of the setup: ${url}`, `You are now on the branch ${branch}. After the merge: git switch ${current} && git pull`];
    return { status: "ok", text: "opened", url, left };
  } catch (error) {
    const left = [`The pull request of the setup is not open. To open it: git push -u ${remote} ${branch} && gh pr create --base ${base} --fill`];
    return { status: "fail", text: `${done}, but its pull request failed`, details: [firstErrorLine(error.stderr || error.message)], left };
  }
}

// How many files have changes without a commit that are not the setup's.
async function looseFiles(root, files, exec) {
  const others = [...files.keys()].map((f) => `:(exclude,literal)${f}`);
  return (await gitIn(root, exec)("status", "--porcelain", "-uall", "--", ".", ...others)).split("\n").filter(Boolean).length;
}

// The last screen. Claude starts only when the human picks it: opening it at once hid what the setup had just said.
async function finish(url, root, { github: gh, open, menu }) {
  const view = {
    title: "What now?",
    status: [[[null, "You can start Claude now, with lemon."]]],
    items: [
      ...(url ? [{ value: "pr", label: "See the pull request", hint: "Opens it in the browser and comes back here" }] : []),
      { value: "claude", label: "Start Claude", hint: "A new session. Your last one is still in: claude --continue" },
      { value: "exit", label: "Exit", hint: "Start it later with: claude" },
    ],
    picture: false,
  };
  for (;;) {
    const pick = await menu(view);
    if (pick === "claude") return open([]);
    if (pick !== "pr") return 0;
    try {
      await gh("gh", ["pr", "view", url, "--web"], { cwd: root });
    } catch {
      out(`The browser did not open. The pull request: ${url}`);
    }
  }
}

// Returns the exit code.
export async function install({ cwd, root, project, sub, dirs }, state, machine = MACHINE) {
  const { home, env: vars, exec, watch, ask, interactive } = machine;
  // Every question comes before the first change, so the rest runs without stopping.
  let github = false;
  let skills = [];
  let slow = [];
  if (state.folder) {
    say(`  skuizops comes from a folder on this machine, ${tilde(state.folder.path, home)} (${state.folder.version ? `v${state.folder.version}` : "no plugin in it"}), so v${VERSION} never arrives.`);
    say("  From GitHub, new versions reach every project that uses it. The folder itself is not touched.");
  }
  const switchSource = state.folder && interactive && !/^n/i.test((await ask("  Get it from GitHub instead? [Y/n] ")).trim());
  if (interactive) {
    if (["missing", "outdated"].includes(state.github.state)) github = await askGithub(state.github, machine);
    // On an update the menu offers them, so whoever said no is not asked again every time.
    if (!state.installed && (await offerRecommended({ skills: state.missing, isTTY: interactive, ask, say }))) skills = state.missing;
    // The variables are the project's, so they stay: ponytail goes off instead, in the settings git does not track.
    const stalls = (dir) => slowStart(home, dir, { setup: true, ponytail: skills.some((s) => s.name === "ponytail") });
    slow = dirs.filter(stalls);
    if (slow.length) {
      say(`  This project sets "env" in .claude/${stalls(slow[0])}. With lemon and ponytail on, a Claude Code bug then leaves the screen blank for 30 s on every start.`);
      if (/^n/i.test((await ask("  Turn ponytail off in this project, only for you? [Y/n] ")).trim())) slow = [];
    }
  }

  let version = null;
  let failed = false;
  const track = (r) => (failed ||= r.status === "fail");
  const files = root ? setupFiles(root, dirs) : new Map();
  openPanel(state.installed ? (isNewer(VERSION, state.installed) ? `Updating to v${VERSION}` : "Setting up") : `Installing v${VERSION}`, 11 + (root && interactive ? 1 : 0) + (sub ? 3 : 0) + (github ? 1 : 0) + (skills.length ? 1 : 0) + (slow.length ? 1 : 0) + (onPath("codex") ? 5 : 0));

  track(await step("Marketplace", async () => {
    if (switchSource) {
      await useGithub(home, exec);
      return { status: "ok", text: "now from GitHub" };
    }
    const action = pickMarketplaceAction(await claudeJson(exec, "plugin", "marketplace", "list", "--json"));
    await exec("claude", ["plugin", "marketplace", action, action === "add" ? REPO : MARKETPLACE]);
    return { status: "ok", text: action === "add" ? "added" : "updated" };
  }));

  track(await step("Plugin", async () => {
    const before = await claudeJson(exec, "plugin", "list", "--json");
    for (const dir of dirs) await exec("claude", ["plugin", pickPluginAction(before, dir), PLUGIN, "--scope", "project"], { cwd: dir });
    // An update never turns the plugin on, and Claude keeps it listed when the project's settings lose the key. Enabling it twice fails.
    const off = dirs.filter((dir) => readJson(join(dir, ".claude", "settings.json"))?.enabledPlugins?.[PLUGIN] !== true);
    for (const dir of off) await exec("claude", ["plugin", "enable", PLUGIN, "--scope", "project"], { cwd: dir });
    const after = await claudeJson(exec, "plugin", "list", "--json");
    version = pluginVersion(after, project);
    if (!version) throw new Error(`${PLUGIN} is not listed for ${project} after the install`);
    if (isNewer(VERSION, version)) throw new Error(state.folder ? `still v${version}, v${VERSION} is out: the marketplace is the folder ${state.folder.path}. Update that folder, or run this in a terminal and accept GitHub` : `still v${version}, v${VERSION} is out`);
    const details = hasUserPlugin(after) ? [`also installed for your user, so it runs in every folder. To keep it to its projects, re-run this setup in each of them, then: claude plugin uninstall ${PLUGIN} --scope user`] : [];
    if (!state.installed) return { status: "ok", text: `v${version}, for this project`, details };
    if (state.installed !== version) return { status: "ok", text: `v${state.installed} → v${version}`, details };
    if (off.length) return { status: "ok", text: `v${version}, it was off and now is on`, details };
    return { status: "skip", text: `already v${version}`, details };
  }));

  track(await step("Auto-update", async () => settle(setAutoUpdate(home))));
  track(await step("Auto mode", async () => settle(keepAutoModeDefaults(home))));

  track(await step("Git hooks", async () => {
    if (!root) return { status: "skip", text: "not a git repository" };
    const { actions } = installHooks(cwd, vars);
    const changes = actions.filter((a) => /^(Updated|Installed|Backed up|Replaced)/.test(a));
    const upToDate = actions.filter((a) => a.endsWith("is up to date")).length;
    return { status: changes.length ? "ok" : "skip", text: changes.length ? `${changes.length} changes` : "up to date", details: changes.length && upToDate ? [...changes, `${upToDate} files up to date`] : changes };
  }));

  track(await step("Trust", async () => {
    if (isTrusted(project, { ...vars, HOME: home })) return { status: "skip", text: "already trusted" };
    trust(project, { ...vars, HOME: home });
    return { status: "ok", text: tilde(project, home) };
  }));

  for (const dir of dirs) {
    const at = dir === sub ? ` (${basename(sub)})` : "";
    track(await step(`Lemon orchestrator${at}`, async () => settle(setLemonAgent(dir))));
    track(await step(`Output style${at}`, async () => settle(setOutputStyle(dir, home))));
    track(await step(`Deny rules${at}`, async () => settle(setDenyRules(dir, { root: project, env: { ...vars, HOME: home } }))));
  }

  track(await step("Playwright", async ({ progress }) => {
    const pkg = readPackage(project);
    if (!hasWebUi(pkg)) return { status: "skip", text: "no web UI detected" };
    const had = hasPlaywright(pkg);
    try {
      if (!had) {
        const [cmd, ...cmdArgs] = playwrightInstallCommand(readdirSync(project));
        const clean = root && !pendingSetup(root, PACKAGE_FILES);
        await exec(cmd, cmdArgs, { cwd: project });
        if (clean) for (const file of PACKAGE_FILES) files.set(file, () => true);
      }
      progress("checking Chromium");
      await watch("npx", ["playwright", "install", "chromium"], project, (tail) => {
        const at = tail.match(/\d+% of [\d.]+ \w+/g)?.at(-1);
        if (at) progress(`Chromium ${at}`);
      });
    } catch (error) {
      throw new Error(firstErrorLine(error.stderr || error.message));
    }
    if (had) return { status: "skip", text: "already installed" };
    return { status: "ok", text: "installed" };
  }));

  if (github) track(await protect(state.github, root, machine));
  if (skills.length) await addSkills(skills, machine);
  if (slow.length) await step("Start time", async () => {
    for (const dir of slow) await exec("claude", ["plugin", "disable", PONYTAIL, "--scope", "local"], { cwd: dir });
    return { status: "ok", text: "ponytail off here, only for you" };
  });
  track({ status: (await setupCodex({ step, out, MARK, dim }, { home, root, exec })) ? "fail" : "ok" });

  // Reported but not tracked: a failed check tells the human what to fix, it is not an installer error.
  let bad = [];
  await step("Check", async () => {
    const rows = check({ project, session: cwd, home, env: vars, latest: VERSION });
    bad = rows.filter((r) => r.status === "fail").map((r) => r.name);
    return { status: bad.length ? "fail" : "ok", text: bad.length ? `${bad.length} to fix` : "", details: rows.map(rowLine) };
  });
  // Only in a terminal: in a pipe or CI nobody sees the push. Not tracked: the setup works, and the hint below says what is left.
  const pr = root && interactive && !failed ? await step("Pull request", () => deliver(root, files, state.github.repo, machine)) : null;
  await closePanel();

  out("");
  if (failed) {
    out(paint("red", tr("Finished with errors")));
    return 1;
  }
  // Said here, not by a Claude session: that costs plan usage, and one that continues old work answers about that work.
  out(bad.length ? paint("yellow", tr(`skuizops v${version} is installed. Still to fix: ${bad.join(", ")}`)) : paint("green", tr(`skuizops v${version} is ready to use in this project`)));
  for (const line of pr?.left ?? []) out(`${MARK.skip} ${tr(line)}`);
  // The command leaves out what holds edits of the user, so pasting it never commits them.
  const edited = root ? await withUserEdits(root, files, exec) : [];
  if (edited.length) say(theirEdits(edited));
  const hint = root && commitHint(root, [...files.keys()].filter((f) => !edited.includes(f)));
  if (hint) say(hint);
  const loose = root && interactive ? await looseFiles(root, files, exec) : 0;
  if (loose) out(`${MARK.skip} ${tr(`Files of yours without a commit, left as they were: ${loose}`)}`);

  if (vars.CLAUDECODE) {
    out("Exit Claude and open it again: new sessions start with lemon.");
    return 0;
  }
  if (!interactive) {
    out("Open it with: claude");
    return 0;
  }
  out("");
  return finish(pr?.url, root, machine);
}

const remove = async () => (await import("./uninstall.mjs")).uninstall({ step, out, MARK, dim, openPanel, closePanel });

// Both languages at once: nobody has chosen yet.
export const LANGS = {
  title: "↑ ↓ Enter",
  level: 1,
  status: [[["bold", "Idioma · Language"]]],
  items: [
    { value: "es", label: "Español", hint: "El instalador y lo que te escriben los agentes" },
    { value: "en", label: "English", hint: "The installer and what the agents write to you" },
  ],
};
// process.env: the check reads it, and the Claude session this opens gets the same language.
const useLang = (code) => setLang((process.env.SKUIZOPS_LANG = String(code)));
async function pickLang({ save = true } = {}) {
  const code = await menu(LANGS);
  if (!code) return false;
  if (save) saveLang(homedir(), code);
  useLang(code);
  return true;
}

// Returns the exit code. No argument: the menu in a terminal, the setup without questions in a pipe. install, update: the setup without the menu.
async function main(command) {
  const saved = savedLang(homedir(), process.env);
  if (saved) useLang(saved);
  // The uninstall would remove the choice again, so it is not saved there.
  else if (interactive && !(await pickLang({ save: command !== "uninstall" }))) return 0;
  if (command === "uninstall") return remove();
  try {
    await run("claude", ["--version"]);
  } catch {
    out(`${MARK.fail} ${tr("Claude Code not found")}`);
    say("    Install Claude Code first: https://claude.com/claude-code");
    return 1;
  }
  const here = await place();
  let state = look(here);
  state.catch(() => {}); // awaited below; the wordmark plays meanwhile
  await intro(VERSION);
  state = await busy("Looking at this project", state);
  if (!interactive || ["install", "update"].includes(command)) return install(here, state);

  for (;;) {
    const pick = await menu(menuView(state, here.project));
    if (pick === "install") return install(here, state);
    if (pick === "uninstall") return remove();
    if (pick === null || pick === "exit") return 0;
    if (pick === "lang") {
      await pickLang();
      continue;
    }
    if (pick === "check") {
      for (const row of state.rows) out(`${{ ok: MARK.ok, fail: MARK.fail, info: MARK.skip }[row.status]} ${tr(row.name)}${row.text ? ` ${dim(row.text)}` : ""}`);
      out("");
      continue;
    }
    if (pick === "github" && (await askGithub(state.github, MACHINE))) await protect(state.github, here.root, MACHINE);
    if (pick === "skills" && (await offerRecommended({ skills: state.missing, isTTY: true, ask, say }))) await addSkills(state.missing, MACHINE);
    out("");
    state = await busy("Looking again", look(here));
  }
}

if (isMain(import.meta.url)) {
  try {
    process.exitCode = await main(process.argv[2]);
  } catch (error) {
    out(`${MARK.fail} ${tr(firstErrorLine(error.stderr || error.message))}`);
    process.exitCode = 1;
  }
}
