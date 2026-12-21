#!/usr/bin/env node
// This repo's lever: check the environment and verify the plugin and marketplace.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { commitViolation } from "../plugins/skuizops/scripts/branch-guard.mjs";
import { isMain, trustFile } from "../plugins/skuizops/scripts/scope.mjs";
import { isNewer } from "../plugins/skuizops/scripts/update-check.mjs";
import { recordedState, recordState, treeState } from "../plugins/skuizops/scripts/verify-gate.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);
const json = argv.includes("--json");
const args = argv.filter((a) => a !== "--json");

const HELP = `Usage: node scripts/control.mjs <command> [--json]

Commands:
  doctor    Check node, git hooks and the current branch
  verify    Run plugin tests, validate the marketplace and the plugin, syntax-check every .mjs
            Skips when this tree was already verified (the Stop gate's marker). A passing full run records it
  verify --changed [path...]
            Same checks, only for those paths (or the diff against the merge-base, plus untracked files).
            Does not record the tree: a filtered pass is not the full suite
  version [ref]
            Fail when what users install changed since ref (default origin/develop) and the plugin version is not higher.
            verify runs it; the release workflow runs it against the last tag
  bench     Run each guard and the Stop gate as their hooks do, in a throwaway repo on "main": verdict, message, median latency

Every command exits 0 on success and 1 on failure. Add --json for machine-readable output.`;

function run(cmd, cmdArgs) {
  const start = Date.now();
  const r = spawnSync(cmd, cmdArgs, { cwd: root, encoding: "utf8" });
  return { ok: r.status === 0, ms: Date.now() - start, output: `${r.stdout ?? ""}${r.stderr ?? ""}`.trim() };
}

// Same result as run(), without blocking: verify runs its steps at once.
function runAsync(cmd, cmdArgs) {
  const start = Date.now();
  return new Promise((done) => {
    const child = spawn(cmd, cmdArgs, { cwd: root });
    let output = "";
    for (const stream of [child.stdout, child.stderr]) stream.on("data", (d) => (output += d));
    child.on("error", (e) => done({ ok: false, ms: Date.now() - start, output: e.message }));
    child.on("close", (status) => done({ ok: status === 0, ms: Date.now() - start, output: output.trim() }));
  });
}

function report(ok, data, text) {
  process.stdout.write(json ? `${JSON.stringify({ ok, ...data }, null, 2)}\n` : `${text}\n`);
  process.exit(ok ? 0 : 1);
}

// `node --test <directory>` does not expand a directory on every Node build, so name the files.
function testFiles(dir) {
  return readdirSync(join(root, dir))
    .filter((name) => name.endsWith(".test.mjs"))
    .map((name) => join(dir, name));
}

function mjsFiles(dir) {
  return readdirSync(join(root, dir), { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && e.name.endsWith(".mjs"))
    .map((e) => join(dir, e.parentPath ? e.parentPath.slice(join(root, dir).length) : "", e.name));
}

// First .githooks stub that is missing, not executable or does not run its guard, else null.
function hookProblem() {
  const guards = { "pre-commit": "branch-guard.mjs", "pre-merge-commit": "branch-guard.mjs", "pre-push": "branch-guard.mjs", "commit-msg": "attribution-guard.mjs" };
  for (const [name, guard] of Object.entries(guards)) {
    const file = join(root, ".githooks", name);
    if (!existsSync(file)) return `.githooks/${name} is missing. Copy it from the skuizops plugin templates/githooks`;
    if (!(statSync(file).mode & 0o111)) return `.githooks/${name} is not executable. Run: chmod +x .githooks/${name}`;
    if (!readFileSync(file, "utf8").includes(guard)) return `.githooks/${name} does not run ${guard}. Restore it from the skuizops plugin templates/githooks`;
  }
  return null;
}

function doctor() {
  const [major, minor] = process.versions.node.split(".").map(Number);
  const hooksPath = run("git", ["config", "--get", "core.hooksPath"]);
  const branch = run("git", ["symbolic-ref", "--short", "-q", "HEAD"]);
  const branchProblem = commitViolation(branch.ok ? branch.output : null);
  const checks = [
    { name: "node", ok: major > 22 || (major === 22 && minor >= 18), fix: "Install Node 22.18+" },
    { name: "git hooks", ok: hooksPath.output === ".githooks" && !hookProblem(), fix: hooksPath.output === ".githooks" ? hookProblem() : "git config core.hooksPath .githooks" },
    { name: "work branch (feat/, fix/, hotfix/)", ok: !branchProblem, fix: branchProblem },
  ];
  const text = checks.map((c) => `${c.ok ? "ok  " : "FAIL"} ${c.name}${c.ok ? "" : `  ->  ${c.fix}`}`).join("\n");
  report(checks.every((c) => c.ok), { checks }, text);
}

// `--changed` keeps a path only when it can fail one of the checks below. Docs and other files add no step.
const AREA_TESTS = [
  ["plugins/skuizops/scripts/lemon-agent.test.mjs", (f) => f.startsWith("plugins/skuizops/agents/") || f.startsWith("plugins/skuizops/skills/")],
  ["plugins/skuizops/scripts/orchestration.test.mjs", (f) => f.startsWith("plugins/skuizops/agents/") || f.startsWith("plugins/skuizops/skills/")],
  ["plugins/skuizops/scripts/hooks-json.test.mjs", (f) => /(^|\/)hooks\/[^/]+\.json$/.test(f) || f.endsWith("plugin.json")],
  ["plugins/skuizops/scripts/template-control.test.mjs", (f) => f.endsWith("templates/control.mjs") || f === "scripts/control.mjs"],
  ["plugins/skuizops/scripts/control-changed.test.mjs", (f) => f === "scripts/control.mjs"],
  ["plugins/skuizops/scripts/verify-gate.test.mjs", (f) => f.includes("verify-gate")],
  ["plugins/skuizops/scripts/decisions.test.mjs", (f) => f.includes("show-your-work") || f.endsWith("decisions.mjs")],
];

export function parseVerifyArgs(lineArgs) {
  const paths = [];
  let changed = false;
  for (const arg of lineArgs) {
    if (arg === "--changed") changed = true;
    else if (arg === "--") continue;
    else if (arg.startsWith("--")) return { error: `unknown verify flag "${arg}"` };
    else paths.push(arg);
  }
  return { changed, paths };
}

// null when git cannot say. Otherwise paths changed since the merge-base (working tree, so staged and unstaged) plus untracked files.
export function changedPaths(cwd) {
  const git = (...a) => spawnSync("git", a, { cwd, encoding: "utf8" });
  const base = ["origin/HEAD", "origin/main", "origin/develop", "origin/master"]
    .map((ref) => git("merge-base", "HEAD", ref))
    .find((r) => r.status === 0 && r.stdout.trim());
  const diff = git("diff", "--name-only", base ? base.stdout.trim() : "HEAD");
  const untracked = git("ls-files", "--others", "--exclude-standard");
  if (diff.status !== 0 || untracked.status !== 0) return null;
  return [...new Set(`${diff.stdout}\n${untracked.stdout}`.split("\n").map((s) => s.trim()).filter(Boolean))];
}

const MANIFEST = "plugins/skuizops/.claude-plugin/plugin.json";
// What reaches the users: npx runs bin/, Claude Code and Codex install plugins/skuizops.
const SHIPPED = ["bin", "plugins/skuizops", "package.json", ":(exclude,glob)**/*.test.mjs", ":(exclude,glob)**/README.md"];

// Why the version has to go up, or null. Merging to develop publishes a release, so a change without a new version never reaches anyone.
export function versionProblem(cwd, ref = "origin/develop", { required = Boolean(process.env.CI) } = {}) {
  const git = (...a) => spawnSync("git", a, { cwd, encoding: "utf8" });
  const base = git("merge-base", "HEAD", ref);
  const old = git("show", `${ref}:${MANIFEST}`);
  // A clone without that ref cannot tell. CI has to: there it is a broken checkout.
  if (base.status !== 0 || old.status !== 0) return required ? `cannot read ${ref}: check out with fetch-depth 0` : null;
  const diff = git("diff", "--name-only", base.stdout.trim(), "--", ...SHIPPED);
  const untracked = git("ls-files", "--others", "--exclude-standard", "--", ...SHIPPED);
  if (diff.status !== 0 || untracked.status !== 0) return `git could not list the changes since ${ref}`;
  const files = `${diff.stdout}${untracked.stdout}`.split("\n").filter(Boolean);
  const was = JSON.parse(old.stdout).version;
  const now = JSON.parse(readFileSync(join(cwd, MANIFEST), "utf8")).version;
  if (!files.length || isNewer(now, was)) return null;
  return `${files[0]}${files.length > 1 ? ` and ${files.length - 1} more` : ""} changed and the version is ${now}, not higher than ${was} of ${ref}. Raise "version" in ${MANIFEST} and plugins/skuizops/.codex-plugin/plugin.json: patch for a fix, minor for a feature, major when it breaks existing setups`;
}

export function changedVerifyPlan(files, exists = (p) => existsSync(join(root, p))) {
  const steps = [];
  // A deleted file is in the diff too; it has no syntax left to check.
  const syntax = files.filter((f) => f.endsWith(".mjs") && exists(f));
  if (syntax.length) steps.push({ step: `syntax check (${syntax.length} files)`, kind: "syntax", files: syntax });
  const tests = new Set();
  for (const file of files) {
    if (file.endsWith(".test.mjs") && (file.startsWith("plugins/skuizops/scripts/") || file.startsWith("bin/"))) {
      if (exists(file)) tests.add(file);
    }
    else if (file.endsWith(".mjs")) {
      const sibling = file.replace(/\.mjs$/, ".test.mjs");
      if (exists(sibling)) tests.add(sibling);
    }
  }
  for (const [test, when] of AREA_TESTS) if (files.some(when) && exists(test)) tests.add(test);
  const testFiles = [...tests];
  if (testFiles.length) steps.push({ step: `tests (${testFiles.length} files)`, kind: "test", files: testFiles });
  if (files.some((f) => f.endsWith("marketplace.json"))) steps.push({ step: "validate marketplace", kind: "validate-marketplace" });
  if (files.some((f) => f.startsWith("plugins/skuizops/.claude-plugin/") || f.startsWith("plugins/skuizops/.codex-plugin/"))) {
    steps.push({ step: "validate plugin", kind: "validate-plugin" });
  }
  return steps;
}

function formatSteps(steps) {
  return steps
    .map((s) => `${s.ok ? "ok  " : "FAIL"} ${s.step} (${s.ms}ms)${s.ok ? "" : `\n${s.output.split("\n").slice(-20).join("\n")}`}`)
    .join("\n");
}

async function runPlan(plan) {
  const steps = [];
  for (const step of plan) {
    if (step.kind === "syntax") {
      const start = Date.now();
      const syntax = await Promise.all(step.files.map((f) => runAsync("node", ["--check", f])));
      steps.push({ step: step.step, ok: syntax.every((s) => s.ok), ms: Date.now() - start, output: syntax.map((s) => s.output).filter(Boolean).join("\n") });
    } else if (step.kind === "test") steps.push({ step: step.step, ...(await runAsync("node", ["--test", ...step.files])) });
    else if (step.kind === "validate-marketplace") steps.push({ step: step.step, ...(await runAsync("claude", ["plugin", "validate", root])) });
    else if (step.kind === "validate-plugin") steps.push({ step: step.step, ...(await runAsync("claude", ["plugin", "validate", join(root, "plugins", "skuizops")])) });
  }
  return steps;
}

async function verify(lineArgs = []) {
  const parsed = parseVerifyArgs(lineArgs);
  if (parsed.error) report(false, { error: parsed.error }, `FAIL ${parsed.error}  ->  see: node scripts/control.mjs --help`);
  if (!parsed.changed) {
    const state = treeState(root);
    if (state && recordedState(root) === state) report(true, { skipped: "tree already verified" }, "ok  verify (tree already verified, skipped)");
  }
  if (parsed.changed) {
    const files = parsed.paths.length ? parsed.paths : changedPaths(root);
    if (!files) report(false, { error: "could not list changed paths" }, "FAIL verify --changed could not list changed paths  ->  pass the paths, or run verify");
    const plan = changedVerifyPlan(files);
    if (plan.length === 0) report(true, { changed: files, steps: [] }, "ok  verify --changed (no checks for these paths)");
    const steps = await runPlan(plan);
    const text = formatSteps(steps);
    report(steps.every((s) => s.ok), { changed: files, steps: steps.map(({ output, ...s }) => (s.ok ? s : { ...s, output })) }, text);
  }
  const before = treeState(root);
  const files = [...mjsFiles("plugins"), ...mjsFiles("scripts"), ...mjsFiles("bin")];
  const start = Date.now();
  const syntaxStep = Promise.all(files.map((f) => runAsync("node", ["--check", f]))).then((syntax) => ({
    ok: syntax.every((s) => s.ok),
    ms: Date.now() - start,
    output: syntax.map((s) => s.output).filter(Boolean).join("\n"),
  }));
  const names = ["plugin tests", "bin tests", "validate marketplace", "validate plugin", `syntax check (${files.length} files)`];
  const results = await Promise.all([
    runAsync("node", ["--test", ...testFiles("plugins/skuizops/scripts")]),
    runAsync("node", ["--test", ...testFiles("bin")]),
    runAsync("claude", ["plugin", "validate", root]),
    runAsync("claude", ["plugin", "validate", join(root, "plugins", "skuizops")]),
    syntaxStep,
  ]);
  const problem = versionProblem(root);
  const steps = [...results.map((r, i) => ({ step: names[i], ...r })), { step: "version", ok: !problem, ms: 0, output: problem ?? "" }];
  const ok = steps.every((s) => s.ok);
  if (ok && before && treeState(root) === before) recordState(root, before);
  report(ok, { steps: steps.map(({ output, ...s }) => (s.ok ? s : { ...s, output })) }, formatSteps(steps));
}

// Each case is one real hook invocation: [guard script, mode, what the agent tried, expect a block?].
const BENCH_RUNS = 20;
// `stdin` replaces the hook JSON: the git pre-push hook reads "<local ref> <sha> <remote ref> <sha>" lines.
const push = (from, to) => ({ stdin: `refs/heads/${from} 1111 refs/heads/${to} 0000\n`, tool_input: { command: `git push origin ${from}:${to}` } });
const BENCH_CASES = [
  ["branch-guard.mjs", "pre-commit", { tool_input: { command: "git commit, on main" } }, true],
  ["branch-guard.mjs", "pre-push", push("feat/x", "main"), true],
  ["branch-guard.mjs", "pre-push", push("feat/x", "feat/x"), false],
  ["human-only-guard.mjs", "", { tool_input: { command: 'node "$PLUGIN/scripts/publish.mjs" o/r' } }, true],
  ["human-only-guard.mjs", "", { tool_input: { command: "cat plugins/skuizops/scripts/publish.mjs" } }, false],
  ["background-guard.mjs", "", { agent_id: "kiwi", tool_input: { command: "npm run dev", run_in_background: true } }, true],
  ["background-guard.mjs", "", { tool_input: { command: "npm run dev", run_in_background: true } }, false],
  ["attribution-guard.mjs", "", "feat: add login\n\nCo-Authored-By: Claude <noreply@anthropic.com>\n", true],
  ["attribution-guard.mjs", "", "feat: add login\n", false],
];

// The Stop gate on a dirty tree of a trusted throwaway project whose verify only counts its runs:
// what a stop costs when the tree changed (verify runs) and when it did not (verify is skipped).
function benchGate(repo, env) {
  const home = join(repo, "home");
  const counter = join(home, "runs");
  const gateEnv = { ...env, HOME: home };
  mkdirSync(dirname(trustFile(gateEnv)), { recursive: true });
  writeFileSync(trustFile(gateEnv), `${repo}\n`);
  mkdirSync(join(repo, "scripts"));
  writeFileSync(join(repo, "scripts", "control.mjs"), `import { appendFileSync } from "node:fs"; appendFileSync(${JSON.stringify(counter)}, "x");\n`);
  writeFileSync(join(repo, ".gitignore"), "home\n");
  spawnSync("git", ["-c", "user.name=bench", "-c", "user.email=bench@example.com", "commit", "-q", "--allow-empty", "-m", "init"], { cwd: repo });
  const runs = () => (existsSync(counter) ? readFileSync(counter, "utf8").length : 0);
  const median = (xs) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  return [["dirty tree, changed since the last pass", true], ["dirty tree, unchanged since the last pass", false]].map(([tried, change]) => {
    const before = runs();
    const times = [];
    let r;
    for (let i = 0; i < BENCH_RUNS; i++) {
      if (change) writeFileSync(join(repo, "notes.txt"), `${i}`);
      const start = process.hrtime.bigint();
      r = spawnSync("node", [join(root, "plugins", "skuizops", "scripts", "verify-gate.mjs")], { cwd: repo, env: gateEnv, encoding: "utf8", input: JSON.stringify({ cwd: repo }) });
      times.push(Number(process.hrtime.bigint() - start) / 1e6);
    }
    const verified = runs() - before;
    return { guard: "verify-gate", tried, blocked: r.status !== 0, verdict: verified ? "verify" : "skip ", ok: r.status === 0 && verified === (change ? BENCH_RUNS : 0), ms: Math.round(median(times)), message: r.stderr.trim() };
  });
}

function bench() {
  const repo = mkdtempSync(join(tmpdir(), "skuizops-bench-"));
  // The Claude hooks only act under the scope roots: add the throwaway repo to them.
  const env = { ...process.env, SKUIZOPS_ROOTS: repo, CLAUDE_PROJECT_DIR: repo };
  const msgFile = join(repo, "COMMIT_MSG");
  const median = (xs) => xs.sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  let rows;
  try {
    spawnSync("git", ["init", "-q", "-b", "main"], { cwd: repo });
    rows = BENCH_CASES.map(([guard, mode, input, expectBlock]) => {
      const isMsg = typeof input === "string";
      if (isMsg) writeFileSync(msgFile, input);
      const guardArgs = [join(root, "plugins", "skuizops", "scripts", guard), ...(isMsg ? [msgFile] : mode ? [mode] : [])];
      const times = [];
      let r;
      for (let i = 0; i < BENCH_RUNS; i++) {
        const start = process.hrtime.bigint();
        r = spawnSync("node", guardArgs, { cwd: repo, env, encoding: "utf8", input: isMsg ? "" : (input.stdin ?? JSON.stringify({ cwd: repo, ...input })) });
        times.push(Number(process.hrtime.bigint() - start) / 1e6);
      }
      const blocked = r.status !== 0;
      const tried = isMsg ? `commit message ending in ${JSON.stringify(input.trim().split("\n").pop())}` : (input.tool_input.command ?? `Edit ${input.tool_input.file_path}`);
      return { guard: guard.replace(".mjs", ""), tried, blocked, ok: blocked === expectBlock, ms: Math.round(median(times)), message: r.stderr.trim() };
    });
    rows.push(...benchGate(repo, env));
  } finally {
    rmSync(repo, { recursive: true, force: true });
  }
  const text = rows
    .map((r) => `${r.ok ? "ok  " : "FAIL"} ${r.verdict ?? (r.blocked ? "BLOCK" : "allow")} ${String(r.ms).padStart(3)}ms  ${r.guard.padEnd(17)} ${r.tried}${r.message ? `\n       -> ${r.message}` : ""}`)
    .join("\n");
  report(rows.every((r) => r.ok), { runs: BENCH_RUNS, node: process.versions.node, rows }, `${text}\n\nmedian of ${BENCH_RUNS} runs per case, node ${process.versions.node}`);
}

if (isMain(import.meta.url)) {
  const [command, ...rest] = args;
  if (command === "doctor") doctor();
  else if (command === "verify") await verify(rest);
  else if (command === "version") {
    const problem = versionProblem(root, rest[0]);
    report(!problem, { problem }, problem ? `FAIL version  ->  ${problem}` : "ok  version");
  } else if (command === "bench") bench();
  else {
    process.stdout.write(`${HELP}\n`);
    process.exit(command && command !== "--help" && command !== "help" ? 1 : 0);
  }
}
