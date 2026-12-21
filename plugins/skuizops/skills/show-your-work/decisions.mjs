#!/usr/bin/env node
// Append one row to the project's decision log. The log is append-only: a wrong row is superseded by a later one.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { isMain } from "../../scripts/scope.mjs";

// `capped`: a limit stopped the work (FAIL rounds, attempts, a timeout). `problem`: the task or its environment is broken.
const RESULTS = ["open", "pass", "fail", "blocked", "skipped", "reverted", "capped", "problem"];
const HEADER = "ts\tphase\tdecision\tevidence\tresult\n";

// One TSV cell: no tabs or newlines, and a leading quote when a spreadsheet would treat it as a formula.
export function cell(value) {
  const clean = String(value ?? "").replace(/[\t\r\n]+/g, " ").trim();
  if (!clean) return "";
  return /^[=+\-@]/.test(clean) ? `'${clean}` : clean;
}

function flag(argv, name) {
  const i = argv.indexOf(`--${name}`);
  if (i < 0) return "";
  const value = argv[i + 1];
  return value && !value.startsWith("--") ? value : "";
}

// `.skuizops/` stays untracked. An unignored log changes the verify-gate tree hash and the skip never hits.
export function ensureGitignore(root) {
  const file = join(root, ".gitignore");
  const line = ".skuizops/";
  const text = existsSync(file) ? readFileSync(file, "utf8") : "";
  if (text.split("\n").some((entry) => [".skuizops/", "/.skuizops/", ".skuizops", "/.skuizops"].includes(entry.trim()))) return false;
  const sep = text.length && !text.endsWith("\n") ? "\n" : "";
  writeFileSync(file, `${text}${sep}${line}\n`);
  return true;
}

export function appendDecision(root, fields) {
  const missing = ["phase", "decision", "evidence", "result"].filter((name) => !cell(fields[name]));
  if (missing.length) return { ok: false, error: `missing ${missing.join(", ")}` };
  if (!RESULTS.includes(cell(fields.result))) return { ok: false, error: `result must be one of ${RESULTS.join(", ")}` };
  ensureGitignore(root);
  const dir = join(root, ".skuizops");
  mkdirSync(dir, { recursive: true });
  const file = join(dir, "decisions.tsv");
  if (!existsSync(file)) writeFileSync(file, HEADER);
  const row = [new Date().toISOString(), fields.phase, fields.decision, fields.evidence, fields.result].map(cell).join("\t");
  appendFileSync(file, `${row}\n`);
  return { ok: true, file };
}

// What the log says about the checks: a change starts at each `predicate` row, and its first cherry row tells
// whether cherry found something the author missed. `capped` and `problem` rows count limits hit and broken setups.
export function stats(root) {
  const file = join(root, ".skuizops", "decisions.tsv");
  const out = { changes: 0, cherryRounds: 0, cherryFirstPass: 0, cherryFirstFail: 0, capped: 0, problem: 0 };
  if (!existsSync(file)) return out;
  let first = false;
  for (const line of readFileSync(file, "utf8").split("\n").slice(1)) {
    const [, phase, , , result] = line.split("\t");
    if (!phase) continue;
    if (phase === "predicate") {
      out.changes += 1;
      first = true;
    }
    if (result === "capped" || result === "problem") out[result] += 1;
    if (phase !== "cherry") continue;
    out.cherryRounds += 1;
    if (first && result === "pass") out.cherryFirstPass += 1;
    if (first && result === "fail") out.cherryFirstFail += 1;
    first = false;
  }
  return out;
}

if (isMain(import.meta.url)) {
  const argv = process.argv.slice(2);
  if (argv[0] === "stats") {
    process.stdout.write(`${Object.entries(stats(process.cwd())).map(([k, v]) => `${k}\t${v}`).join("\n")}\n`);
    process.exit(0);
  }
  if (argv[0] !== "append") {
    process.stderr.write("usage: node decisions.mjs append --phase <phase> --decision <text> --evidence <pointer> --result <result>\n       node decisions.mjs stats\n");
    process.exit(1);
  }
  const result = appendDecision(process.cwd(), {
    phase: flag(argv, "phase"),
    decision: flag(argv, "decision"),
    evidence: flag(argv, "evidence"),
    result: flag(argv, "result"),
  });
  if (!result.ok) {
    process.stderr.write(`FAIL ${result.error}\n`);
    process.exit(1);
  }
  process.stdout.write(`${result.file}\n`);
}
