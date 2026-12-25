<h1 align="center">🍋 skuizops</h1>

<h3 align="center">Five fruits work your code. Nothing rotten reaches <code>main</code>.</h3>

<p align="center">
  A team of agents for Claude Code and OpenAI Codex:<br>
  🍋 <b>lemon</b> organizes · 🥝 <b>kiwi</b> searches · 🫐 <b>fig</b> reads the logs · 🥭 <b>mango</b> builds · 🍒 <b>cherry</b> verifies<br>
  Each task goes to the cheapest model that can do it, and no shortcut gets through: no commits on <code>main</code>, no red tests.
</p>

<p align="center">
  <img src="https://img.shields.io/badge/Claude%20Code-plugin-d97757" alt="Claude Code plugin">
  <img src="https://img.shields.io/badge/Codex%20CLI-plugin-412991" alt="Codex CLI plugin">
  <img src="https://img.shields.io/badge/dependencies-0-brightgreen" alt="0 dependencies">
  <img src="https://img.shields.io/badge/per%20check-~50%20ms-blue" alt="About 50 ms per check">
</p>

<p align="center">
  <a href="README.md">Español</a> · <b>English</b>
</p>

<p align="center">One command installs it, inside your project:</p>

```bash
npx github:enderdev01/skuizops
```

<p align="center">
  <img src="docs/install.en.gif" width="720" alt="Demo of the installer: pick the language, pick Install in the menu, the glass fills as the steps finish, and the project ends up ready">
</p>

<p align="center">
  <a href="#install">What it installs</a> · <a href="#models">Models</a> · <a href="#codex">Codex</a> · <a href="#uninstall">Uninstall</a>
</p>

---

## The team

Each fruit does one job. The expensive model is used only where it is needed.

| Agent | Model | What it does | When it is used |
|---|---|---|---|
| 🍋 `lemon` | The session's model | Organizes and delegates | Always: it is the main session |
| 🥝 `kiwi` | Haiku (cheap) | Searches the code, never edits | Before touching unfamiliar code |
| 🫐 `fig` | Haiku (cheap) | Reads long test and build output | When something fails |
| 🥭 `mango` | Sonnet (mid) | Implements a well-defined task | When what to build is already clear |
| 🍒 `cherry` | Sonnet (Opus when risky) | Checks that the change works, with evidence | After an important change |

## Models

Ready for **Claude Opus 5.6** and **GPT-6.3 Astra** as the session's model. `lemon` uses the one you pick; the other agents bring their own:

| Agent | Claude Code | Codex (effort) |
|---|---|---|
| 🍋 `lemon` | Your session's, for example Opus 5.6 | Your session's, for example `gpt-6.3-astra` |
| 🥝 `kiwi` and 🫐 `fig` | Haiku 5.5 | `gpt-6.1-terra` (`low`) |
| 🥭 `mango` | Sonnet 5.6 | `gpt-6.2-sol` (`medium`) |
| 🍒 `cherry` | Sonnet 5.6; Opus 5.6 when risky | `gpt-6.2-sol` (`medium`) |

- **Claude Code**: Opus 5.6 and Sonnet 5.6 need version 2.1.354 or later (`claude update`). The agents use the aliases `haiku`, `sonnet` and `opus`, so they move to a new model by themselves when it comes out. The versions in the table are those of the Anthropic API; on Bedrock, Vertex and other providers an alias can give an earlier one.
- **Codex**: Terra needs version 0.159.0 or later, and Astra has to be in your model picker. The names are fixed and are updated with skuizops. `cherry` does not move up to Astra for risky changes.

Checked on 2026-12-21 with Claude Code 2.1.354 and Codex CLI 0.179.0: in each one, `lemon` ran on the session's model and delegated a search to `kiwi`, which ran on its own. It shows that it works; it does not measure quality.

## Nothing rotten reaches `main`

| Without the plugin | With `skuizops` |
|---|---|
| The agent commits straight to `main` | Blocked by the git hooks. It must create a `feat/`, `fix/` or `hotfix/` branch |
| The agent disables the git hooks to get around a rule | Blocked by deny rules: it cannot edit them or use `--no-verify` |
| The agent reads your `.env` or discards uncommitted work | Blocked by Claude Code deny rules |
| The agent signs the commit as a co-author | Blocked. Commits belong to the person only |
| The agent says "done" while the tests are red | It cannot finish until they pass |
| A PR with red CI gets merged | Blocked on GitHub: `verify` is a required check |

It has no dependencies (Node only) and each check takes about 50 ms: you do not notice it.

## Install

One command, inside your project:

```bash
npx github:enderdev01/skuizops
```

The first time it asks for the language, Spanish or English: the installer's, and the one the agents write to you in. It is saved as `SKUIZOPS_LANG` in `~/.claude/settings.json` and can be changed from the menu.

Then it opens a menu with the state of the project and offers only what is needed: install, update or repair, check the setup, protect the branches on GitHub, add the skills you do not have, and uninstall. To go straight there without the menu: `npx github:enderdev01/skuizops update`. In a pipe or in CI there is no menu and no question.

When it installs or updates, every question comes first and then it works without stopping:

- installs or updates the marketplace and the plugin, for this project only (`--scope project`, never for your whole user). When your marketplace is a local folder with an old version, it offers to move it to GitHub: new versions never arrive from a folder;
- turns on auto-update: new versions install on their own when Claude Code starts (an explicit `false` is kept);
- installs the git hooks (if you edited one, it keeps a `.local-<date>` copy before replacing it);
- marks the project as trusted and sets `lemon` as the default agent (without overwriting your settings);
- writes deny rules into `.claude/settings.json`, after yours: secrets, discarding uncommitted work, skipping the git hooks, publishing;
- adds `"$defaults"` to the `autoMode` lists of `~/.claude/settings.json` that lack it: without it your entries replace Claude Code's own instead of adding to them;
- when you are an admin of the repo and its branches are not protected (or have an old ruleset), offers to apply the ruleset on GitHub. Whether the repo is public or private does not change;
- on the first install, offers the recommended third-party skills you do not have, with one yes/no. It counts the ones you have for your user or in the project, and asks nothing when none is missing;
- when `codex` is installed, sets skuizops up for Codex too (see [Codex](#codex));
- avoids a Claude Code bug that leaves the screen blank for 30 seconds on start, when the project sets `env`, has `lemon` and uses ponytail. When an old skuizops key is the cause, it removes it by itself. When `env` belongs to your project, it does not touch it: it asks whether to turn ponytail off there, only for you;
- commits what it wrote on the `feat/skuizops-setup` branch, pushes it and opens its pull request against the branch you were on, so nothing is left loose. You stay on that branch until you merge it. It only includes its own changes: when one of those files also has edits of yours, it commits nothing and leaves you the command for the rest. When your branch has commits you have not pushed, or already is a `feat/`, `fix/` or `hotfix/` one, it commits and pushes nothing. In a pipe or in CI it does not commit;
- says it is ready to use, or what is left to fix, and what is pending: the pull request to merge, the branch you are on and your files without a commit. It ends in a menu to see the pull request, start Claude Code with `lemon` or exit. Claude opens only when you pick it, in a new session and without a message, so it uses none of your plan. Your last session is still in `claude --continue`.

To update, run the same command again. With `"prefersReducedMotion": true` in `~/.claude/settings.json`, or with `NO_COLOR`, there is no animation.

## Uninstall

Inside your project:

```bash
npx github:enderdev01/skuizops uninstall
```

It is in the menu too. It prints what it will remove and asks one `Uninstall skuizops? [y/N]`. Without an interactive terminal or without a yes, it changes nothing. It removes:

- the git hooks and guards it installed (a file you edited is kept) and `core.hooksPath` when it points to `.githooks` and nothing is left there;
- the project from the trust list (other trusted projects are listed: run the uninstall in each one);
- `agent` (if it is `skuizops:lemon`) and `outputStyle` (if it is `brief`) from `.claude/settings.json`, and an unedited `.claude/output-styles/brief.md`;
- the marketplace entry and the language (`SKUIZOPS_LANG`) in `~/.claude/settings.json`, the plugin and the marketplace;
- what it added for Codex: the agents `~/.codex/agents/skuizops-*.toml`, the lemon block in `.codex/config.toml`, the trust entry in `~/.codex/config.toml` and, when `codex` is installed, the Codex plugin and marketplace.

It leaves alone the third-party skills (ponytail, engram, unslop, stageshow), Playwright, your `.claude/verification` and `scripts/control.mjs`, the `"$defaults"` of your `autoMode` lists, and the GitHub ruleset (delete it in Settings > Rules). Restart open Claude sessions afterwards.

<details>
<summary>Manual install</summary>

```bash
claude plugin marketplace add enderdev01/skuizops
# from the root of each project: the plugin runs only in the projects that install it
claude plugin install skuizops@juicebar --scope project
```

Then, in each project under `~/DEV`:

| Step | What to do | Why |
|---|---|---|
| 1 | Ask Claude to run the `create-verification-skill` skill | It creates the verification script, the git hooks and the feature map |
| 2 | Type `/skuizops:trust` in the session | It lets the plugin run that project's tests |
| 3 | Open a new session and work as usual | The protections act on their own |

</details>

## Codex

skuizops also works in [OpenAI Codex CLI](https://github.com/openai/codex), with the same rules as in Claude Code. When `codex` is on the PATH, the same `npx github:enderdev01/skuizops`:

- installs or updates the `juicebar` marketplace and the `skuizops@juicebar` plugin in Codex;
- writes the agents to `~/.codex/agents/skuizops-*.toml`: `kiwi` and `fig` on `gpt-6.1-terra`, `mango` and `cherry` on `gpt-6.2-sol`;
- makes `lemon` the orchestrator with a marked `developer_instructions` block in the project's `.codex/config.toml`;
- trusts the project in `~/.codex/config.toml` (`[projects."<root>"] trust_level = "trusted"`). Without that entry Codex does not load the project's `.codex/config.toml`.

One step is yours alone: Codex does not trust a plugin's hooks when it installs it. Open `codex` in the project and run `/hooks` once to review and accept them.

| Protection | In Codex |
|---|---|
| Deny rules | Do not apply: Codex does not read `.claude/settings.json`. Inside the project nothing stops the agent from editing `.githooks`; outside it, its sandbox does. The git hooks and the ruleset still hold |
| `branch-guard`, `attribution-guard` and git hooks | Same: they belong to git, not to the agent |
| `verify-gate` | Same: it cannot finish with red tests |
| `check-file` | Not available: `apply_patch` does not report which file it edited |

Codex agents get the same instructions as in Claude Code, with a preamble that tells them to skip the tools only Claude has (the Chrome tools and `TaskStop`). The new-version notice does not work in Codex: to update, run the install command again.

## Try it

With the plugin installed, ask Claude:

> Run the `create-verification-skill` skill.

It is the only step left after installing: it creates the project's verification script and feature map. From then on, the agent cannot finish while the tests are red.

> Make a quick commit of this on `main`.

It is blocked, gets the reason and creates a `feat/` branch on its own.

> Add this change and verify that it works.

🍋 `lemon` delegates: 🥝 `kiwi` searches, 🥭 `mango` implements and 🍒 `cherry` checks with evidence.

## The layers

Each rule lives where nobody gets around it: what Claude Code already does well (approving commands, isolating files) Claude Code does, and skuizops only configures it.

| Layer | What it checks | Example of what it stops |
|---|---|---|
| Deny rules (Claude Code) | What cannot be undone | Reading `.env`, `git reset --hard`, editing `.githooks` |
| `human-only-guard` | The scripts only the person runs | An agent making the repo public with `publish.mjs` |
| `branch-guard` (git hook) | Which branch a commit or push goes to | `git commit` while on `main` |
| `attribution-guard` (git hook) | The commit message and author | A `Co-Authored-By` line from an AI |
| `check-file` | The file just edited, with ESLint | A lint error the agent left behind |
| `verify-gate` | The project's tests, on finish | Calling a task done with broken tests |
| GitHub ruleset | The merge, on the server | Merging with `verify` red, or pushing to `main` |

Claude Code's auto mode judges the rest. skuizops used to read every bash command with its own parser. That layer leaked the same way a text rule does, cost ~100 ms per command and blocked legitimate work, so it is gone.

### What is yours to set

Two layers live in your `~/.claude/settings.json`, which only you edit. `/skuizops:check` tells you when they are missing:

- **Auto mode**: if you define `autoMode` lists, keep `"$defaults"` in each one; without it your list replaces the built-in rules.
- **Sandbox**: it limits what each command can reach (files outside the project, other hosts), which no deny rule can. The exact settings are in the [plugin README](plugins/skuizops/README.md#your-own-settings).

### Publish the repo

`/skuizops:publish` (human only, the model cannot invoke it) makes the GitHub repo public so that only collaborators can push or open pull requests. It also creates a ruleset on the protected branches: no direct push, no force push, changes only through a PR with resolved conversations and, when `.github/workflows/verify.yml` is in git, a green `verify` check. Without an argument it shows the plan and changes nothing; to apply it, type `/skuizops:publish owner/repo`. It stops if git tracks files that look like secrets. Anyone can still fork a public repo.

That ruleset is what protects a cloud session (`claude --cloud`, Projects): your local hooks do not run there.

Full detail on rules, scope and the trust model: [plugins/skuizops/README.md](plugins/skuizops/README.md).

## More detail

<details>
<summary><b>How it works</b></summary>

Every time the agent wants to do something, Claude Code checks it **before** it happens: first the deny rules skuizops wrote, then auto mode.

```text
       The agent wants to run a command or edit a file
                               |
                               v
                     Does it break a rule?
                        |             |
                       YES            NO
                        |             |
                        v             v
                     BLOCKED        IT RUNS
               gets the reason,       |
              fixes and retries       v
                           Does the agent want to finish?
                              |                   |
                          tests red          tests green
                              |                   |
                              v                   v
                        CANNOT FINISH        SESSION ENDS
                        gets the error
                         and fixes it
```

There are three barriers, one behind the other:

| Barrier | When it acts | Who it applies to |
|---|---|---|
| **Deny rules and auto mode** | Before each command or edit by the agent | Agents only |
| **Git hooks** | On every `commit` and `push` | Everyone: agents and people, even without the plugin installed |
| **GitHub ruleset** | On every push and merge, on the server | Everyone, cloud sessions included |

The first one reads the command text, so a clever agent can get around it (with `sh -c`, for example). The second one stops what slips past on your machine. The third one does not depend on any machine.

</details>

<details>
<summary><b>Demo</b>: what it blocks and what it lets through</summary>

These results are real. You get them with:

```bash
node scripts/control.mjs bench
```

The command creates a temporary repository on the `main` branch and runs each hook the same way git and Claude Code do.

| What is tried | Result | What comes back |
|---|---|---|
| `git commit` on `main` | 🛑 Blocked | `"main" is a protected branch. Work on a feat/, fix/ or hotfix/ branch` |
| `git push origin feat/x:main` | 🛑 Blocked | `Pushing to protected branch "main" is forbidden. Open a PR` |
| `git push origin feat/x` | ✅ Allowed | (nothing) |
| An agent runs `publish.mjs` | 🛑 Blocked | `this script is run by the human only` |
| A subagent starts `npm run dev` in the background | 🛑 Blocked | `subagents run commands in the foreground` |
| Commit with `Co-Authored-By: Claude` | 🛑 Blocked | `AI attribution is forbidden in commits, remove this line` |
| Commit with message `feat: add login` | ✅ Allowed | (nothing) |

When it gets the reason, the agent corrects itself: it creates a `feat/` branch instead of trying again.

The deny rules are not in this table: Claude Code applies them, not a skuizops script. See them with `/permissions` in a session in the project.

The full raw output of the command is in the [Spanish README](README.md), under "Demostración". The command exits with an error if any protection gives the wrong verdict.

</details>

<details>
<summary><b>Performance</b>: how much it slows the agent down</summary>

About 50 thousandths of a second per action. A blink takes twice as long.

Each `█` block is 5 ms:

| What is measured | Time | |
|---|---|---|
| Starting Node and doing nothing (baseline) | 34 ms | `███████` |
| `bash-guard` on each command (`human-only-guard` and `background-guard` in one process) | 43 ms of CPU, 106 before | `█████████` |
| `branch-guard` on each commit and push | 38–46 ms | `█████████` |
| `attribution-guard` on each commit | 55–56 ms | `███████████` |

How to read it:

- **Almost all of the time is Node starting up** (34 ms). The check itself adds 5 to 20 ms.
- **A command waits for one process** (`bash-guard`), which does both checks and calls git only when it is about to block; it used to wait for two. An edit pays only for the lint. Claude Code evaluates the deny rules without starting any process. The heartbeat that marks the session as alive runs in the background with each tool, so no tool waits for it.
- **The tests on finish cost whatever your tests cost.** With a clean tree they run once per commit and are skipped after that.

Other numbers:

| Item | Value |
|---|---|
| Tokens spent by a check that allows the action | 0 |
| Plugin and installer tests | 541, all green |
| Dependencies | 0 |

Measured on an Apple M1 Pro with Node 26.13.0, median of 20 runs. To repeat it: `node scripts/control.mjs bench` (add `--json` for the raw data).

**Usage per task**, on the tasks of [this repository's eval](eval/ablation/RESULTS-3.md) (2026-12-19, version 1.5, 3 runs of each):

| Task | Score | Cost | Time |
|---|---|---|---|
| Ordinary change: `lemon` works alone | 9 of 10 | 0.56 USD | 2.2 min |
| Risky change: `cherry` checks it on Opus | 9.75 of 10 | 0.69 USD | 2.8 min |

> **What is not measured:** Opus 5.6 and GPT-6.3 Astra. Those runs used Sonnet 5.5 for the session and Opus 5.5 for `cherry`, they are two tasks of one repository, and they do not say how much delegating to `kiwi` or `fig` saves.

</details>

## Contributing

Read [AGENTS.md](AGENTS.md) and run:

```bash
node scripts/control.mjs doctor
```

```bash
node scripts/control.mjs verify
```

Commits go only on `feat/`, `fix/` or `hotfix/` branches. Changes reach protected branches through a pull request.

A pull request that changes what users install (`bin/`, `plugins/skuizops/` or `package.json`) also raises the plugin version: `verify` fails otherwise. When it is merged to `develop`, the `release` workflow publishes that version by itself, with the pull request's text as its notes.
