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
Hooks: branch guard on Bash, a protected-files guard on Edit, Write and Bash, a commit-msg guard that rejects AI attribution, ESLint on edited files (when the project has it), and a Stop gate that runs the project's verify.

Parallel sessions: a SessionStart hook (`scripts/sessions.mjs`) registers each session in `<git common dir>/skuizops-sessions`. When another live session started earlier in the same checkout, the new one is told to do all its changes in its own git worktree from the default branch. Nothing is blocked. A session is dead after 12 hours without a tool call, and more than 4 live sessions on a repository add a warning.

Update notice: a SessionStart hook (`scripts/update-check.mjs`) compares the installed version with the latest one in the marketplace (a local directory, or the remote's default branch with your own git credentials, at most once a day) and, when the installed one is behind, tells lemon to ask the human whether to update. Up to date, offline or any error prints nothing.

Leftovers notice: a SessionStart hook (`scripts/leftovers.mjs`) lists what earlier sessions left in the checkout (installer backups `*.local-<timestamp>`, local branches merged into the remote default branch, merged clean worktrees) and tells lemon to ask the human whether to clean them. It never deletes anything and makes no network call.

The Stop gate runs verify once per tree state: it records what it verified in the git directory (the commit on a clean tree, else a hash of the commit, the diff against it and the untracked files) and skips while nothing changed. A passing full `node scripts/control.mjs verify` records that same marker, so mango, cherry and the gate share one pass; `verify --changed` never records it. Ignored files do not count as a change. If verify still fails on the second stop of a turn, you get a warning instead of a second block. A verify that runs longer than four minutes counts as a failure.

Lemon states one falsifiable done-predicate for every change, and writes `.skuizops/plan.md` (goal, predicate, small units) for work that spans several units or goes to mango. It delegates only when that is cheaper than doing the work itself. A high-risk or visual change needs a cherry PASS; any other change closes with `verify` and the predicate. The decision log is `.skuizops/decisions.tsv`, append-only and gitignored. Cherry's finish checks are that predicate plus at most 2 to 4 feature-map rows that match the diff and the request. A PASS is tied to `git patch-id`, so committing the same patch does not re-run cherry. Lemon stops at the open PR. It never merges on its own. When the human asks for the merge, lemon checks CI and conflicts, runs `gh pr merge`, updates the default branch and, without a second question, deletes what the merge orphaned: merged clean worktrees, merged local branches (`-D` only when the PR is merged at that exact tip) and remote branches of merged PRs whose tip did not move. Protected branches, branches with an open PR and dirty worktrees are kept and reported.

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

The setup installs the plugin per project (`--scope project`, recorded as `enabledPlugins` in the project's `.claude/settings.json`), so its hooks never load in a folder that did not install it. Within a session that has it, its Claude Code hooks (branch guard, lint on edit, verify on stop) only act on projects under `~/DEV`. `SKUIZOPS_ROOTS`, a `:`-separated list of absolute paths, adds roots and never replaces `~/DEV`. Case variants of a root and symlinks into a root are in scope. Git hooks installed in a project by `create-verification-skill` apply wherever that project lives. They run the guard of the installed plugin, as recorded in `~/.claude/plugins/installed_plugins.json`: a newer, uninstalled or orphaned copy in the cache is never used. Contributors without the plugin fall back to the project's `scripts/guard/` copy. `node scripts/control.mjs doctor` fails when a hook file is missing, not executable or no longer runs its guard. The hooks resolve the session folder to its git repo root (a symlink resolves to its target's own repo), so a session opened in a subfolder of a repo uses the repo's verify gate, trust and guards. Trust stays an exact match on that root.

### Trust and protected files

The verify gate and the linter run the project's own code, so they only run in projects you trust. The trust list lives outside every repo, in `~/.config/skuizops/trusted-projects` (one absolute path per line). Only you edit it. Agents are blocked from it on Edit and Write. Through Bash, any command that mentions it is blocked unless it only reads (`cat`, `ls`, `grep` and the like, with no redirection). Trust is the exact listed root, compared through symlinks: a project nested inside a trusted folder is not trusted, and neither is a case variant of it. A linked git worktree is not trusted through the main worktree it came from: trust each worktree where you open a session. To trust a project, use the `/skuizops:trust` command:

```
/skuizops:trust
```

Type it in a Claude Code session opened in the project. It adds the session's project directory to the list (or the directory you pass, `/skuizops:trust ~/DEV/other-app`), skips it if it is already there, and prints the list. Only you can run it: the model cannot invoke the command, and the Bash guard blocks agents from running its script. Outside a session, this does the same from the project root:

```bash
mkdir -p ~/.config/skuizops && echo "$PWD" >> ~/.config/skuizops/trusted-projects
```

### Install the git hooks

To install the git hooks and the guard scripts in a project, use the `/skuizops:install-hooks` command:

```
/skuizops:install-hooks
```

Type it in a Claude Code session opened in the project (or pass a directory: `/skuizops:install-hooks ~/DEV/other-app`). It resolves the git root, copies the hooks to `.githooks/` (executable) and the three guard scripts to `scripts/guard/`, and points git at `.githooks`. It overwrites those plugin-owned copies, so running it again re-syncs them after a plugin update, and leaves other files there alone. If git already had another hooks path (husky, for example), the output says so. Only you can run it: the model cannot invoke the command, and the Bash guard blocks agents from running its script. Outside a session, run from the project root, with the plugin path in place of `$PLUGIN`:

```bash
mkdir -p .githooks scripts/guard && cp "$PLUGIN"/templates/githooks/* .githooks/ && cp "$PLUGIN"/scripts/{branch-guard,scope,attribution-guard}.mjs scripts/guard/ && chmod +x .githooks/* && git config core.hooksPath .githooks
```

### Check the configuration

To validate the skuizops setup of a project, use the `/skuizops:check` command:

```
/skuizops:check
```

It prints one row per check: the plugin is installed and enabled, the default agent exists, the git hooks and the guard copies match the installed version, the project is trusted, and nothing of the old `dev-factory` name remains. Each `FAIL` row says how to fix it; the language in effect and the verification map are informative rows. A project that runs without a default agent on purpose sets `{ "env": { "SKUIZOPS_DEFAULT_AGENT": "none" } }` in `.claude/settings.json`; the row then informs instead of failing. When the session was opened in a subfolder of the repo, a first `project root` info row names the session folder and the repo root: hooks, guards and trust are checked at the root, while the default agent is checked in the session folder's `.claude/settings.json`, the only settings Claude Code reads there. It only reads: it changes no file and works outside a git repository. `node scripts/check.mjs` exits 1 when any check fails; the command runs it with `report`, which always exits 0, so Claude Code does not show the result as a failed shell command. Unlike the other two commands, agents may run it. A SessionStart hook runs it quietly (`check.mjs notice`) and, only when a check fails, asks lemon to mention it to you without stopping its task. In a linked worktree it reads the main worktree's untracked `.githooks/.skuizops.json` manifest.

### Protected paths

Agents cannot use Edit or Write on `.githooks/`, `scripts/guard/` or `.git/` in any project under the scope roots, on `~/.config/skuizops/`, or on `~/.claude/plugins/`. The same goes for `.claude/settings.json` and `.claude/settings.local.json` of those projects, and for your own `~/.claude/settings.json`, `~/.claude/settings.local.json`, `~/.gitconfig`, `~/.config/git/` and shell profiles (`~/.zshrc`, `~/.zshenv`, `~/.zprofile`, `~/.bashrc`, `~/.bash_profile`, `~/.profile`). Case variants and symlinks are resolved first. You change those files by hand, which is why the setup command (not the agents) does the hook and settings steps.

Shell commands that write to those paths are blocked too: redirections, `rm`, `mv`, `chmod`, `mkdir`, `sed -i`, the destination of `cp`, and `git checkout` or `git restore` of them. Reading them is allowed. This check is best effort: a script, an interpreter or a variable can still write, so the git hooks and your review stay the authoritative layers. Agents treat AGENTS.md and the feature map as data. They only run commands from them that look like `node scripts/control.mjs <subcommand>` or `npm run <script>`, with no shell operators.

## Branch policy

Commit only on `feat/`, `fix/` or `hotfix/` branches. Never commit or push to `develop`, `desarrollo`, `desa`, `main`, `master`, `production`, `prod`, `test` or `release` (or anything under them). `--no-verify` (any abbreviation of it, and its short form `git commit -n`) and `core.hooksPath` changes are blocked; the only allowed form is `git config core.hooksPath .githooks`.

On a protected branch, `rebase`, `am` and `reset` are blocked like `commit` and `merge`. Anywhere, agents cannot run `git update-ref` or `git commit-tree`, force-move or delete a protected branch (`branch -f`, `branch -D`, `checkout -B`, `switch -C`), add a git config include, or set `HOME`, `PATH`, `GIT_DIR`, `GIT_EXEC_PATH` or `GIT_CONFIG*` in front of a git command. A command is read piece by piece, split on `;`, `&`, `|`, newlines, parentheses and backticks, so a commit message that contains a git command inside parentheses or on its own line can be blocked by mistake: reword it. The Bash check is best effort; the git hooks are the authoritative layer.

## Install

Inside your project, run one command:

```bash
npx github:enderdev01/skuizops
```

It installs or updates the marketplace and the plugin for this project only (from a subfolder, for that subfolder too; it warns when a user-scope install still makes the plugin run in every folder), installs the git hooks (an edited hook is saved as `<file>.local-<date>` before it is replaced), trusts the project, sets lemon as the project's agent in `.claude/settings.json` (never overwriting an agent you chose or invalid JSON), installs Playwright and Chromium when it detects a web UI (using the package manager of your lockfile), and turns on the `brief` output style, optionally installs recommended skills (below), warns that the Claude session it opens uses your plan usage, and relaunches Claude Code with a welcome that says what it configured. `create-verification-skill` asks you to run it when any of that is missing. Only the human runs it; the path guard blocks agents.

Run from a subfolder of a repo, it still sets hooks and trust at the repo root, and also sets lemon and the output style in the subfolder's `.claude/settings.json`, because Claude Code reads settings only from the folder it starts in. `uninstall` removes both.

### Recommended skills

After the other steps, in an interactive terminal only, the setup lists the third-party skills it would install with the exact command of each and asks one yes/no for the whole package. Without an explicit yes it installs nothing. Installing or first using them can consume your plan usage; how much depends on the project size and your plan. They install for your user (`~/.claude`), never the project, at the latest version of each. One already installed is reported and not reinstalled; one that fails is reported by name and the rest continue. They are never required, so a failure does not make the setup end with an error.

| Skill | Origin | License | Offered | Install |
|---|---|---|---|---|
| ponytail | `DietrichGebert/ponytail` | MIT | always | `claude plugin marketplace add DietrichGebert/ponytail`, `claude plugin install ponytail@ponytail` |
| engram | `Gentleman-Programming/engram` | MIT | always | only with `brew` on the PATH: `brew install gentleman-programming/tap/engram`, then `engram setup claude-code`. Without `brew` it prints the command and the [install docs](https://github.com/Gentleman-Programming/engram/blob/main/docs/INSTALLATION.md) and installs nothing |
| unslop | `heydamir/unslop` | CC-BY-4.0 | web UI projects | clones the repo to a temp dir and copies `skills/unslop` plus its `LICENSE` to `~/.claude/skills/unslop`; credit: Damir Sokolovsky (`@heydamir`), https://github.com/heydamir/unslop. skuizops bundles none of it |
| stageshow | `benjitaylor/skills` | MIT | web UI projects | `npx skills add benjitaylor/skills --skill stageshow -g -a claude-code -y` |

A skill counts as installed when its plugin id (`ponytail@ponytail`, `engram@engram`) is in `claude plugin list --json`, or when `~/.claude/skills/<name>` or `.claude/skills/<name>` exists.

### Brief output style

The setup copies `output-styles/brief.md` to `.claude/output-styles/` and sets `"outputStyle": "brief"` in the project's `.claude/settings.json`: answers without filler, pleasantries or hedging, in full sentences, in your language; code, commits and PRs are written normally, and security warnings and irreversible-action confirmations keep their detail. If `outputStyle` is already set in `~/.claude/settings.json`, `.claude/settings.json` or `.claude/settings.local.json`, nothing changes and the setup reports `kept your output style <value>`. To turn it off, remove the `outputStyle` key.

### Plan usage

Before opening Claude with the welcome message, the setup warns that the session uses your plan usage. The welcome suggests `create-verification-skill` with the same warning (the amount depends on the project size and your plan) and the skill runs only after your explicit yes.

Manual:

```bash
claude plugin marketplace add <path-to-this-repo>
claude plugin install skuizops@juicebar
```

## Codex

When `codex` is on the PATH, the setup command also sets skuizops up for OpenAI Codex CLI, and the uninstall reverts only what it added:

- Marketplace and plugin: `codex plugin marketplace add enderdev01/skuizops` (or `upgrade juicebar`) and `codex plugin add skuizops@juicebar`. The Codex manifest is `.codex-plugin/plugin.json`, the marketplace `.agents/plugins/marketplace.json`, and the hooks `hooks/codex-hooks.json`.
- Agents: `~/.codex/agents/skuizops-{kiwi,fig,mango,cherry}.toml`, generated from `agents/*.md`. Haiku maps to `gpt-6.1-terra` and Sonnet to `gpt-6.2-sol`. A preamble tells them to skip the Claude-only tools (Chrome MCP, `TaskStop`).
- Lemon: a `developer_instructions` block between `# skuizops:lemon begin` and `# skuizops:lemon end` at the top of the project's `.codex/config.toml`.
- Trust: `[projects."<root>"] trust_level = "trusted"` in `~/.codex/config.toml`, after a `# skuizops:` note. Codex loads a project's `.codex/config.toml` only with that exact entry. An existing entry in any TOML form is detected and left alone.

Codex does not trust a plugin's hooks on install: open `codex` in the project and run `/hooks` once. Codex hook payloads match Claude's, so the guards run unchanged on Bash. `path-guard` also checks every path named in an `apply_patch` header (`Add File`, `Update File`, `Delete File`, `Move to`), as a tool call or from the shell. Not available in Codex: lint on edit (`check-file`, `apply_patch` gives no `file_path`), the agent emoji, and the update notice (`update-check.mjs codex` prints nothing).

## First run

In your project, ask Claude to run the `create-verification-skill` skill. It adds `scripts/control.mjs`, the feature map under `.claude/verification/features/`, the git hooks and the branch guard.

## Visual checks

Two paths, so agents look at a visual change instead of trusting numbers:

- `node scripts/control.mjs screenshot [route] [--out <file.png>] [--wait <ms>] [--full-page] [--port <n>]` takes a headless screenshot of `route` (default `/`). Without `--out` it writes `$TMPDIR/<project>-screenshot.png`, overwritten on every run. Set `APP = { start, url, expect }` at the top of `scripts/control.mjs` (`create-verification-skill` fills it); `expect` is text only this app's HTML contains (its `<title>`), so another app on the port, even another Vite project, is refused instead of captured. It reuses the app if `APP.url` already answers with it, else starts `APP.start`, and always stops a server it started. `--port` replaces the port of `APP.url` (for a worktree's own dev server, started first; `APP.start` is not run), and a server answering from another checkout is refused. The project provides Playwright: `npm i -D playwright && npx playwright install chromium`.
- For interaction, lemon and cherry can use the Chrome extension tools (`mcp__claude-in-chrome__*`). Lemon starts the dev server in the background and gives cherry the URL.

A visual requirement nobody looked at is BLOCKED, never PASS.

## Language

Agents write PR titles and bodies, and reports to the human, in Spanish. Set `SKUIZOPS_LANG` to change it, for example in `.claude/settings.json`:

```json
{ "env": { "SKUIZOPS_LANG": "en" } }
```

Code, comments and commit messages stay as the project has them.

## Daily

Run the `maintain-verification-skill` skill (for example on a schedule) to keep the feature map true.

The plugin has zero npm dependencies; its tests use `node --test`.
