// PreToolUse hook (Bash): agents do not run the scripts only the human runs. publish.mjs makes a repo public,
// trust.mjs lets a project's own code run from hooks, install-hooks.mjs and the setup rewrite the guards.
// A deny rule cannot do this: it outranks a slash command's allowed-tools, so it would block /skuizops:publish,
// /skuizops:trust and /skuizops:install-hooks for the human too, and those run without this hook.
// Text check, best effort: auto mode's classifier judges what a wrapper or a spliced name hides.
import { readFileSync } from "node:fs";
import { inScope, isMain, projectDir } from "./scope.mjs";

// A command segment that runs one of them: an interpreter or npx, then the script or package, before the next ; & | or newline.
const RUNS_SCRIPT = /\b(node|bun|deno|sh|bash|zsh|exec|env)\b[^;&|\n]*\b(trust|install-hooks|publish)\.mjs\b/;
const RUNS_SETUP = /\b(npx|npm\s+exec|pnpm\s+dlx|bunx)\b[^;&|\n]*(enderdev01\/skuizops|skuizops-setup)/;
// This repo's own gate takes file paths as arguments: naming a script there does not run it.
const CONTROL = /\bnode\s+scripts\/control\.mjs\b[^;&|\n]*/g;

export function humanOnlyViolation(command) {
  const text = (command ?? "").replace(CONTROL, "");
  if (RUNS_SCRIPT.test(text) || RUNS_SETUP.test(text)) {
    return "this script is run by the human only (/skuizops:publish, /skuizops:trust, /skuizops:install-hooks, or npx github:enderdev01/skuizops). Show the human the command and stop.";
  }
  return null;
}

if (isMain(import.meta.url)) {
  const input = JSON.parse(readFileSync(0, "utf8") || "{}");
  const problem = inScope(projectDir(input)) && humanOnlyViolation(input.tool_input?.command);
  if (problem) {
    process.stderr.write(`skuizops: ${problem}\n`);
    process.exit(2);
  }
}
