// Parse independent modules without linking imports or evaluating project code.
import { spawnSync } from "node:child_process";
import { lstatSync, readFileSync } from "node:fs";
import { SourceTextModule } from "node:vm";

for (const file of process.argv.slice(2)) {
  // Let Node choose the format of a symlink target and print line numbers on errors.
  try {
    if (lstatSync(file).isFile()) {
      new SourceTextModule(readFileSync(file, "utf8"), { identifier: file });
      continue;
    }
  } catch {}
  const result = spawnSync(process.execPath, ["--check", "--", file], { stdio: "inherit" });
  if (result.error) console.error(result.error.message);
  if (result.status !== 0) process.exitCode = 1;
}
