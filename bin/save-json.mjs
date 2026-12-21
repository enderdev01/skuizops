import { chmodSync, existsSync, mkdirSync, renameSync, statSync, writeFileSync } from "node:fs";
import { dirname } from "node:path";
import { real } from "../plugins/skuizops/scripts/scope.mjs";

// Writes a settings file. Write then rename: a crash mid-write must not truncate it. A link (dotfiles) stays a link: its
// target is what gets replaced, with the permissions it had.
export function saveJson(path, value) {
  const file = real(path);
  mkdirSync(dirname(file), { recursive: true });
  const tmp = `${file}.skuizops-tmp`;
  writeFileSync(tmp, `${JSON.stringify(value, null, 2)}\n`);
  if (existsSync(file)) chmodSync(tmp, statSync(file).mode & 0o777);
  renameSync(tmp, file);
}
