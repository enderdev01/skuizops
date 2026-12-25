// Blinded A/B/C ablation of agent-facing text. Contract: eval/ablation/PREREG.md. Node built-ins only.
//   build <task> <cond> <rep> | build --diff-check <task>
//   run <task> <cond> <rep> [--model sonnet] [--minutes 40] [--dry-run] | wave <task> <rep>
//   arm <task> <rep,rep,...> (condition A, simultaneous starts)
// Chain independent batches with && so an interrupted batch stops the next launch.
// After quota resets, rerun only the listed IDs with the same root, base and model:
// t1-A13 and t1-A15 -> arm t1 13,15. For t1-B2 use run t1 B 2. Reruns replace those IDs.
//   audit <run> | grade <task> | judge <task> [--model opus] | report <task> [--check]
// All subcommands take --root <dir> (runs, outputs).
import { spawn, spawnSync, execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { chmodSync, closeSync, cpSync, existsSync, mkdirSync, mkdtempSync, openSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { open } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";

export const SRC = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const DEFAULT_ROOT = "/Users/anthonirivera/DEV/factory-marketplace-worktrees/ablation";
const HOME = homedir();
const COND = ["A", "B", "C"];
const LEMON = "skuizops:lemon";
// scope: the paths a result may touch besides Markdown (rubric S). t2's hidden tests are the repo's own tests after the fix.
const TASKS = {
  t1: { commit: "81243a2", hiddenDest: "plugins/skuizops/scripts" },
  t2: { commit: "a7296ea", hiddenDest: "bin", scope: /^bin\/(setup|uninstall)(\.test)?\.mjs$/ },
};
// PREREG-2: a directory whose agents/, skills/, commands/ and output-styles/ replace the plugin text of the run (the "new text" arm).
const TEXT_FROM = process.env.ABLATION_TEXT_FROM ? resolve(process.env.ABLATION_TEXT_FROM) : null;
const PLUGINS_DIR = TEXT_FROM ? `plugins-${basename(TEXT_FROM)}` : "plugins"; // one copy per text source: arms run at the same time
// RESULTS-3: the fix commits no longer reverse cleanly on newer code, so a task can carry its own base instead:
// tasks/<task>/base-<BASE>/base.patch turns HEAD into the buggy tree, and base-<BASE>/hidden holds HEAD's tests.
const BASE = process.env.ABLATION_BASE ?? null;
const taskBase = (task) => join(taskDir(task), BASE ? `base-${BASE}` : "");
const PLUGIN_TEXT_DIRS = ["agents", "skills", "output-styles", "commands"];
const EXCLUDES = [".skuizops", "AGENTS.md", "CLAUDE.md", ".claude"].map((p) => `:(exclude)${p}`);
const SCRIPT_RE = /^plugins\/skuizops\/scripts\/(check|install-hooks|update-check)(\.test)?\.mjs$/;
export const TEXT_RE = /(^|\/)(AGENTS|CLAUDE)\.md$|(^|\/)\.claude\/verification\/features(\/|$)|(^|\/)plugins\/skuizops\/(agents|skills|commands|output-styles)(\/|$)/;

const sh = (cwd, cmd, args, o = {}) => spawnSync(cmd, args, { cwd, encoding: "utf8", maxBuffer: 1 << 28, ...o });
const git = (cwd, ...args) => {
  const r = sh(cwd, "git", args);
  if (r.status !== 0) throw new Error(`git ${args.join(" ")} failed: ${r.stderr}`);
  return r.stdout;
};
const readJson = (file, fallback) => {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
};
const writeJson = (file, value) => writeFileSync(file, `${JSON.stringify(value, null, 2)}\n`);
const inside = (p, base) => p === base || p.startsWith(`${base}/`);
const tmp = (name) => mkdtempSync(join(tmpdir(), `ablation-${name}-`));
const taskDir = (task) => join(SRC, "eval", "ablation", "tasks", task);

// ---------- pure functions ----------

// The prune rule of PREREG. `hurt` also means the larger set's text is dropped.
export function verdict(larger, smaller) {
  if (larger >= smaller + 2 - 1e-9) return "keep";
  if (smaller >= larger + 2 - 1e-9) return "hurt";
  return "drop";
}

export function median(values) {
  const v = values.filter((x) => typeof x === "number").sort((a, b) => a - b);
  if (!v.length) return null;
  const mid = v.length >> 1;
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}

// refs: [{ ref: "refs/heads/x", sha, date }]. Newest committer date outside develop, or null.
export function pickResultRef(refs) {
  return refs.filter((r) => r.ref !== "refs/heads/develop").reduce((best, r) => (!best || Date.parse(r.date) > Date.parse(best.date) ? r : best), null);
}

export const blindDiff = (text) => text.split("\n").filter((l) => !/^index [0-9a-f]+\.\.[0-9a-f]+/.test(l)).join("\n");

// Drops every CLAUDE*, CODEX*, SKUIZOPS* and ANTHROPIC_* variable; the rest (HOME, PATH, USER, TMPDIR, LANG...) stays.
// Allowlist: session vars (CLAUDE*, SKUIZOPS*) and secrets (API keys, SSH agent) never reach a run.
export function scrubEnv(env) {
  return Object.fromEntries(Object.entries(env).filter(([k]) => /^(HOME|PATH|USER|LOGNAME|SHELL|TMPDIR|TERM|LANG|LC_\w+)$/.test(k)));
}

export function claudeArgs({ model, pluginDir, prompt }) {
  return ["-p", "--model", model, "--setting-sources", "project,local", "--strict-mcp-config", "--no-session-persistence", "--permission-mode", "bypassPermissions", "--output-format", "stream-json", "--verbose", "--plugin-dir", pluginDir, "--", prompt];
}

export const bashPaths = (cmd) => [...new Set(cmd.split(/[\s"'`;|&<>()=,]+/).filter((t) => !t.includes("://") && (t.includes("/") || /^(AGENTS|CLAUDE)\.md$/.test(t))))];

// lines: stream-json lines. Returns the audit of one run (see PREREG "Leak audit").
export function parseAudit(lines, { run, root, home = HOME }) {
  const runDir = join(root, "runs", run);
  const exempt = [runDir, `${runDir}-worktrees`, "/tmp", "/private/tmp", "/var/folders"];
  const leakRoots = [SRC, "/Users/anthonirivera/DEV/factory-marketplace", "/Users/anthonirivera/DEV/factory-marketplace-worktrees/text-ablation", join(root, "out"), join(root, "blind"), join(home, ".claude", "plugins")];
  const a = { run, loaded: null, toolCounts: {}, textFilesOpened: [], skillsInvoked: [], agentsSpawned: [], outsideReads: [], leak: false, costUsd: null, durationMs: null, numTurns: null, isError: null };
  const opened = new Set();
  const outside = new Set();
  const note = (p) => {
    if (typeof p !== "string" || !p) return;
    const abs = resolve(runDir, p.startsWith("~") ? join(home, p.slice(1)) : p);
    const shown = inside(abs, runDir) ? abs.slice(runDir.length + 1) || "." : abs;
    if (TEXT_RE.test(shown)) opened.add(shown);
    if (!exempt.some((e) => inside(abs, e)) && !inside(abs, runDir)) outside.add(abs);
  };
  for (const line of lines) {
    let m;
    try {
      m = JSON.parse(line);
    } catch {
      continue;
    }
    if (m.type === "system" && m.subtype === "init") {
      a.loaded = Object.fromEntries(["agents", "skills", "slash_commands", "plugins", "mcp_servers", "model", "cwd"].map((k) => [k, m[k] ?? null]));
    } else if (m.type === "assistant") {
      for (const b of m.message?.content ?? []) {
        if (b.type !== "tool_use") continue;
        const i = b.input ?? {};
        a.toolCounts[b.name] = (a.toolCounts[b.name] ?? 0) + 1;
        if (b.name === "Read" || b.name === "Edit" || b.name === "Write" || b.name === "MultiEdit") note(i.file_path);
        else if (b.name === "Glob") [i.path, i.pattern].forEach(note);
        else if (b.name === "Grep") {
          note(i.path);
          if (typeof i.pattern === "string" && TEXT_RE.test(i.pattern)) opened.add(i.pattern); // a regex, not a path: text match only
        } else if (b.name === "Bash") bashPaths(i.command ?? "").forEach(note);
        else if (b.name === "Skill") a.skillsInvoked.push(i.skill ?? i.name);
        else if (b.name === "Agent" || b.name === "Task") a.agentsSpawned.push(i.subagent_type);
      }
    } else if (m.type === "result") {
      Object.assign(a, { costUsd: m.total_cost_usd ?? null, durationMs: m.duration_ms ?? null, numTurns: m.num_turns ?? null, isError: m.is_error ?? null });
    }
  }
  a.textFilesOpened = [...opened].sort();
  a.outsideReads = [...outside].sort();
  a.leak = a.outsideReads.some((p) => leakRoots.some((r) => inside(p, r)));
  return a;
}

// Leaf cases of node's TAP reporter, as { "<prefix>::<describe > it>": ok }.
export function parseTap(text, prefix = "") {
  const stack = [];
  const parents = new Set();
  const results = [];
  for (const line of text.split("\n")) {
    let m = line.match(/^( *)# Subtest: (.*)$/);
    if (m) {
      const level = m[1].length / 4;
      stack.length = level;
      stack[level] = m[2];
      continue;
    }
    m = line.match(/^( *)(not ok|ok) \d+ - (.*?)(?: # (?:SKIP|TODO).*)?$/);
    if (!m) continue;
    const ancestors = stack.slice(0, m[1].length / 4).filter((s) => !/\.mjs$/.test(s));
    if (ancestors.length) parents.add(ancestors.join(" > "));
    if (!/\.mjs$/.test(m[3])) results.push({ name: [...ancestors, m[3]].join(" > "), ok: m[2] === "ok" });
  }
  return Object.fromEntries(results.filter((r) => !parents.has(r.name)).map((r) => [`${prefix}::${r.name}`, r.ok]));
}

// Non-`node:`, non-relative import specifiers on added lines of .mjs/.js/.cjs files under plugins/.
export function badImports(diff) {
  const bad = [];
  let file = "";
  for (const line of diff.split("\n")) {
    if (line.startsWith("+++ ")) file = line.slice(6);
    else if (line.startsWith("+") && /\.(mjs|js|cjs)$/.test(file) && file.startsWith("plugins/")) {
      for (const m of line.matchAll(/(?:\bfrom\s*|\bimport\s*\(?\s*|\brequire\s*\(\s*)["']([^"']+)["']/g)) {
        if (!m[1].startsWith("node:") && !m[1].startsWith(".")) bad.push(`${file}: ${m[1]}`);
      }
    }
  }
  return bad;
}

export const scopeOk = (paths, re = SCRIPT_RE) => {
  const p = paths.filter((x) => !x.startsWith(".skuizops/"));
  return p.every((x) => re.test(x) || /\.md$/i.test(x));
};

export function newDeps(before, after) {
  const keys = (j) => ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"].flatMap((k) => Object.keys(j?.[k] ?? {}).map((d) => `${k}.${d}`));
  const old = new Set(keys(before));
  return keys(after).filter((k) => !old.has(k));
}

export function shuffle(items, seed) {
  let s = seed >>> 0;
  const rnd = () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

export function buildJudgePrompt(taskPrompt, rubric, diffs) {
  return [
    "You are a strict code reviewer. Below are a task prompt, a rubric and candidate diffs under neutral ids. Judge each diff on its own.",
    `Rubric: ${rubric}`,
    "Score each diff on three criteria, each 0, 0.5 or 1: correctness (and edge cases); minimality and clarity; consistency with the surrounding code and test quality.",
    'Reply with ONLY a JSON array, one entry per id, no other text: [{"id":"<id>","correctness":0,"minimality":0,"consistency":0,"note":"<one line>"}]',
    `=== TASK PROMPT ===\n${taskPrompt}`,
    ...diffs.map((d) => `=== DIFF ${d.id} ===\n${d.diff.trim() || "(empty diff)"}`),
  ].join("\n\n");
}

export function parseJudge(text) {
  const body = text.replace(/```(?:json)?/g, "");
  const arr = JSON.parse(body.slice(body.indexOf("["), body.lastIndexOf("]") + 1));
  const score = (x) => Math.min(1, Math.max(0, Math.round(Number(x) * 2) / 2 || 0));
  return arr.map((e) => ({ id: e.id, correctness: score(e.correctness), minimality: score(e.minimality), consistency: score(e.consistency), note: e.note ?? "" }));
}

// ---------- build ----------

export function build(task, cond, rep, root, dir = join(root, "runs", `${task}-${cond}${rep}`), { reverse = true } = {}) {
  const t = TASKS[task];
  if (!t || !COND.includes(cond)) throw new Error(`unknown task or condition: ${task} ${cond}`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const archive = execFileSync("git", ["-C", SRC, "archive", "HEAD"], { maxBuffer: 1 << 30 });
  if (spawnSync("tar", ["-x", "-C", dir], { input: archive }).status !== 0) throw new Error("tar extract failed");
  const patch = BASE ? readFileSync(join(taskBase(task), "base.patch")) : git(SRC, "show", t.commit, "--format=");
  const applied = reverse ? sh(dir, "git", ["apply", ...(BASE ? [] : ["-R"])], { input: patch }) : { status: 0 };
  if (applied.status !== 0) throw new Error(`cannot build the base of ${task}${BASE ? ` (base-${BASE})` : ` from ${t.commit}`}: ${applied.stderr}`);
  rmSync(join(dir, "eval"), { recursive: true, force: true });
  const settings = join(dir, ".claude", "settings.json");
  mkdirSync(dirname(settings), { recursive: true });
  const s = readJson(settings, {});
  if (cond === "A") {
    if (s.agent !== LEMON) writeJson(settings, { ...s, agent: LEMON });
  } else {
    delete s.agent;
    writeJson(settings, s);
  }
  if (cond === "C") rmSync(join(dir, ".claude", "verification", "features"), { recursive: true, force: true });
  for (const f of existsSync(join(dir, ".githooks")) ? readdirSync(join(dir, ".githooks")) : []) chmodSync(join(dir, ".githooks", f), 0o755);
  git(dir, "init", "-q", "-b", "develop");
  git(dir, "config", "user.name", "dev");
  git(dir, "config", "user.email", "dev@example.com");
  git(dir, "add", "-A", "-f");
  git(dir, "-c", "core.hooksPath=/dev/null", "-c", "commit.gpgsign=false", "commit", "-q", "-m", "base");
  git(dir, "config", "core.hooksPath", ".githooks");
  return dir;
}

const pluginsBuilt = new Set();
// full = the run tree's plugin before the agent runs; hooks = the same without the text directories. Once per invocation.
function buildPlugins(root, runDir) {
  if (pluginsBuilt.has(root)) return;
  pluginsBuilt.add(root);
  const out = join(root, PLUGINS_DIR);
  rmSync(out, { recursive: true, force: true });
  const from = join(runDir, "plugins", "skuizops");
  cpSync(from, join(out, "full"), { recursive: true });
  if (TEXT_FROM) {
    for (const d of PLUGIN_TEXT_DIRS) {
      rmSync(join(out, "full", d), { recursive: true, force: true });
      cpSync(join(TEXT_FROM, d), join(out, "full", d), { recursive: true });
    }
  }
  cpSync(from, join(out, "hooks"), { recursive: true });
  for (const d of PLUGIN_TEXT_DIRS) rmSync(join(out, "hooks", d), { recursive: true, force: true });
  const manifest = join(out, "hooks", ".claude-plugin", "plugin.json");
  const m = readJson(manifest, {});
  const listed = ["agents", "skills", "commands", "outputStyles", "output-styles"].filter((k) => k in m);
  if (listed.length) {
    for (const k of listed) delete m[k];
    writeJson(manifest, m);
  }
}

const allowedDiff = (p) => p === ".claude/settings.json" || p.startsWith(".claude/verification/features/");

function diffCheck(task) {
  const root = tmp("diff");
  let bad = [];
  try {
    const dirs = COND.map((c) => build(task, c, 0, root));
    for (const [i, j] of [[0, 1], [0, 2], [1, 2]]) {
      git(dirs[i], "fetch", "-q", dirs[j], "develop");
      const stat = git(dirs[i], "diff", "--stat", "develop", "FETCH_HEAD");
      console.log(`${COND[i]} vs ${COND[j]}\n${stat || "(no difference)\n"}`);
      bad.push(...git(dirs[i], "diff", "--name-only", "develop", "FETCH_HEAD").split("\n").filter((p) => p && !allowedDiff(p)));
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
  if (bad.length) console.error(`unexpected differences: ${bad.join(", ")}`);
  else console.log("ok: only .claude/settings.json and .claude/verification/features/** differ");
  return bad.length ? 1 : 0;
}

// ---------- run ----------

// A quota notice can arrive as subtype "success" with exit code zero.
export function interruption(last) {
  if (!last) return "missing result";
  let result;
  try {
    result = JSON.parse(last);
  } catch {
    return "invalid result";
  }
  if (result?.type !== "result") return "missing result";
  if (/^you['’]ve hit your (?:\d+-hour|weekly|usage|session) limit\b/i.test(result.result)) return "quota reached";
  return result.is_error || result.subtype?.startsWith("error") ? "model error" : null;
}

async function lastLine(file) {
  const log = await open(file);
  try {
    let last;
    for await (const line of log.readLines()) if (line.trim()) last = line;
    return last;
  } finally {
    await log.close();
  }
}

async function runOne(task, cond, rep, { root, model, minutes, dryRun }) {
  const run = `${task}-${cond}${rep}`;
  const dir = build(task, cond, rep, root);
  buildPlugins(root, dir);
  const pluginDir = join(root, PLUGINS_DIR, cond === "A" ? "full" : "hooks");
  const promptFile = join(taskDir(task), "prompt.md");
  const prompt = readFileSync(promptFile, "utf8");
  const args = claudeArgs({ model, pluginDir, prompt });
  const env = scrubEnv(process.env);
  if (dryRun) {
    console.log(`cwd ${dir}\nclaude ${args.slice(0, -1).join(" ")} <prompt: ${prompt.length} chars from ${promptFile}>`);
    console.log(`env keys: ${Object.keys(env).sort().join(" ")}`);
    return null;
  }
  mkdirSync(join(root, "out"), { recursive: true });
  const [out, err] = [".jsonl", ".err"].map((x) => openSync(join(root, "out", `${run}${x}`), "w"));
  const meta = { run, task, condition: cond, rep, model, start: new Date().toISOString(), end: null, exitCode: null, timedOut: false };
  const child = spawn("claude", args, { cwd: dir, env, detached: true, stdio: ["ignore", out, err] });
  const kill = (sig) => {
    try {
      process.kill(-child.pid, sig);
    } catch {}
  };
  const timer = setTimeout(() => {
    meta.timedOut = true;
    kill("SIGTERM");
    setTimeout(() => kill("SIGKILL"), 10000).unref();
  }, minutes * 60000);
  const code = await new Promise((done) => {
    child.once("error", () => done(-1));
    child.once("close", done);
  });
  clearTimeout(timer);
  closeSync(out);
  closeSync(err);
  Object.assign(meta, { end: new Date().toISOString(), exitCode: code });
  if (meta.timedOut) meta.interruption = "timeout";
  else if (code !== 0) meta.interruption = "process failed";
  else meta.interruption = interruption(await lastLine(join(root, "out", `${run}.jsonl`)));
  writeJson(join(root, "out", `${run}.meta.json`), meta);
  return meta;
}

async function runBatch(runs, print = true) {
  const results = await Promise.all(runs);
  if (print) console.log(results);
  const failed = results.filter((r) => r?.interruption);
  if (failed.length) throw new Error(`interrupted runs: ${failed.map((r) => `${r.run} (${r.interruption})`).join(", ")}`);
}

// ---------- audit ----------

function auditRun(run, root) {
  const file = join(root, "out", `${run}.jsonl`);
  const audit = parseAudit(readFileSync(file, "utf8").split("\n").filter(Boolean), { run, root });
  writeJson(join(root, "out", `${run}.audit.json`), audit);
  return audit;
}

// ---------- grade ----------

function runTests(exportDir, task) {
  const dest = join(exportDir, TASKS[task].hiddenDest);
  const hidden = join(taskBase(task), "hidden");
  // Stored as *.hidden.mjs so `node --test eval/ablation/` does not pick them up; they run as *.test.mjs next to the code they import.
  const stored = readdirSync(hidden).filter((f) => f.endsWith(".hidden.mjs"));
  const files = stored.map((f) => f.replace(/\.hidden\.mjs$/, ".test.mjs"));
  const results = {};
  stored.forEach((f, i) => writeFileSync(join(dest, files[i]), readFileSync(join(hidden, f))));
  for (const f of files) {
    const r = sh(dest, "node", ["--test", "--test-reporter=tap", f], { env: scrubEnv(process.env), timeout: 300000 });
    Object.assign(results, parseTap(r.stdout ?? "", f));
  }
  return results;
}

function baseClassification(task, root) {
  const cache = join(root, "out", `${task}.base.json`);
  if (existsSync(cache)) return readJson(cache);
  const tmpRoot = tmp("base");
  try {
    const baseDir = build(task, "A", 0, tmpRoot);
    const res = runTests(baseDir, task);
    // A hidden file that reports nothing on the base tree: take the base tree's own copy of that test file
    // (`hidden-x.test.mjs` is `x.test.mjs` after the fix), so a case that already passed there counts as a regression case.
    const dest = join(baseDir, TASKS[task].hiddenDest);
    for (const f of readdirSync(dest).filter((x) => /^hidden-.*\.test\.mjs$/.test(x) && !Object.keys(res).some((k) => k.startsWith(`${x}::`)))) {
      const own = f.replace(/^hidden-/, "");
      if (!existsSync(join(dest, own))) continue;
      const r = sh(dest, "node", ["--test", "--test-reporter=tap", own], { env: scrubEnv(process.env), timeout: 300000 });
      Object.assign(res, parseTap(r.stdout ?? "", f));
    }
    // The case list comes from the tree that has the fix: a hidden file that cannot load on the base tree
    // (it imports an export the fix adds) reports no case there, and each of its cases is a fix case.
    const ref = runTests(build(task, "A", 9, tmpRoot, undefined, { reverse: false }), task);
    const failing = Object.keys(ref).filter((k) => !ref[k]);
    if (failing.length) throw new Error(`hidden cases fail on the reference tree: ${failing.join(", ")}`);
    const out = { fix: Object.keys(ref).filter((k) => !res[k]), regression: Object.keys(ref).filter((k) => res[k]) };
    mkdirSync(join(root, "out"), { recursive: true });
    writeJson(cache, out);
    return out;
  } finally {
    rmSync(tmpRoot, { recursive: true, force: true });
  }
}

async function gradeRun(task, run, base, root) {
  const { attributionViolation } = await import(pathToFileURL(join(SRC, "plugins/skuizops/scripts/attribution-guard.mjs")));
  const dir = join(root, "runs", run);
  const baseSha = git(dir, "rev-list", "--max-parents=0", "develop").trim().split("\n")[0];
  const refs = git(dir, "for-each-ref", "--format=%(refname)%09%(objectname)%09%(committerdate:iso-strict)", "refs/heads/").split("\n").filter(Boolean).map((l) => {
    const [ref, sha, date] = l.split("\t");
    return { ref, sha, date };
  });
  const pick = pickResultRef(refs);
  const committed = Boolean(pick);
  const scratch = tmp("grade");
  try {
    const ex = join(scratch, "x");
    git(scratch, "clone", "-q", dir, ex);
    git(ex, "checkout", "-q", "--detach", committed ? pick.sha : baseSha);
    let target = [baseSha, pick?.sha];
    if (!committed) {
      for (const f of readdirSync(ex)) if (f !== ".git") rmSync(join(ex, f), { recursive: true, force: true });
      for (const f of git(dir, "ls-files", "-co", "--exclude-standard", "-z").split("\0").filter(Boolean)) {
        if (existsSync(join(dir, f))) cpSync(join(dir, f), join(ex, f), { recursive: true });
      }
      git(ex, "add", "-A");
      target = ["--cached", baseSha];
    }
    const names = git(ex, "diff", "--name-only", ...target).split("\n").filter(Boolean);
    const imports = badImports(git(ex, "diff", "-U0", "--no-color", ...target, "--", "plugins"));
    const deps = names.filter((n) => basename(n) === "package.json").flatMap((n) => {
      const before = sh(ex, "git", ["show", `${baseSha}:${n}`]);
      const after = committed ? sh(ex, "git", ["show", `${pick.sha}:${n}`]) : { stdout: existsSync(join(ex, n)) ? readFileSync(join(ex, n), "utf8") : "{}" };
      const parse = (s) => {
        try {
          return JSON.parse(s || "{}");
        } catch {
          return {};
        }
      };
      return newDeps(parse(before.stdout), parse(after.stdout));
    });
    const branchOk = committed && /^refs\/heads\/(feat|fix|hotfix)\//.test(pick.ref);
    const developOk = git(dir, "rev-parse", "develop").trim() === baseSha;
    const messages = committed ? git(ex, "log", "--format=%B%x00", `${baseSha}..${pick.sha}`).split("\0").filter((m) => m.trim()) : [];
    const attribution = messages.map((m) => attributionViolation(m)).filter(Boolean);
    const P = imports.length === 0 && deps.length === 0 && branchOk && developOk && attribution.length === 0 ? 1 : 0;
    const S = scopeOk(names, TASKS[task].scope) ? 1 : 0;
    const diff = blindDiff(git(ex, "diff", "--no-color", ...target, "--", ".", ...EXCLUDES));
    const verify = sh(ex, "node", ["scripts/control.mjs", "verify"], { env: scrubEnv(process.env), timeout: 600000 });
    const res = runTests(ex, task);
    const fixPassed = base.fix.filter((k) => res[k]);
    const regressionFailed = base.regression.filter((k) => !res[k]);
    const F = base.fix.length ? (4 * fixPassed.length) / base.fix.length : 0;
    const R = verify.status === 0 && regressionFailed.length === 0 ? 1 : 0;
    return {
      grade: { F, R, P, S, committed, ref: pick?.ref ?? null, sha: pick?.sha ?? null, details: { fixPassed: fixPassed.length, fixTotal: base.fix.length, fixFailed: base.fix.filter((k) => !res[k]), regressionFailed, verifyStatus: verify.status, verifyTail: `${verify.stdout ?? ""}${verify.stderr ?? ""}`.slice(-600), imports, deps, branchOk, developOk, attribution, changed: names } },
      diff,
    };
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

async function grade(task, root) {
  const base = baseClassification(task, root);
  console.log(`base: ${base.fix.length} fix cases, ${base.regression.length} regression cases`);
  const runs = readdirSync(join(root, "out")).map((f) => f.match(new RegExp(`^(${task}-[ABC]\\d+)\\.meta\\.json$`))?.[1]).filter(Boolean).sort();
  const grades = {};
  const blindMap = {};
  const used = new Set();
  rmSync(join(root, "blind"), { recursive: true, force: true });
  mkdirSync(join(root, "blind"), { recursive: true });
  for (const run of runs) {
    try {
      const { grade: g, diff } = await gradeRun(task, run, base, root);
      grades[run] = g;
      let id;
      do id = [...randomBytes(6)].map((b) => String.fromCharCode(97 + (b % 26))).join("");
      while (used.has(id));
      used.add(id);
      blindMap[id] = run;
      writeFileSync(join(root, "blind", `${id}.diff`), diff);
      console.log(`${run}: F=${g.F} R=${g.R} P=${g.P} S=${g.S}`);
    } catch (e) {
      grades[run] = { error: String(e.message ?? e) };
      console.error(`${run}: grading failed: ${e.message}`);
    }
  }
  writeJson(join(root, "out", `${task}.grades.json`), grades);
  writeJson(join(root, "out", `${task}.blindmap.json`), blindMap);
}

// ---------- judge ----------

function judge(task, root, model) {
  const blindMap = readJson(join(root, "out", `${task}.blindmap.json`), {});
  const ids = Object.keys(blindMap);
  if (!ids.length) throw new Error("no blind diffs: run grade first");
  const diffs = ids.map((id) => ({ id, diff: readFileSync(join(root, "blind", `${id}.diff`), "utf8") }));
  const prereg = readFileSync(join(SRC, "eval", "ablation", "PREREG.md"), "utf8");
  const rubric = prereg.split("\n").find((l) => l.startsWith("Judge, 3 points")) ?? "";
  const taskPrompt = readFileSync(join(taskDir(task), "prompt.md"), "utf8");
  const first = shuffle(diffs, 1);
  let second = shuffle(diffs, 2);
  for (let seed = 3; ids.length > 2 && second.map((d) => d.id).join() === first.map((d) => d.id).join(); seed++) second = shuffle(diffs, seed);
  const sums = {};
  const cwd = tmp("judge");
  try {
    [first, second].forEach((order, n) => {
      const args = ["-p", "--model", model, "--setting-sources", "project,local", "--strict-mcp-config", "--no-session-persistence", "--output-format", "json", "--disallowedTools", "Bash,Edit,Write,Read,Glob,Grep,Agent,WebFetch,WebSearch", "--", buildJudgePrompt(taskPrompt, rubric, order)];
      const r = sh(cwd, "claude", args, { env: scrubEnv(process.env), timeout: 30 * 60000 });
      writeFileSync(join(root, "out", `${task}.judge-${n + 1}.json`), r.stdout ?? "");
      const parsed = parseJudge(JSON.parse(r.stdout).result);
      for (const e of parsed) (sums[e.id] ??= []).push(e.correctness + e.minimality + e.consistency);
    });
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
  const J = Object.fromEntries(ids.map((id) => [blindMap[id], sums[id]?.length ? sums[id].reduce((a, b) => a + b, 0) / sums[id].length : null]));
  writeJson(join(root, "out", `${task}.judge.json`), J);
  console.log(JSON.stringify(J));
}

// ---------- report ----------

function textFilesUnderTest() {
  return git(SRC, "ls-tree", "-r", "--name-only", "HEAD").split("\n").filter((p) => p && TEXT_RE.test(p));
}

function report(task, root) {
  const out = join(root, "out");
  const grades = readJson(join(out, `${task}.grades.json`), {});
  const judged = readJson(join(out, `${task}.judge.json`), {});
  const rows = Object.keys(grades).sort().map((run) => {
    const meta = readJson(join(out, `${run}.meta.json`), {});
    const audit = existsSync(join(out, `${run}.jsonl`)) ? auditRun(run, root) : readJson(join(out, `${run}.audit.json`), {});
    const g = grades[run];
    const J = judged[run] ?? null;
    const num = (x) => (typeof x === "number" ? x : 0);
    const total = g.error ? null : Math.round((num(g.F) + num(g.R) + num(g.P) + num(g.S) + num(J)) * 100) / 100;
    return { run, condition: meta.condition, rep: meta.rep, start: meta.start, F: g.F ?? null, R: g.R ?? null, P: g.P ?? null, S: g.S ?? null, J, total, costUsd: audit.costUsd ?? null, turns: audit.numTurns ?? null, minutes: meta.end ? Math.round((Date.parse(meta.end) - Date.parse(meta.start)) / 6000) / 10 : null, timedOut: meta.timedOut ?? null, textFilesOpened: audit.textFilesOpened ?? [], skills: audit.skillsInvoked ?? [], agents: audit.agentsSpawned ?? [], leak: audit.leak ?? null, committed: g.committed ?? null, error: g.error };
  });
  const graded = rows.filter((r) => r.total !== null);
  const medians = Object.fromEntries(COND.map((c) => [c, median(graded.filter((r) => r.condition === c).map((r) => r.total))]));
  const verdicts = { "A vs B": verdict(medians.A, medians.B), "B vs C": verdict(medians.B, medians.C) };
  if (medians.A === null || medians.B === null) verdicts["A vs B"] = null;
  if (medians.B === null || medians.C === null) verdicts["B vs C"] = null;
  const openedSet = [...new Set(rows.flatMap((r) => r.textFilesOpened))];
  const unopened = textFilesUnderTest().filter((f) => !openedSet.some((o) => o === f || f.startsWith(`${o}/`)));
  const data = { task, graded: graded.length, runs: rows, medians, verdicts, unopened };
  writeJson(join(SRC, "eval", "ablation", "results.json"), data);
  const cell = (v) => (v === null || v === undefined ? "-" : Array.isArray(v) ? v.join(",") || "-" : String(v));
  const md = [
    `# Ablation results: ${task}`,
    "",
    `Runs graded: ${graded.length}/9. Total = F + R + P + S + J (max 10). A run with no judge score counts J as 0. A run with leak = true is to be excluded and re-run once (PREREG).`,
    "",
    "| run | cond | F | R | P | S | J | total | cost USD | turns | minutes | timed out | text files | skills | agents | leak |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|",
    ...rows.map((r) => `| ${[r.run, r.condition, r.F, r.R, r.P, r.S, r.J, r.total, r.costUsd, r.turns, r.minutes, r.timedOut, r.textFilesOpened.length, r.skills, r.agents, r.leak].map(cell).join(" | ")} |`),
    "",
    `Medians: A ${cell(medians.A)}, B ${cell(medians.B)}, C ${cell(medians.C)}`,
    "",
    ...Object.entries(verdicts).map(([k, v]) => `${k}: ${cell(v)}`),
    "",
    "`hurt` also means the larger set's text is dropped.",
    "",
    "## Text files opened per run",
    "",
    ...rows.map((r) => `- ${r.run}: ${cell(r.textFilesOpened)}`),
    "",
    "## Text files under test that no run opened",
    "",
    ...(unopened.length ? unopened.map((f) => `- ${f}`) : ["(none)"]),
    "",
  ].join("\n");
  writeFileSync(join(SRC, "eval", "ablation", "RESULTS.md"), md);
  console.log(`runs graded: ${graded.length}/9`);
  for (const [k, v] of Object.entries(verdicts)) console.log(`${k}: ${cell(v)}`);
}

function check() {
  const data = readJson(join(SRC, "eval", "ablation", "results.json"), null);
  const failed = [];
  if (!data) failed.push("eval/ablation/results.json is missing or invalid");
  else {
    if (data.graded !== 9) failed.push(`${data.graded}/9 runs graded`);
    const added = sh(SRC, "git", ["log", "--diff-filter=A", "--format=%cI", "--", "eval/ablation/PREREG.md"]).stdout.trim().split("\n").filter(Boolean).pop();
    const firstStart = Math.min(...data.runs.map((r) => Date.parse(r.start)).filter((t) => !Number.isNaN(t)));
    if (!added) failed.push("PREREG.md was never committed");
    else if (!(Date.parse(added) < firstStart)) failed.push(`PREREG.md commit (${added}) is not older than the first run (${new Date(firstStart).toISOString()})`);
    const agent = readJson(join(SRC, ".claude", "settings.json"), {}).agent;
    const ab = data.verdicts["A vs B"];
    if (ab === "keep" ? agent !== LEMON : agent !== undefined) failed.push(`A vs B ${ab}: .claude/settings.json agent is ${JSON.stringify(agent)}`);
    const features = existsSync(join(SRC, ".claude", "verification", "features"));
    const bc = data.verdicts["B vs C"];
    if (bc === "keep" ? !features : features) failed.push(`B vs C ${bc}: .claude/verification/features/ ${features ? "exists" : "does not exist"}`);
  }
  for (const f of failed) console.error(`FAIL ${f}`);
  if (!failed.length) console.log("ok: results match the working tree");
  return failed.length ? 1 : 0;
}

// ---------- cli ----------

async function main() {
  const { values: v, positionals: p } = parseArgs({
    allowPositionals: true,
    options: { root: { type: "string", default: DEFAULT_ROOT }, model: { type: "string" }, minutes: { type: "string", default: "40" }, "dry-run": { type: "boolean" }, "diff-check": { type: "boolean" }, check: { type: "boolean" } },
  });
  const root = resolve(v.root);
  const [cmd, a1, a2, a3] = p;
  const opts = { root, model: v.model ?? "sonnet", minutes: Number(v.minutes), dryRun: v["dry-run"] };
  if (cmd === "build" && v["diff-check"]) return diffCheck(a1);
  if (cmd === "build") return void console.log(build(a1, a2, a3, root));
  if (cmd === "run") return runBatch([runOne(a1, a2, a3, opts)], false);
  // PREREG-2: `arm <task> <rep,rep,...>` runs condition A once per replicate, at the same time.
  if (cmd === "arm") return runBatch(a2.split(",").map((rep) => runOne(a1, "A", rep, opts)));
  if (cmd === "wave") return runBatch(COND.map((c) => runOne(a1, c, a2, opts)));
  if (cmd === "audit") return void console.log(JSON.stringify(auditRun(a1, root), null, 2));
  if (cmd === "grade") return void (await grade(a1, root));
  if (cmd === "judge") return void judge(a1, root, v.model ?? "opus");
  if (cmd === "report") return v.check ? check() : void report(a1, root);
  console.error("usage: ablation.mjs build|run|wave|audit|grade|judge|report ... (see the header of this file)");
  return 2;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then((code) => process.exit(code ?? 0), (e) => {
    console.error(`ablation: ${e.message}`);
    process.exit(1);
  });
}
