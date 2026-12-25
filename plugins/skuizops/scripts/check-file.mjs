// PostToolUse hook: lint the file the agent just edited.
// Exit 2 sends stderr back to the agent so it fixes the error in the same turn.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { inScope, isTrusted, projectDir } from "./scope.mjs";
import { delimiter, join } from "node:path";

const input = JSON.parse(readFileSync(0, "utf8") || "{}");
const file = input.tool_input?.file_path ?? input.tool_response?.filePath;

if (!file || !/\.(ts|tsx|js|jsx|mjs)$/.test(file)) process.exit(0);

const cwd = projectDir(input);
// Hooks only act on projects under the scope roots (~/DEV plus SKUIZOPS_ROOTS).
if (!inScope(cwd)) process.exit(0);
// ESLint loads the project's JS config, which is the project's own code: only for trusted projects.
if (!isTrusted(cwd)) process.exit(0);
// Projects without a local ESLint are not ours to lint.
const bin = join(cwd, "node_modules", ".bin");
const eslint = join(bin, "eslint");
if (!existsSync(eslint)) process.exit(0);
// Not through npx: it costs 0.5 to 1 s of CPU on every edit to find this same file. Like npx, put the project's tools in PATH.
const result = spawnSync(eslint, ["--no-warn-ignored", file], { cwd, encoding: "utf8", env: { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}` } });

if (result.status === 0) process.exit(0);

process.stderr.write(
  `ESLint failed on ${file}. Fix it before continuing:\n${result.error?.message ?? `${result.stdout}${result.stderr}`}`,
);
process.exit(2);
