// The Claude Code deny rules skuizops writes into a project's .claude/settings.json (a plugin cannot ship permission
// rules). Deny rules are checked before auto mode's classifier and before any allow rule, in every scope, so they hold
// for what cannot be taken back if the agent gets it wrong once. Everything reversible is left to auto mode.
// Bash rules match command text only (sh -c or an absolute path gets past them): the git hooks and the GitHub ruleset
// stay the floor for branches, and the sandbox (sandbox.enabled in the user's settings) for files outside the project.
import { mkdirSync, readFileSync, renameSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { real, trustFile } from "./scope.mjs";

export const DENY = [
  // Secrets: reading one puts it in the transcript. Listed one by one so .env.example stays readable.
  "Read(.env)",
  "Read(.env.local)",
  "Read(.env.*.local)",
  "Read(.env.development)",
  "Read(.env.staging)",
  "Read(.env.production)",
  "Read(*.pem)",
  "Read(*.key)",
  // Uncommitted work that git cannot bring back. Stash too: agents work in worktrees, and a stash of the live tree
  // hides another agent's or the human's edits mid-task.
  "Bash(git * --hard*)",
  "Bash(git checkout *-- *)",
  "Bash(git checkout .*)",
  "Bash(git checkout -f*)",
  "Bash(git checkout --force*)",
  "Bash(git switch -f*)",
  "Bash(git switch --force*)",
  "Bash(git switch *--discard-changes*)",
  "Bash(git restore *)",
  "Bash(git clean *)",
  "Bash(git stash *)",
  // Skipping or moving the git hooks that hold the branch and attribution policy. git config keys ignore case.
  "Bash(git * --no-verify*)",
  "Bash(git commit -n*)",
  "Bash(git commit * -n*)",
  "Bash(git *hooksPath*)",
  "Bash(git *hookspath*)",
  "Edit(/.githooks/**)",
  "Edit(/scripts/guard/**)",
  "Edit(/.git/**)",
  // The rules themselves, the settings that hold the other layers (sandbox, auto mode), and what only the human
  // decides: the trust list, installed plugins, git and gh config (aliases run shell), publishing. Shell profiles are
  // left to auto mode: editing them is often the task. The scripts of /skuizops:trust, /skuizops:install-hooks and
  // /skuizops:publish are not named here, because a deny rule outranks a command's allowed-tools and would block the
  // human too: human-only-guard.mjs stops agents from running them.
  "Edit(/.claude/settings.json)",
  "Edit(/.claude/settings.local.json)",
  "Edit(~/.claude/settings.json)",
  "Edit(~/.claude/settings.local.json)",
  "Edit(~/.config/skuizops/**)",
  "Edit(~/.claude/plugins/**)",
  "Edit(~/.gitconfig)",
  "Edit(~/.config/git/**)",
  "Edit(~/.config/gh/**)",
  "Bash(npm publish *)",
  "Bash(gh repo edit *--visibility*)",
  "Bash(gh repo delete *)",
  // Installer backups hold the human's own edits of a hook or guard.
  "Bash(rm *.local-*)",
  // Processes the agent did not start may be the human's: stop yours by task id.
  "Bash(pkill *)",
  "Bash(killall *)",
];

// A `/`-anchored rule resolves against the folder the session starts in. A session in a subfolder of the repo also
// gets the repo-root paths, absolute (`//` is the filesystem root).
export function denyFor(dir, root = dir) {
  const [d, r] = [real(dir), real(root)];
  if (d === r) return DENY;
  const anchored = DENY.map((rule) => /^Edit\(\/[^/]/.exec(rule) && `Edit(//${r.replace(/^\//, "")}${rule.slice(5)}`).filter(Boolean);
  return [...DENY, ...anchored];
}

const denyOf = (settings) => (Array.isArray(settings?.permissions?.deny) ? settings.permissions.deny : []);

export const missingDeny = (settings, rules = DENY) => rules.filter((rule) => !denyOf(settings).includes(rule));

// Adds the missing rules after the user's own, never removing or reordering theirs.
export function withDeny(settings, rules = DENY) {
  const added = missingDeny(settings, rules);
  if (!added.length) return { settings, added };
  return { settings: { ...settings, permissions: { ...settings.permissions, deny: [...denyOf(settings), ...added] } }, added };
}

// Removes exactly `rules` (what setup added); drops permissions.deny and permissions when nothing else is left.
export function withoutDeny(settings, rules) {
  const deny = denyOf(settings);
  const kept = deny.filter((rule) => !rules.includes(rule));
  const removed = deny.length - kept.length;
  if (!removed) return { settings, removed };
  const { deny: _, ...permissions } = settings.permissions;
  const next = { ...settings, permissions: kept.length ? { ...permissions, deny: kept } : permissions };
  if (!Object.keys(next.permissions).length) delete next.permissions;
  return { settings: next, removed };
}

// Which rules setup added to which settings file, so uninstall never removes a rule the user had before.
// It lives next to the trust list, outside every repo, where a deny rule keeps agents from editing it.
const addedFile = (env) => join(dirname(trustFile(env)), "deny-added.json");

function readAdded(env) {
  try {
    const record = JSON.parse(readFileSync(addedFile(env), "utf8"));
    return record && typeof record === "object" && !Array.isArray(record) ? record : {};
  } catch {
    return {};
  }
}

function writeAdded(record, env) {
  const file = addedFile(env);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(`${file}.tmp`, `${JSON.stringify(record, null, 2)}\n`);
  renameSync(`${file}.tmp`, file);
}

export function recordAdded(settingsFile, rules, env = process.env) {
  if (!rules.length) return;
  const record = readAdded(env);
  record[settingsFile] = [...new Set([...(record[settingsFile] ?? []), ...rules])];
  writeAdded(record, env);
}

export const addedTo = (settingsFile, env = process.env) => readAdded(env)[settingsFile] ?? [];

export function forgetAdded(settingsFile, env = process.env) {
  const record = readAdded(env);
  if (!(settingsFile in record)) return;
  delete record[settingsFile];
  writeAdded(record, env);
}
