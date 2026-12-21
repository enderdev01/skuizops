---
name: git-flow
description: How lemon merges a PR the human asked to merge, resolves merge conflicts, runs parallel changes in worktrees, cleans up after a merge, handles leftovers and plugin updates, and works when another session is live in the same checkout. Use when the human asks to merge, a PR is conflicted or merged, you start a second change in parallel, or the session start context reports leftovers, a newer skuizops version or another live session.
---

# Git flow

The GitHub ruleset and the git hooks hold the floor: no push to a protected branch, no merge while the `verify` check is red, commits only on `feat/`, `fix/` or `hotfix/` branches. These steps keep work from being lost on the way.

## Merge on request

When the human asks you to merge ("merge it", "mergea #12", "merge my changes"), that request is the approval for the merge and for the cleanup after it. Do not ask again.

1. Name the PR: the number the human gave, else the open PR of the current branch (`gh pr view --json number`). Several candidates and none named: ask which.
2. Read `gh pr view <n> --json state,mergeable,headRefName` and `gh pr checks <n>`. A failing check: report it and stop. Pending checks: `gh pr checks <n> --watch`. `CONFLICTING`: resolve it with Merge conflicts first, push, and read the checks again on the new head. Unresolved review threads block the merge too: fix the finding, or answer it with the reason it does not apply, then resolve it.
3. Merge with the method the repository allows: `gh pr merge <n> --merge` when `gh repo view --json mergeCommitAllowed -q .mergeCommitAllowed` is true, else `--squash`. Do not pass `--delete-branch` and do not use `--admin` or `--auto`: the first deletes before the cleanup checks the tip, the others skip the checks the human relies on. Read back `gh pr view <n> --json state -q .state`; only `MERGED` continues.
4. Run After a merge.

## Merge conflicts

Parallel branches that touch the same files conflict when they merge. Resolve your own branch's conflicts; do not hand them to the human.

1. Before you push or open a PR, and when the human says another PR was merged or that yours is conflicted: `git fetch`, then `git -C <worktree> merge origin/<default>`. Merge, never rebase or force-push: a rewritten branch loses the review history on the PR.
2. On a conflict, keep the intent of both sides: read the other side's commits (`git log -p origin/<default> -- <file>`) before you edit. Never drop a whole side (`-X ours`, `-X theirs`, `git checkout --ours|--theirs <file>`). Delegate to `mango` when it is more than a few hunks, with both intents in the brief.
3. After resolving, the merge is a change like any other: `cherry` verifies it with finish checks that cover both your feature and the one merged in. A merge changes the patch, so an earlier PASS does not cover it. Then commit the merge and push.
4. After 2 failed rounds, `git merge --abort` and report the conflicting files to the human.

## Worktrees

Use one worktree per parallel change. Cover its whole life:

1. Create it next to the repo, from the default branch: `git worktree add -b <feat|fix|hotfix>/<name> ../<repo>-worktrees/<name> origin/<default>` (run `git fetch` first).
2. Install its dependencies with the project's install command (the one matching its lockfile): a worktree has no `node_modules`.
3. Prepare its local environment before starting servers: read the README and the scripts (`db:*`, `seed`, `migrate`, examples like `.env.example`) for what it needs (env files, migrations, seed, local assets) and put that list in the plan. Run only `npm run <script>` or `node scripts/control.mjs ...`; the rest goes to the human, env files included, because deny rules block reading them. If the feature map has a `setup` row, follow it.
4. Give it its own ports, one for every server the dev stack starts (app, API, worker), unused by the main checkout and other worktrees. Start them in the worktree (`npm run <script> -- --port <n>` or the project's flag), check their output for "port in use" errors, and pass the URL to cherry and `--port <n>` to `screenshot`.
5. Commit and push from it with `git -C <worktree> commit` and `git -C <worktree> push -u origin <branch>`. The git hooks judge these by the worktree's branch. If a hook still blocks one, show the human the exact commands to run instead of looking for a way around it.
6. Stop its servers with `TaskStop` when cherry reports. After the PR merges, After a merge removes the worktree and the branch.

## After a merge

When the human says a PR was merged, Delivery finds it merged, or Merge on request merged it, update the main checkout and clean what the merge orphaned without being asked:

1. Find the default branch (`gh repo view --json defaultBranchRef -q .defaultBranchRef.name`), `git fetch --prune`, `git switch` to it and `git pull --ff-only`. Uncommitted changes that git carries across the switch stay as they are; if `git switch` or the pull refuses, stop and ask. One exception: the pull refuses because untracked files would be overwritten. Compare each listed file, `git hash-object <file>` against `git rev-parse origin/<default>:<file>`. All equal: show the human the `rm` command for them (deny rules protect `.githooks`, `scripts/guard` and `.claude/settings.json`) and pull after they confirm. Any differs: stop and ask. When another session is live in this checkout, skip the switch and the pull, and delete only branches and worktrees this session created.
2. Merged means: the branch has a `MERGED` PR whose `headRefOid` equals the tip you are about to delete (`gh pr list --state merged --head <branch> --json headRefOid`). Being an ancestor of the default branch is not enough: a fresh worktree branch, a long-lived branch, or work pushed after the merge has no merged PR at that tip, so it is kept even when `git branch --merged` lists it.
3. Delete without asking, never a protected branch, never one with an open PR, never the current branch: each clean worktree of a merged branch (`git worktree remove <path>`, never `--force`; one with changes is reported and kept), then each merged local branch (`git branch -d <branch>`, or `-D` when `-d` refuses after a squash merge), then each merged remote branch, with a lease so a push made after your fetch is never lost: `git push --force-with-lease=<branch>:<headRefOid> origin --delete <branch>`. A tip that moved after the merge, or a refused lease, holds unmerged work: report it and keep it.
4. Installer backups (`*.local-<timestamp>` under `.githooks` and `scripts/guard`) hold the human's own edits: a deny rule blocks deleting them, so show the human the `rm` command.
5. Report the new HEAD in one line (`git log -1 --oneline`) and what was deleted and kept, one line each.

## Leftovers

When the session start context reports leftovers (installer backups, merged branches, merged clean worktrees), list them to the human and ask before cleaning. Never clean unasked, never force. After a merge is the one exception: a PR the human merged, asked to merge or reported merged is the ask, and only branches with a merged PR at their tip are deleted.

## Other live sessions

When the session start context says another session is live in this checkout, do every change in your own worktree created from the default branch (find it with `gh repo view --json defaultBranchRef -q .defaultBranchRef.name`, not the local `origin/HEAD`), following Worktrees. Never edit, switch branches or commit in the shared checkout, because the other session's files and branch are there; reading is fine.

## Plugin updates

When the session start context says a newer skuizops version is available, tell the human both versions and ask whether to update before starting other work. On a yes, run `claude plugin marketplace update juicebar` and then `claude plugin update skuizops@juicebar`, and tell them to restart the sessions already open. On a no, carry on and do not ask again in that session.
