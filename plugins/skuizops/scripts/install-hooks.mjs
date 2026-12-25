// Install the git hooks and the guard scripts in a project. Run by the human only, through the
// /skuizops:install-hooks command (which the model cannot invoke); human-only-guard.mjs blocks agents from running this script.
//   node install-hooks.mjs [dir]   install in the git root of `dir`, or of the current directory when omitted
import { createHash } from "node:crypto";
import { chmodSync, copyFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { dirname, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { isMain, real } from "./scope.mjs";
import { isNewer } from "./update-check.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const templates = join(here, "..", "templates", "githooks");
const GUARDS = ["branch-guard.mjs", "scope.mjs", "attribution-guard.mjs"];

const gitRaw = (root, ...args) => execFileSync("git", ["-C", root, ...args], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
const git = (...args) => gitRaw(...args).trim();
const sha = (buf) => createHash("sha256").update(buf).digest("hex");
const stamp = () => new Date().toISOString().replace(/\D/g, "").replace(/^(\d{8})(\d{6}).*/, "$1-$2");

// What the installer installs: { from, rel (relative to the project root), mode }.
export const sources = () => [
  ...readdirSync(templates).map((name) => ({ from: join(templates, name), rel: `.githooks/${name}`, mode: 0o755 })),
  ...GUARDS.map((name) => ({ from: join(here, name), rel: `scripts/guard/${name}` })),
];

// Returns { root, actions, backups }: one line per action. Plugin-owned copies are updated; a copy the user edited
// is saved as <file>.local-<timestamp> first. Other files are left alone. .githooks/.skuizops.json records what we wrote.
export function installHooks(dir, env = process.env) {
  let root;
  try {
    root = git(resolve(dir.replace(/^~(?=\/|$)/, env.HOME ?? "~")), "rev-parse", "--show-toplevel");
  } catch {
    throw new Error(`${dir} is not inside a git repository.`);
  }
  const actions = [];
  const backups = [];
  const hooks = join(root, ".githooks");
  const guard = join(root, "scripts", "guard");
  mkdirSync(hooks, { recursive: true });
  mkdirSync(guard, { recursive: true });
  const manifestFile = join(hooks, ".skuizops.json");
  let old = {};
  let installedBy;
  try {
    const manifest = JSON.parse(readFileSync(manifestFile, "utf8"));
    old = manifest.files ?? {};
    installedBy = manifest.version;
  } catch {}
  const { version } = JSON.parse(readFileSync(join(here, "..", ".claude-plugin", "plugin.json"), "utf8"));
  // Never overwrite newer guards with this older plugin's copies.
  if (isNewer(installedBy, version)) {
    throw new Error(`hooks in ${root} were installed by skuizops v${installedBy}, newer than this plugin (v${version}). Update the plugin instead: claude plugin marketplace update juicebar, then claude plugin update skuizops@juicebar, and restart the session.`);
  }
  const files = {};
  const when = stamp();
  const put = (from, to, mode) => {
    const rel = relative(root, to);
    const next = readFileSync(from);
    files[rel] = sha(next);
    let current = null;
    try {
      current = readFileSync(to);
    } catch {}
    if (current && current.equals(next)) {
      actions.push(`${rel} is up to date`);
    } else if (!current) {
      writeFileSync(to, next);
      actions.push(`Installed ${rel}`);
    } else if (sha(current) === old[rel]) {
      writeFileSync(to, next);
      actions.push(`Updated ${rel}`);
    } else {
      // shortcut: without a manifest (installs before 0.11) an old, unedited copy is backed up once too; it cannot be told from an edit.
      const backup = `${to}.local-${when}`;
      copyFileSync(to, backup);
      writeFileSync(to, next);
      backups.push(backup);
      actions.push(`Backed up your edits of ${rel} to ${relative(root, backup)}`);
    }
    if (mode) chmodSync(to, mode);
  };
  for (const { from, rel, mode } of sources()) put(from, join(root, rel), mode);
  let previous = "";
  try {
    previous = git(root, "config", "--local", "core.hooksPath");
  } catch {}
  git(root, "config", "core.hooksPath", ".githooks");
  if (previous && previous !== ".githooks") actions.push(`Replaced the previous hooks path "${previous}"`);
  actions.push("Pointed git at .githooks");
  writeFileSync(manifestFile, `${JSON.stringify({ version, files }, null, 2)}\n`);
  return { root, actions, backups };
}

const quote = (s) => (/^[\w./-]+$/.test(s) ? s : `'${s.replaceAll("'", "'\\''")}'`);

export const SETUP_COMMIT = "chore: add skuizops setup";

// The setup paths (relative to root) that git shows as untracked or modified: { specs, current, branch }, null when none.
// `branch` is the work branch to create for them, "" when the current one already is a work branch. Throws outside a git
// repo. The user's edits the installer backed up (*.local-*) stay out.
export function pendingSetup(root, paths) {
  if (!paths.length) return null;
  const noBackups = ":!*.local-*";
  // One status for every path: one per path rescans the work tree each time. NFC because macOS can hand us a decomposed name and git prints the composed one.
  const dirty = gitRaw(root, "status", "--porcelain", "-uall", "--no-renames", "-z", "--", ...paths).split("\0").filter(Boolean).map((entry) => entry.slice(3).normalize());
  const isBackup = (file) => file.includes(".local-");
  const under = (path) => dirty.filter((file) => file === path.normalize() || file.startsWith(`${path.normalize()}/`));
  const changed = paths.filter((p) => under(p).some((file) => !isBackup(file)));
  if (!changed.length) return null;
  const specs = changed.some((p) => under(p).some(isBackup)) ? [...changed, noBackups] : changed;
  const current = git(root, "branch", "--show-current");
  const name = "feat/skuizops-setup";
  const free = git(root, "branch", "--list", name) ? `${name}-${stamp()}` : name;
  return { specs, current, branch: /^(feat|fix|hotfix)\//.test(current) ? "" : free };
}

// One-line command to commit those paths, ready to paste in `cwd`; "" when none, or not a git repo. The commit names the
// paths, so what the user has staged stays staged.
export function commitHint(root, paths, cwd = process.cwd()) {
  try {
    const pending = pendingSetup(root, paths);
    if (!pending) return "";
    const { specs, branch } = pending;
    const files = specs.map(quote).join(" ");
    const start = branch ? `git switch -c ${branch} && ` : "";
    const cd = real(cwd) === real(root) ? "" : `cd ${quote(root)} && `;
    return `Commit the setup on a work branch: ${cd}${start}git add -N ${files} && git commit -m "${SETUP_COMMIT}" -- ${files}`;
  } catch {
    return "";
  }
}

export const HOOK_PATHS = [".githooks", "scripts/guard"];

if (isMain(import.meta.url)) {
  try {
    const { root, actions } = installHooks(process.argv[2] || process.cwd());
    const hint = commitHint(root, HOOK_PATHS);
    process.stdout.write(`${actions.join("\n")}\nHooks installed in: ${root}\n${hint ? `${hint}\n` : ""}`);
  } catch (error) {
    process.stderr.write(`skuizops: ${error.message}\n`);
    process.exit(1);
  }
}
