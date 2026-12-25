#!/usr/bin/env node
// Outcome check for lemon's risk rule: where did the defects of this repo actually land?
// A `fix` commit is a defect that shipped. One that touches only low-risk paths is a defect the risk rule
// would have closed without cherry. Run it after a batch of merges; a rising low-risk share means the rule
// in plugins/skuizops/agents/lemon.md is too narrow.
//   node eval/outcomes.mjs [--last <n commits>]
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";

// The paths lemon.md calls high risk: the project's own checks, guards and hooks. `dev-factory` is the plugin's old name.
const HIGH = /^(scripts\/control\.mjs$|scripts\/guard\/|\.claude\/verification\/|\.githooks\/|plugins\/(skuizops|dev-factory)\/(hooks\/|templates\/(githooks\/|control\.mjs$)|scripts\/(branch-guard|path-guard|bash-guard|background-guard|attribution-guard|verify-gate|scope|trust|install-hooks|check-file)\.))/;
const CODE = (p) => p && !/\.md$/i.test(p) && !/\.test\.mjs$/.test(p);

export const isHighRisk = (path) => HIGH.test(path);

// commits: [{ sha, subject, files }]. A commit with no code file (docs, tests only) is left out.
export function classify(commits) {
  const withCode = commits.map((c) => ({ ...c, files: c.files.filter(CODE) })).filter((c) => c.files.length);
  const low = withCode.filter((c) => !c.files.some(isHighRisk));
  return { fixes: withCode.length, high: withCode.length - low.length, low };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const i = process.argv.indexOf("--last");
  const git = (...args) => spawnSync("git", args, { encoding: "utf8", maxBuffer: 1 << 26 }).stdout ?? "";
  const shas = git("log", "--no-merges", "--format=%h", "--grep=^fix", ...(i > 0 ? [`-${Number(process.argv[i + 1])}`] : [])).split("\n").filter(Boolean);
  const commits = shas.map((sha) => ({ sha, subject: git("log", "-1", "--format=%s", sha).trim(), files: git("show", "--name-only", "--format=", sha).split("\n") }));
  const r = classify(commits);
  const pct = (n) => (r.fixes ? `${Math.round((100 * n) / r.fixes)}%` : "-");
  console.log(`fix commits with code: ${r.fixes}\nhigh-risk paths: ${r.high} (${pct(r.high)})\nlow-risk paths only: ${r.low.length} (${pct(r.low.length)})`);
  for (const c of r.low) console.log(`  ${c.sha} ${c.subject}`);
}
