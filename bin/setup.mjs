#!/usr/bin/env node
// One-command setup for a human: npx github:enderdev01/skuizops
// Installs or updates the marketplace and the plugin for this project (project scope), turns on its auto-update, sets the git hooks and the trust entry, then relaunches Claude Code.
import { execFile, spawn } from "node:child_process";
import { cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, delimiter, dirname, join, relative } from "node:path";
import { createInterface } from "node:readline/promises";
import { promisify } from "node:util";
import { setupCodex } from "./codex.mjs";
import { check, format } from "../plugins/skuizops/scripts/check.mjs";
import { denyFor, recordAdded, withDeny } from "../plugins/skuizops/scripts/deny-rules.mjs";
import { commitHint, HOOK_PATHS, installHooks } from "../plugins/skuizops/scripts/install-hooks.mjs";
import { fold, isMain, isTrusted, real } from "../plugins/skuizops/scripts/scope.mjs";
import { trust } from "../plugins/skuizops/scripts/trust.mjs";

const run = promisify(execFile);
const MARKETPLACE = "juicebar";
const PLUGIN = `skuizops@${MARKETPLACE}`;
const REPO = "enderdev01/skuizops";

// --- pure helpers (tested) ---

export const encodeProjectDir = (dir) => dir.replace(/[^A-Za-z0-9]/g, "-");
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
    if (settings.agent === LEMON) return { status: "skip", message: "already set" };
    if (settings.agent !== undefined && settings.agent !== OLD_LEMON) return { status: "skip", message: `kept your agent ${settings.agent}` };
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

// Turns on Claude Code's auto-update for this marketplace in the user's settings (what /plugin > Marketplaces
// toggles), so new versions reach every session without re-running the setup. Never overrides an explicit false.
export function setAutoUpdate(home) {
  const file = join(home, ".claude", "settings.json");
  const json = (path) => JSON.parse(readFileSync(path, "utf8"));
  let settings = {};
  if (existsSync(file)) {
    try {
      settings = json(file);
    } catch {
      settings = null;
    }
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) return { status: "fail", message: "fix ~/.claude/settings.json (invalid JSON) and re-run" };
  }
  const entry = settings.extraKnownMarketplaces?.[MARKETPLACE];
  if (entry?.autoUpdate === true) return { status: "skip", message: "already on" };
  if (entry?.autoUpdate === false) return { status: "skip", message: "kept your setting (off)" };
  let source = entry?.source;
  try {
    source ??= json(join(home, ".claude", "plugins", "known_marketplaces.json"))[MARKETPLACE].source;
  } catch {}
  if (!source) return { status: "skip", message: "marketplace source unknown, turn it on in /plugin > Marketplaces" };
  const next = { ...settings, extraKnownMarketplaces: { ...settings.extraKnownMarketplaces, [MARKETPLACE]: { ...entry, source, autoUpdate: true } } };
  mkdirSync(join(home, ".claude"), { recursive: true });
  // Write then rename: a crash mid-write must not truncate the user's settings.
  writeFileSync(`${file}.skuizops-tmp`, `${JSON.stringify(next, null, 2)}\n`);
  renameSync(`${file}.skuizops-tmp`, file);
  return { status: "ok", message: "on" };
}

const OUTPUT_STYLE = "brief";
const readJson = (file) => {
  try {
    const value = JSON.parse(readFileSync(file, "utf8"));
    return value && typeof value === "object" && !Array.isArray(value) ? value : null;
  } catch {
    return null;
  }
};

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
  mkdirSync(join(root, ".claude", "output-styles"), { recursive: true });
  writeFileSync(join(root, ".claude", "output-styles", `${OUTPUT_STYLE}.md`), readFileSync(source));
  writeFileSync(file, `${JSON.stringify({ ...settings, outputStyle: OUTPUT_STYLE }, null, 2)}\n`);
  return { status: "ok", message: "set" };
}

// --- recommended third-party skills ---
// shortcut: installs the latest version, pin a ref when a release process exists
const SKILLS = [
  { name: "ponytail", license: "MIT", webOnly: false, plugin: "ponytail@ponytail", commands: [["claude", "plugin", "marketplace", "add", "DietrichGebert/ponytail"], ["claude", "plugin", "install", "ponytail@ponytail"]] },
  { name: "engram", license: "MIT", webOnly: false, plugin: "engram@engram", commands: [["brew", "install", "gentleman-programming/tap/engram"], ["engram", "setup", "claude-code"]] },
  { name: "unslop", license: "CC-BY-4.0", webOnly: true, dir: "unslop", commands: [["git", "clone", "--depth", "1", "https://github.com/heydamir/unslop"], ["copy", "skills/unslop", "~/.claude/skills/unslop"]] },
  { name: "stageshow", license: "MIT", webOnly: true, dir: "stageshow", commands: [["npx", "skills", "add", "benjitaylor/skills", "--skill", "stageshow", "-g", "-a", "claude-code", "-y"]] },
];
const ENGRAM_DOCS = "https://github.com/Gentleman-Programming/engram/blob/main/docs/INSTALLATION.md";

export const recommendedSkills = (webUi) => SKILLS.filter((s) => webUi || !s.webOnly);
export const isInstalled = (skill, { plugins = [], home, project }) =>
  skill.plugin ? plugins.some((p) => p.id === skill.plugin) : [home, project].some((base) => existsSync(join(base, ".claude", "skills", skill.dir)));
export const onPath = (cmd, path = process.env.PATH ?? "") => path.split(delimiter).some((d) => d && existsSync(join(d, cmd)));

// exec(cmd, args) -> Promise, throws on failure. Never throws itself: returns one { name, status: "ok" | "skip" | "fail", text } per offered skill.
export async function installRecommended({ webUi, home, project, exec, hasBrew = onPath("brew") }) {
  let plugins = [];
  try {
    plugins = JSON.parse((await exec("claude", ["plugin", "list", "--json"])).stdout);
  } catch {}
  const results = [];
  for (const skill of recommendedSkills(webUi)) {
    const done = (status, text) => results.push({ name: skill.name, status, text });
    if (isInstalled(skill, { plugins, home, project })) {
      done("skip", "already installed");
      continue;
    }
    if (skill.name === "engram" && !hasBrew) {
      done("skip", `brew not found, not installed. Run: brew install gentleman-programming/tap/engram && engram setup claude-code (other methods: ${ENGRAM_DOCS})`);
      continue;
    }
    try {
      if (skill.name === "unslop") await installUnslop(home, exec);
      else for (const [cmd, ...args] of skill.commands) await exec(cmd, args);
      done("ok", "installed");
    } catch (error) {
      done("fail", firstErrorLine(error.stderr || error.message));
    }
  }
  return results;
}

// Lists what it would install with each command, asks ONE yes/no and installs only after an explicit yes. Never returns "fail":
// recommended skills are not a requirement, so a failed install is reported in the details but does not fail the installer.
export async function offerRecommended({ webUi, isTTY, ask, say, ...rest }) {
  if (!isTTY) return { status: "skip", text: "not an interactive terminal", installed: [] };
  say("  Recommended skills (third party, installed for your user in ~/.claude, latest version of each):");
  for (const s of recommendedSkills(webUi)) for (const c of s.commands) say(`    ${s.name} (${s.license}): ${c.join(" ")}`);
  say(`  ${USAGE_NOTE}`);
  if (!/^(y|yes|s|si|sí)$/i.test((await ask("  Install them? [y/N] ")).trim())) return { status: "skip", text: "not installed", installed: [] };
  const results = await installRecommended({ webUi, ...rest });
  const installed = results.filter((r) => r.status === "ok").map((r) => r.name);
  return { status: installed.length ? "ok" : "skip", text: "", installed, details: results.map((r) => `${MARK[r.status]} ${r.name}: ${r.text}`) };
}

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

export function welcomePrompt({ oldVersion, newVersion, backups = [], configured = [] }) {
  const what = !oldVersion ? `installed v${newVersion}` : oldVersion !== newVersion ? `updated from v${oldVersion} to v${newVersion}` : `confirmed up to date at v${newVersion}`;
  const saved = backups.length ? ` These files had local edits and were backed up before being replaced: ${backups.join(", ")}. Tell the user where the backups are.` : "";
  const conf = configured.length ? ` The setup also did this: ${configured.join("; ")}. Mention it in one line. Settings changed, so the lemon orchestrator applies to NEW sessions, not this one: tell the user to open a new session to get it.` : "";
  return `skuizops was just ${what} in this project by the setup command.${saved}${conf} Greet the user in one short line in the language they have been using in this session (Spanish if there is no history), say what changed in one or two lines, and if the project has no .claude/verification directory, suggest running the create-verification-skill skill, and say that running it uses the user's plan usage, that how much depends on the project size and the plan (give no figures), and that you will run it only after an explicit yes from the user. Do not run any command.`;
}

export function hasSession(cwd, home = homedir()) {
  try {
    return readdirSync(join(home, ".claude", "projects", encodeProjectDir(realpathSync(cwd)))).some((f) => f.endsWith(".jsonl"));
  } catch {
    return false;
  }
}

// --- display ---

const fancy = process.stdout.isTTY && !process.env.NO_COLOR;
const paint = (code, s) => (fancy ? `\x1b[${code}m${s}\x1b[0m` : s);
const green = (s) => paint(32, s);
const yellow = (s) => paint(33, s);
const red = (s) => paint(31, s);
const dim = (s) => paint(2, s);
const FRAMES = "⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏";
export const MARK = { ok: green("✓"), skip: yellow("•"), fail: red("✗") };
export const out = (s) => process.stdout.write(`${s}\n`);
export { dim };

// fn(ui) returns { status: "ok" | "skip", text?, details? } or throws.
export async function step(label, fn) {
  let timer;
  let i = 0;
  const clear = () => fancy && process.stdout.write("\r\x1b[2K");
  const pause = () => {
    clearInterval(timer);
    clear();
  };
  if (fancy) timer = setInterval(() => process.stdout.write(`\r\x1b[2K${paint(36, FRAMES[i++ % FRAMES.length])} ${label}`), 80);
  let result;
  try {
    result = await fn({ pause });
  } catch (error) {
    pause();
    out(`${MARK.fail} ${label}`);
    out(dim(`    ${String(error.stderr || error.message || error).trim().split("\n").join("\n    ")}`));
    return { status: "fail" };
  }
  pause();
  out(`${MARK[result.status]} ${label}${result.text ? ` ${dim(result.text)}` : ""}`);
  for (const d of result.details ?? []) out(dim(`    ${d}`));
  return result;
}

// Runs with the terminal attached, so a long download shows its own progress instead of a silent spinner.
const runShown = (cmd, args, cwd) =>
  new Promise((resolve, reject) =>
    spawn(cmd, args, { cwd, stdio: "inherit" })
      .on("error", reject)
      .on("exit", (code, signal) => (code === 0 ? resolve() : reject(new Error(`${cmd} ${args.join(" ")} failed with ${signal ?? `exit code ${code}`}`)))));
const claude = (...args) => run("claude", args, { maxBuffer: 1 << 24 });
const claudeIn = (cwd, ...args) => run("claude", args, { cwd, maxBuffer: 1 << 24 });
const claudeJson = async (...args) => JSON.parse((await claude(...args)).stdout);
const gitRoot = async (cwd) => {
  try {
    return (await run("git", ["-C", cwd, "rev-parse", "--show-toplevel"])).stdout.trim();
  } catch {
    return null;
  }
};

async function main() {
  const { version } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  out(`\n${paint("1;35", "skuizops")} ${dim(`v${version}`)}\n`);
  const cwd = process.cwd();
  const env = { oldVersion: null, newVersion: null, backups: [], configured: [] };
  let failed = false;
  const track = (r) => (failed ||= r.status === "fail");

  try {
    await run("claude", ["--version"]);
  } catch {
    out(`${MARK.fail} Claude Code not found`);
    out(dim("    Install Claude Code first: https://claude.com/claude-code"));
    process.exit(1);
  }

  track(await step("Marketplace", async () => {
    const action = pickMarketplaceAction(await claudeJson("plugin", "marketplace", "list", "--json"));
    await (action === "add" ? claude("plugin", "marketplace", "add", REPO) : claude("plugin", "marketplace", "update", MARKETPLACE));
    return { status: "ok", text: action === "add" ? "added" : "updated" };
  }));

  const root = await gitRoot(cwd);
  const project = root ?? cwd;
  // Claude Code reads enabledPlugins from the folder the session starts in: a subfolder session needs its own install.
  const pluginDirs = root && real(cwd) !== real(root) ? [project, cwd] : [project];
  track(await step("Plugin", async () => {
    const before = await claudeJson("plugin", "list", "--json");
    env.oldVersion = pluginVersion(before, project);
    for (const dir of pluginDirs) await claudeIn(dir, "plugin", pickPluginAction(before, dir), PLUGIN, "--scope", "project");
    const after = await claudeJson("plugin", "list", "--json");
    env.newVersion = pluginVersion(after, project);
    if (!env.newVersion) throw new Error(`${PLUGIN} is not listed for ${project} after the install`);
    const details = hasUserPlugin(after) ? [`also installed for your user, so it runs in every folder. To keep it to its projects, re-run this setup in each of them, then: claude plugin uninstall ${PLUGIN} --scope user`] : [];
    if (!env.oldVersion) return { status: "ok", text: `installed v${env.newVersion} for this project`, details };
    if (env.oldVersion !== env.newVersion) return { status: "ok", text: `v${env.oldVersion} → v${env.newVersion}`, details };
    return { status: "skip", text: `already up to date (v${env.newVersion})`, details };
  }));

  track(await step("Auto-update", async () => {
    const r = setAutoUpdate(homedir());
    if (r.status === "fail") throw new Error(r.message);
    if (r.status === "ok") env.configured.push("turned on auto-update for the skuizops marketplace, so new versions install on their own");
    return { status: r.status, text: r.message };
  }));

  track(await step("Git hooks", async () => {
    if (!root) return { status: "skip", text: "not a git repository" };
    const { actions, backups } = installHooks(cwd);
    env.backups = backups;
    const changes = actions.filter((a) => /^(Updated|Installed|Backed up|Replaced)/.test(a));
    const upToDate = actions.filter((a) => a.endsWith("is up to date")).length;
    return { status: changes.length ? "ok" : "skip", text: changes.length ? "" : "up to date", details: upToDate ? [...changes, `${upToDate} files up to date`] : changes };
  }));

  track(await step("Trust", async () => {
    if (isTrusted(project)) return { status: "skip", text: "already trusted" };
    trust(project);
    env.configured.push("trusted the project");
    return { status: "ok", text: `trusted ${project}` };
  }));

  track(await step("Lemon orchestrator", async () => {
    const r = setLemonAgent(project);
    if (r.status === "fail") throw new Error(r.message);
    env.configured.push(r.status === "ok" ? "set lemon as the default agent in .claude/settings.json" : `lemon: ${r.message}`);
    return { status: r.status, text: r.message };
  }));

  track(await step("Output style", async () => {
    const r = setOutputStyle(project);
    if (r.status === "fail") throw new Error(r.message);
    env.configured.push(r.status === "ok" ? `turned on the brief output style (remove "outputStyle" from .claude/settings.json to turn it off)` : `output style: ${r.message}`);
    return { status: r.status, text: r.message };
  }));

  track(await step("Deny rules", async () => {
    const r = setDenyRules(project);
    if (r.status === "fail") throw new Error(r.message);
    if (r.status === "ok") env.configured.push("added deny rules to .claude/settings.json for secrets, discarding work, skipping git hooks and publishing");
    return { status: r.status, text: r.message };
  }));

  // Claude Code reads .claude/settings.json only from the folder it starts in: a subfolder session needs its own copy.
  if (root && real(cwd) !== real(root)) {
    const sub = basename(cwd);
    track(await step(`Deny rules (${sub})`, async () => {
      const r = setDenyRules(cwd, { root: project });
      if (r.status === "fail") throw new Error(r.message);
      if (r.status === "ok") env.configured.push(`added deny rules to ${sub}/.claude/settings.json`);
      return { status: r.status, text: r.message };
    }));
    track(await step(`Lemon orchestrator (${sub})`, async () => {
      const r = setLemonAgent(cwd);
      if (r.status === "fail") throw new Error(r.message);
      if (r.status === "ok") env.configured.push(`set lemon as the default agent in ${sub}/.claude/settings.json`);
      return { status: r.status, text: r.message };
    }));
    track(await step(`Output style (${sub})`, async () => {
      const r = setOutputStyle(cwd);
      if (r.status === "fail") throw new Error(r.message);
      if (r.status === "ok") env.configured.push(`turned on the brief output style in ${sub}/.claude/settings.json`);
      return { status: r.status, text: r.message };
    }));
  }

  track(await step("Playwright",async ({ pause }) => {
    const pkg = readPackage(project);
    if (!hasWebUi(pkg)) return { status: "skip", text: "no web UI detected" };
    const had = hasPlaywright(pkg);
    try {
      if (!had) {
        const [cmd, ...cmdArgs] = playwrightInstallCommand(readdirSync(project));
        await run(cmd, cmdArgs, { cwd: project, maxBuffer: 1 << 24 });
      }
      pause();
      out(dim("  Playwright: checking Chromium (a first download can take a few minutes)"));
      await runShown("npx", ["playwright", "install", "chromium"], project);
    } catch (error) {
      throw new Error(firstErrorLine(error.stderr || error.message));
    }
    env.configured.push(had ? "Playwright was already installed" : "installed Playwright and Chromium");
    return had ? { status: "skip", text: "already installed" } : { status: "ok", text: "installed" };
  }));

  track(await step("Recommended skills", async ({ pause }) => {
    const ask = async (question) => {
      pause();
      const rl = createInterface({ input: process.stdin, output: process.stdout });
      try {
        return await rl.question(question);
      } finally {
        rl.close();
      }
    };
    const r = await offerRecommended({ webUi: hasWebUi(readPackage(project)), home: homedir(), project, isTTY: process.stdin.isTTY, ask, say: (s) => out(dim(s)), exec: (cmd, args) => run(cmd, args, { cwd: project, maxBuffer: 1 << 24 }) });
    if (r.installed.length) env.configured.push(`installed the recommended skills ${r.installed.join(", ")}; they apply to NEW sessions`);
    return r;
  }));

  track({ status: (await setupCodex({ step, out, MARK, dim }, { home: homedir(), root, exec: (cmd, args) => run(cmd, args, { maxBuffer: 1 << 24 }) })) ? "fail" : "ok" });

  // Reported but not tracked: a failed check tells the human what to fix, it is not an installer error.
  await step("Check", async () => {
    const rows = check({ project, session: cwd });
    return { status: rows.some((r) => r.status === "fail") ? "fail" : "ok", details: rows.map(format) };
  });

  out("");
  if (failed) {
    out(red("Finished with errors"));
    process.exit(1);
  }
  out(green("All set"));
  const hint = root && commitHint(root, [...pluginDirs.flatMap((d) => ["settings.json", `output-styles/${OUTPUT_STYLE}.md`].map((f) => join(relative(real(root), real(d)), ".claude", f))), ...HOOK_PATHS]);
  if (hint) out(dim(hint));

  if (process.env.CLAUDECODE) {
    out("Exit Claude and run `claude --continue` to load the update.");
    return;
  }
  out(yellow("Heads up: the Claude session that opens next uses your plan usage. How much depends on the project size and your plan."));
  const prompt = welcomePrompt(env);
  const args = [...(hasSession(cwd) ? ["--continue"] : []), prompt];
  if (!process.stdin.isTTY) {
    out(`Run: claude ${args.map((a) => JSON.stringify(a)).join(" ")}`);
    return;
  }
  const child = spawn("claude", args, { stdio: "inherit" });
  child.on("exit", (code) => process.exit(code ?? 0));
}

if (isMain(import.meta.url)) {
  if (process.argv[2] === "uninstall") process.exitCode = await (await import("./uninstall.mjs")).uninstall({ step, out, MARK, dim });
  else await main();
}
