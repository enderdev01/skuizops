# skuizops

A Claude Code and OpenAI Codex CLI plugin that makes agents check their own work (Codex: see [Codex](#codex)). It follows the pyramid, strongest guarantee first:
**codebase > static analysis > verification > prose > human review**.

## Agents

| Agent | Model | Role |
|---|---|---|
| `kiwi` | Haiku | Scout: read-only codebase search |
| `fig` | Haiku | Log reader: reports each test, build and lint failure |
| `mango` | Sonnet | Builder: implements one well-specified unit |
| `lemon` | Session model | Orchestrator: the main session in set-up projects, delegates on its own |
| `cherry` | Sonnet (Opus for risky changes) | Inspector: independently verifies a change, with evidence |

Skills: `verify`, `push-up-the-ladder`, `create-verification-skill`, `maintain-verification-skill`, `show-your-work`, `lemon-mode`. Claude and Codex both load `skills/`.
Layers: Claude Code deny rules the setup writes into the project (secrets, discarding work, skipping git hooks, publishing), git hooks for the branch policy and a commit-msg guard that rejects AI attribution, ESLint on edited files (when the project has it), a Stop gate that runs the project's verify, and a GitHub ruleset that requires that verify on every PR (`/skuizops:publish`).

Parallel sessions: a SessionStart hook (`scripts/sessions.mjs`) registers each session in `<git common dir>/skuizops-sessions`. When another live session started earlier in the same checkout, the new one is told to do all its changes in its own git worktree from the default branch. Nothing is blocked. A PreToolUse hook marks it as alive on each tool call, in the background (`async`), so no tool waits for it. A session is dead after 12 hours without a tool call, and more than 4 live sessions on a repository add a warning.

Update notice: a SessionStart hook (`scripts/update-check.mjs`) compares the installed version with the latest one in the marketplace (a local directory, or the remote's default branch with your own git credentials, at most once a day) and, when the installed one is behind, tells lemon to ask the human whether to update. Up to date, offline or any error prints nothing.

Leftovers notice: a SessionStart hook (`scripts/leftovers.mjs`) lists what earlier sessions left in the checkout (installer backups `*.local-<timestamp>`, local branches merged into the remote default branch, merged clean worktrees) and tells lemon to ask the human whether to clean them. It never deletes anything and makes no network call.

The Stop gate runs verify once per tree state: it records what it verified in the git directory (the commit on a clean tree, else a hash of the commit, the diff against it and the untracked files) and skips while nothing changed. A passing full `node scripts/control.mjs verify` records that same marker, so mango, cherry and the gate share one pass; `verify --changed` never records it. Ignored files do not count as a change. If verify still fails on the second stop of a turn, you get a warning instead of a second block. A verify that runs longer than four minutes counts as a failure.

Lemon states one falsifiable done-predicate for every change, and writes `.skuizops/plan.md` (goal, predicate, small units) for work that spans several units or goes to mango. It delegates only when that is cheaper than doing the work itself. A high-risk or visual change needs a cherry PASS; any other change closes with `verify` and the predicate. The decision log is `.skuizops/decisions.tsv`, append-only and gitignored. Cherry's finish checks are that predicate plus at most 2 to 4 feature-map rows that match the diff and the request. A PASS is tied to `git patch-id`, so committing the same patch does not re-run cherry. Lemon stops at the open PR. It never merges on its own. When the human asks for the merge, lemon checks CI and conflicts, runs `gh pr merge`, updates the default branch and, without a second question, deletes what the merge orphaned: merged clean worktrees, merged local branches (`-D` only when the PR is merged at that exact tip) and remote branches of merged PRs whose tip did not move. Protected branches, branches with an open PR and dirty worktrees are kept and reported. Those git procedures (merge on request, conflicts, worktrees, cleanup, leftovers, plugin updates) live in the `git-flow` skill, which loads only when one applies, so lemon's own prompt stays short.

The commit-msg guard rejects any `<something>-by:` trailer that names an AI tool, lines like "generated with" or "written by" an AI tool, and commits whose author or committer email belongs to one. It checks the email, not the name, so a person called Claude can commit. Lines that start with `#` are checked too, and everything after git's scissors line (the diff of `git commit -v`) is ignored.

## What you see

Each agent has a color (kiwi green, fig purple, mango orange, cherry red, lemon yellow), and while one runs Claude Code draws its agent row and the hook prefixes the emoji to the task description:

```
skuizops:kiwi(🥝 find auth routes)
```

Lemon is not listed there: it is the main session, not a subagent. The setup command (`npx github:enderdev01/skuizops`) sets `"agent": "skuizops:lemon"` in the project's `.claude/settings.json` (keeping your other keys and any agent you already chose), so only set-up projects run as lemon, in new sessions. Lemon may delegate only to kiwi, fig, mango and cherry, and decides on its own when to.
The rows show in the CLI; the desktop app shows its own agent list instead.

A PreToolUse hook (`scripts/agent-emoji.mjs`) prefixes the fruit emoji to the Agent task description; it is display only.

## Scope

The setup installs the plugin per project (`--scope project`, recorded as `enabledPlugins` in the project's `.claude/settings.json`), so its hooks never load in a folder that did not install it. Within a session that has it, its Claude Code hooks (background guard, lint on edit, verify on stop) only act on projects under `~/DEV`. `SKUIZOPS_ROOTS`, a `:`-separated list of absolute paths, adds roots and never replaces `~/DEV`. Case variants of a root and symlinks into a root are in scope. Git hooks installed in a project by `create-verification-skill` apply wherever that project lives. They run the guard of the installed plugin, as recorded in `~/.claude/plugins/installed_plugins.json`: a newer, uninstalled or orphaned copy in the cache is never used. Contributors without the plugin fall back to the project's `scripts/guard/` copy. `node scripts/control.mjs doctor` fails when a hook file is missing, not executable or no longer runs its guard. The hooks resolve the session folder to its git repo root (a symlink resolves to its target's own repo), so a session opened in a subfolder of a repo uses the repo's verify gate, trust and guards. Trust stays an exact match on that root.

### Trust and protected files

The verify gate and the linter run the project's own code, so they only run in projects you trust. The trust list lives outside every repo, in `~/.config/skuizops/trusted-projects` (one absolute path per line). Only you edit it. Agents are blocked from it on Edit and Write. Through Bash, any command that mentions it is blocked unless it only reads (`cat`, `ls`, `grep` and the like, with no redirection). Trust is the exact listed root, compared through symlinks: a project nested inside a trusted folder is not trusted, and neither is a case variant of it. A linked git worktree is not trusted through the main worktree it came from: trust each worktree where you open a session. To trust a project, use the `/skuizops:trust` command:

```
/skuizops:trust
```

Type it in a Claude Code session opened in the project. It adds the session's project directory to the list (or the directory you pass, `/skuizops:trust ~/DEV/other-app`), skips it if it is already there, and prints the list. Only you can run it: the model cannot invoke the command. Outside a session, this does the same from the project root:

```bash
mkdir -p ~/.config/skuizops && echo "$PWD" >> ~/.config/skuizops/trusted-projects
```

### Install the git hooks

To install the git hooks and the guard scripts in a project, use the `/skuizops:install-hooks` command:

```
/skuizops:install-hooks
```

Type it in a Claude Code session opened in the project (or pass a directory: `/skuizops:install-hooks ~/DEV/other-app`). It resolves the git root, copies the hooks to `.githooks/` (executable) and the three guard scripts to `scripts/guard/`, and points git at `.githooks`. It overwrites those plugin-owned copies, so running it again re-syncs them after a plugin update, and leaves other files there alone. If git already had another hooks path (husky, for example), the output says so. Only you can run it: the model cannot invoke the command. Outside a session, run from the project root, with the plugin path in place of `$PLUGIN`:

```bash
mkdir -p .githooks scripts/guard && cp "$PLUGIN"/templates/githooks/* .githooks/ && cp "$PLUGIN"/scripts/{branch-guard,scope,attribution-guard}.mjs scripts/guard/ && chmod +x .githooks/* && git config core.hooksPath .githooks
```

### Check the configuration

To validate the skuizops setup of a project, use the `/skuizops:check` command:

```
/skuizops:check
```

It prints one row per check: the plugin is installed and enabled, the default agent exists, every skuizops deny rule is in `.claude/settings.json`, no `autoMode` list in your user settings drops `"$defaults"`, the git hooks and the guard copies match the installed version, the project is trusted, and nothing of the old `dev-factory` name remains. Each `FAIL` row says how to fix it; the sandbox, the CI workflow that runs verify on pull requests, the language in effect and the verification map are informative rows. A project that runs without a default agent on purpose sets `{ "env": { "SKUIZOPS_DEFAULT_AGENT": "none" } }` in `.claude/settings.json`; the row then informs instead of failing, and the setup does not set one. A `start time` row appears only when the project's settings define `env`, a default agent is set and ponytail is on: with the three, Claude Code (seen on 2.1.353, [bug 113630](https://github.com/anthropics/claude-code/issues/113630)) shows a blank screen for 30 seconds on every start. The setup fixes it: it removes `SKUIZOPS_DEFAULT_AGENT` when an agent is set, and when `env` holds variables of the project it offers to turn ponytail off there, in `.claude/settings.local.json`. To turn it on again: `claude plugin enable ponytail@ponytail --scope local`. When the session was opened in a subfolder of the repo, a first `project root` info row names the session folder and the repo root: hooks, guards and trust are checked at the root, while the default agent is checked in the session folder's `.claude/settings.json`, the only settings Claude Code reads there. It only reads: it changes no file and works outside a git repository. `node scripts/check.mjs` exits 1 when any check fails; the command runs it with `report`, which always exits 0, so Claude Code does not show the result as a failed shell command. Unlike the other two commands, agents may run it. A SessionStart hook runs it quietly (`check.mjs notice`) and, only when a check fails, asks lemon to mention it to you without stopping its task. In a linked worktree it reads the main worktree's untracked `.githooks/.skuizops.json` manifest.

### Deny rules

A plugin cannot ship permission rules, so the setup writes them into the project's `.claude/settings.json`, after any rule you already have (the list is `scripts/deny-rules.mjs`). It records which rules it added in `~/.config/skuizops/deny-added.json`, and the uninstaller removes only those: a rule you had before stays. Claude Code checks deny rules before auto mode and before any allow rule, in every scope. They cover what cannot be taken back if the agent gets it wrong once:

- reading secrets: `.env`, `.env.local`, `.env.*.local`, `.env.development`, `.env.staging`, `.env.production`, `*.pem`, `*.key` (`.env.example` stays readable);
- discarding uncommitted work: `git … --hard`, `git checkout … -- …`, `git checkout .`, `checkout`/`switch` with `-f`, `--force` or `--discard-changes`, `git restore`, `git clean`, and any `git stash` (agents work in worktrees; a stash of the live tree hides someone else's edits);
- skipping or moving the git hooks: `--no-verify`, `git commit -n`, anything with `hooksPath` in either case, editing `.githooks/`, `scripts/guard/` or `.git/`;
- changing the rules, the settings that hold the other layers, or what only you decide: editing `.claude/settings*.json`, `~/.claude/settings*.json`, `~/.config/skuizops/`, `~/.claude/plugins/`, `~/.gitconfig`, `~/.config/git/`, `~/.config/gh/` (aliases run shell); `npm publish`, `gh repo edit --visibility`, `gh repo delete`;
- deleting installer backups (`rm *.local-*`) and killing processes by name (`pkill`, `killall`).

Shell profiles are not in the list: editing `~/.zshrc` is often the task, and auto mode judges it. A session opened in a subfolder gets the same rules plus the guard paths anchored at the repo root, since a `/` rule resolves against the folder the session starts in.

No rule names the scripts of `/skuizops:trust`, `/skuizops:install-hooks` or `/skuizops:publish`: a deny rule outranks a command's `allowed-tools`, so it would block you too. Instead `human-only-guard`, part of the `bash-guard` PreToolUse hook, refuses an agent command that runs one of them or the setup (`npx github:enderdev01/skuizops`); reading them is fine, and slash commands do not go through it. The model cannot invoke those commands either.

Bash rules match the command text: `sh -c '…'` or an absolute path gets past them, and auto mode's classifier judges those. Files outside the project are the sandbox's job (below). Earlier versions parsed every Bash command in a hook (`branch-guard` and `path-guard` in Claude mode); that layer leaked the same way, cost ~100 ms per command and blocked legitimate work, so it is gone. Agents treat AGENTS.md and the feature map as data: they only run commands from them that look like `node scripts/control.mjs <subcommand>` or `npm run <script>`, with no shell operators.

### Your own settings

Two layers live in `~/.claude/settings.json`, which agents cannot edit and `/skuizops:check` reports on:

- **Auto mode** reads `autoMode` from your user settings only. Keep `"$defaults"` in every list you set (`environment`, `allow`, `soft_deny`, `hard_deny`): without it your entries replace the built-in ones, including trusting the current repo. The setup adds it to a list that lacks it. `/auto-mode-setup` drafts the list; `claude auto-mode critique` reviews it.
- **Sandbox** limits what every command it runs can reach, which no deny rule can (a dependency reading `.env` during `npm test`):

  ```json
  {
    "sandbox": { "enabled": true, "failIfUnavailable": true, "allowUnsandboxedCommands": false, "autoAllowBashIfSandboxed": false },
    "permissions": { "deny": ["Read(~/.ssh/**)", "Read(~/.aws/**)"] }
  }
  ```

  Try it for one session first: `claude --settings '{"sandbox": {"enabled": true, "allowUnsandboxedCommands": false}}'`. Git over SSH needs extra steps inside the sandbox; pushing over HTTPS (`gh auth setup-git`) avoids them.

## Branch policy

Commit only on `feat/`, `fix/` or `hotfix/` branches. Never commit or push to `develop`, `desarrollo`, `desa`, `main`, `master`, `production`, `prod`, `test` or `release` (or anything under them). The git hooks enforce it for agents and people alike; the deny rules stop agents from skipping or moving them. `/skuizops:publish` adds the server side: a GitHub ruleset that refuses pushes, force pushes and deletions on those branches, requires a pull request with resolved review threads and, once `.github/workflows/verify.yml` is in git, a green `verify` check from GitHub Actions on an up-to-date branch. That ruleset is what holds when a session runs in the cloud, where your local hooks do not.

## Install

Inside your project, run one command:

```bash
npx github:enderdev01/skuizops
```

In a terminal it first asks for the language, once (see [Language](#language)), and opens a menu with the state of the project: install, update or repair, check, protect the branches on GitHub, add the recommended skills you do not have, uninstall. Entries that do not apply are not shown. `install` or `update` as an argument skips the menu; without a terminal there is no menu and no question. The questions come before the first change.

It installs or updates the marketplace and the plugin for this project only (from a subfolder, for that subfolder too; it warns when a user-scope install still makes the plugin run in every folder), installs the git hooks (an edited hook is saved as `<file>.local-<date>` before it is replaced), trusts the project, sets lemon as the project's agent in `.claude/settings.json` (never overwriting an agent you chose or invalid JSON), adds the deny rules there after yours, installs Playwright and Chromium when it detects a web UI (using the package manager of your lockfile), and turns on the `brief` output style, and optionally installs recommended skills (below). It ends by saying that skuizops is ready to use, or what is left to fix, and opens a new Claude Code session. `create-verification-skill` asks you to run it when any of that is missing. Only the human runs it.

Three things it checks before it acts:

- **Where the plugin comes from.** A marketplace added from a local folder only reads that folder again, so an old one keeps every project on its version, auto-update or not. When the folder is older than the setup, it offers to move the marketplace to GitHub (the folder is not touched, the installed plugins stay). If it stays on the old version, the Plugin step fails and says why.
- **Auto mode lists.** It adds `"$defaults"` to each `autoMode` list in `~/.claude/settings.json` that lacks it, and keeps your entries.
- **GitHub ruleset.** With `gh` logged in as an admin of the repo, it compares the `skuizops-protected` ruleset with the current one and, when it is missing or old, offers to apply it. It never changes the visibility of the repo: that is `/skuizops:publish`. On a private repo GitHub needs a paid plan for rulesets.

Run from a subfolder of a repo, it still sets hooks and trust at the repo root, and also sets lemon and the output style in the subfolder's `.claude/settings.json`, because Claude Code reads settings only from the folder it starts in. `uninstall` removes both.

### Recommended skills

On the first install in a project, and from the menu at any time, the setup lists the third-party skills you do not have with the exact command of each and asks one yes/no for all of them. When none is missing it asks nothing. Without an explicit yes it installs nothing. Installing or first using them can consume your plan usage; how much depends on the project size and your plan. They install for your user (`~/.claude`), never the project, at the latest version of each. One that fails is reported by name and the rest continue. They are never required, so a failure does not make the setup end with an error.

| Skill | Origin | License | Offered | Install |
|---|---|---|---|---|
| ponytail | `DietrichGebert/ponytail` | MIT | always | `claude plugin marketplace add DietrichGebert/ponytail`, `claude plugin install ponytail@ponytail` |
| engram | `Gentleman-Programming/engram` | MIT | always | only with `brew` on the PATH: `brew install gentleman-programming/tap/engram`, then `engram setup claude-code`. Without `brew` it prints the command and the [install docs](https://github.com/Gentleman-Programming/engram/blob/main/docs/INSTALLATION.md) and installs nothing |
| unslop | `heydamir/unslop` | CC-BY-4.0 | web UI projects | clones the repo to a temp dir and copies `skills/unslop` plus its `LICENSE` to `~/.claude/skills/unslop`; credit: Damir Sokolovsky (`@heydamir`), https://github.com/heydamir/unslop. skuizops bundles none of it |
| stageshow | `benjitaylor/skills` | MIT | web UI projects | `npx skills add benjitaylor/skills --skill stageshow -g -a claude-code -y` |

A skill counts as installed when a plugin with its name, from any marketplace, is in `claude plugin list --json` for your user or this project; when `~/.claude/skills/<name>` or `.claude/skills/<name>` exists; or when an MCP server with its name is in `~/.claude.json` or the project's `.mcp.json`. When the `engram` binary is already on the PATH, only `engram setup claude-code` runs.

### Brief output style

The setup copies `output-styles/brief.md` to `.claude/output-styles/` and sets `"outputStyle": "brief"` in the project's `.claude/settings.json`: answers without filler, pleasantries or hedging, in full sentences, in your language; code, commits and PRs are written normally, and security warnings and irreversible-action confirmations keep their detail. If `outputStyle` is already set in `~/.claude/settings.json`, `.claude/settings.json` or `.claude/settings.local.json`, nothing changes and the setup reports `kept your output style <value>`. To turn it off, remove the `outputStyle` key.

### Plan usage

The setup uses none: the Claude session it opens starts empty, with no message sent. `create-verification-skill` does use your plan (the amount depends on the project size and your plan), and only you start it.

Manual:

```bash
claude plugin marketplace add <path-to-this-repo>
claude plugin install skuizops@juicebar
```

## Codex

When `codex` is on the PATH, the setup command also sets skuizops up for OpenAI Codex CLI, and the uninstall reverts only what it added:

- Marketplace and plugin: `codex plugin marketplace add enderdev01/skuizops` (or `upgrade juicebar`) and `codex plugin add skuizops@juicebar`. The Codex manifest is `.codex-plugin/plugin.json`, the marketplace `.agents/plugins/marketplace.json`, and the hooks `hooks/codex-hooks.json`.
- Agents: `~/.codex/agents/skuizops-{kiwi,fig,mango,cherry}.toml`, generated from `agents/*.md`. Haiku maps to `gpt-6.1-terra` at `low` effort and Sonnet to `gpt-6.2-sol` at `medium`, unless the agent file sets an `effort`; without one of their own they would inherit the session's, and Astra has levels these models lack. A preamble tells them to skip the Claude-only tools (Chrome MCP, `TaskStop`).
- Lemon: a `developer_instructions` block between `# skuizops:lemon begin` and `# skuizops:lemon end` at the top of the project's `.codex/config.toml`.
- Trust: `[projects."<root>"] trust_level = "trusted"` in `~/.codex/config.toml`, after a `# skuizops:` note. Codex loads a project's `.codex/config.toml` only with that exact entry. An existing entry in any TOML form is detected and left alone.

Codex does not trust a plugin's hooks on install: open `codex` in the project and run `/hooks` once. Codex hook payloads match Claude's, so the background guard and the Stop gate run unchanged. Codex does not read `.claude/settings.json`, so the deny rules do not apply there. Nothing on the agent side stops a Codex agent from editing `.githooks/` or the settings inside the workspace; Codex's own sandbox keeps it out of files outside the workspace (the trust list, your home), the git hooks still run, and the GitHub ruleset is what holds for merges. Not available in Codex: lint on edit (`check-file`, `apply_patch` gives no `file_path`), the agent emoji, and the update notice (`update-check.mjs codex` prints nothing).

## First run

In your project, ask Claude to run the `create-verification-skill` skill. It adds `scripts/control.mjs`, the feature map under `.claude/verification/features/`, the git hooks and the branch guard, and a CI workflow that runs verify on every pull request.

## Visual checks

Two paths, so agents look at a visual change instead of trusting numbers:

- `node scripts/control.mjs screenshot [route] [--out <file.png>] [--wait <ms>] [--full-page] [--port <n>]` takes a headless screenshot of `route` (default `/`). Without `--out` it writes `$TMPDIR/<project>-screenshot.png`, overwritten on every run. Set `APP = { start, url, expect }` at the top of `scripts/control.mjs` (`create-verification-skill` fills it); `expect` is text only this app's HTML contains (its `<title>`), so another app on the port, even another Vite project, is refused instead of captured. It reuses the app if `APP.url` already answers with it, else starts `APP.start`, and always stops a server it started. `--port` replaces the port of `APP.url` (for a worktree's own dev server, started first; `APP.start` is not run), and a server answering from another checkout is refused. The project provides Playwright: `npm i -D playwright && npx playwright install chromium`.
- For interaction, lemon and cherry can use the Chrome extension tools (`mcp__claude-in-chrome__*`). Lemon starts the dev server in the background and gives cherry the URL.

A visual requirement nobody looked at is BLOCKED, never PASS.

## Language

Agents write PR titles and bodies, and reports to the human, in Spanish. The setup asks for your language and saves it as `SKUIZOPS_LANG` in `~/.claude/settings.json`; it shows its own texts in that language too (Spanish or English). To set another one for a single project, use `.claude/settings.json`:

```json
{ "env": { "SKUIZOPS_LANG": "en" } }
```

Code, comments and commit messages stay as the project has them.

## Daily

Run the `maintain-verification-skill` skill (for example on a schedule) to keep the feature map true.

The plugin has zero npm dependencies; its tests use `node --test`.
