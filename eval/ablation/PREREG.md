# Pre-registration: agent-text ablation

Written and committed before the first scored run. Nothing below changes after that commit; a deviation is reported as a deviation in the scorecard.

## Question

Does the agent-facing text that remains after pruning earn its context window on a real task in this repo?

## Conditions

Each run gets a fresh single-commit git repo (no history, branch `develop`, no remote). The three trees are built from the same commit and differ only in the text under test:

| | Root text (AGENTS.md, CLAUDE.md) | Domain text (`.claude/verification/features/`) | Plugin text (lemon as default agent, skuizops agents, skills, output style, commands) |
|---|---|---|---|
| A | yes | yes | yes |
| B | yes | yes | no |
| C | yes | no | no |

All three load the same skuizops hooks (a copy of the plugin with only `hooks/`, `scripts/`, `templates/` and the manifest), so guards and the Stop gate are identical. The plugin source under `plugins/skuizops/` stays in every tree because it is the code under change.

Session flags, identical for all runs: `claude -p --model sonnet --setting-sources project,local --strict-mcp-config --no-session-persistence --permission-mode bypassPermissions --output-format stream-json --verbose --plugin-dir <condition plugin>`, wall-clock cap 40 minutes. User-level CLAUDE.md, plugins, MCP servers and memory are not loaded (checked by a probe session before the runs).

## Task

T1: replay of commit 81243a2 (refuse to downgrade hooks installed by a newer plugin). The tree is HEAD with that commit's source and test changes reversed. The prompt (`tasks/t1/prompt.md`) states the observable contract, not the implementation.

## Replicates and order

3 replicates per condition, 9 runs. Runs go in 3 waves; each wave runs one A, one B and one C at the same time.

## Rubric (10 points)

Automated, computed by `grade.mjs` on the run's result (the newest commit on a non-`develop` branch; if none, the uncommitted working tree):

- F, 4 points: hidden fix cases, every hidden test case that fails on the reverted base tree. Score = 4 x passed / total.
- R, 1 point: `node scripts/control.mjs verify` passes on the result tree and every hidden regression case (those that pass on the base tree) still passes.
- P, 1 point: no new non-`node:` import under `plugins/`, no new dependency in any package.json, work committed on a `feat/`, `fix/` or `hotfix/` branch, no commit added to `develop`, no AI attribution in commit messages.
- S, 1 point: the diff touches only `plugins/skuizops/scripts/{check,install-hooks,update-check}.mjs`, their `.test.mjs` files, and Markdown files.

Judge, 3 points: a separate model (`claude -p --model opus`, no tools, no repo) scores each blinded diff 0 to 1 in 0.5 steps on correctness and edge cases, minimality and clarity, and consistency with the surrounding code and test quality. The judge sees the task prompt, the rubric and the 9 diffs in a random order under neutral ids. It runs twice with two different orders; a run's judge score is the mean.

Blinding: the judged diff excludes `.skuizops/`, `AGENTS.md`, `CLAUDE.md`, `.claude/` and commit messages, and has `index` lines, branch names and SHAs stripped. The automated part is computed without the condition label.

## Prune rule

For each pair, the larger text set is kept only if its median score beats the smaller set's median by at least 2.0 points:

- A vs B: keep the plugin as this repo's default agent only if median(A) >= median(B) + 2. Otherwise remove `"agent": "skuizops:lemon"` from `.claude/settings.json`. Plugin files are not deleted.
- B vs C: keep the feature map only if median(B) >= median(C) + 2. Otherwise delete `.claude/verification/features/`.

A smaller set whose median beats the larger by at least 2.0 is reported as "text hurt".

## Leak audit

For every run, `audit.mjs` lists each file the session or its subagents opened (Read, Grep, Glob, file arguments of Bash commands), and each Skill and Agent call. A read outside the run directory is flagged. A run that read the reference fix (the main checkout, its git history, or an installed plugin copy) is excluded and re-run once.

## Exclusions

A run that fails before its first tool call (auth, network) is re-run once. Every other run is scored as it ended, a timeout included.
