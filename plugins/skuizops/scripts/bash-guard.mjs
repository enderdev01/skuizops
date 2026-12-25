// PreToolUse hook (Bash): runs the human-only and background guards in one Node process, because every Bash call pays for it.
import { readFileSync } from "node:fs";
import { backgroundViolation } from "./background-guard.mjs";
import { humanOnlyViolation } from "./human-only-guard.mjs";
import { inScope, projectDir } from "./scope.mjs";

const input = JSON.parse(readFileSync(0, "utf8") || "{}");
const humanOnly = humanOnlyViolation(input.tool_input?.command);
const background = backgroundViolation(input);
// The text checks go first: finding the project runs git, and almost no command needs it.
if ((humanOnly || background) && inScope(projectDir(input))) {
  process.stderr.write(humanOnly ? `skuizops: ${humanOnly}\n` : `Background policy: ${background}\n`);
  process.exit(2);
}
