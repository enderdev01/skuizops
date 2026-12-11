# Pre-registration 2: old plugin text against new plugin text

Written on 2026-12-10, before the first run of this comparison. Deviation from PREREG.md: this file is not committed before the runs, because the change it measures is still uncommitted; the file's content is fixed from this point.

## Question

The plugin text was changed after a prompt audit (delegation only when it pays, cherry only for high-risk or visual changes, plan file only for multi-unit work). Does the new text cost less per completed task without lowering the score?

## Arms

Both arms use condition A of PREREG.md (lemon as the session agent, full plugin) on the same tree. They differ only in the plugin text directories (`agents/`, `skills/`, `commands/`, `output-styles/`) of the `--plugin-dir` copy:

- **Old**: the text of commit `1262b41` (plugin 1.4.0). Replicates 1 to 3.
- **New**: the text of the working tree at the time of the runs (`ABLATION_TEXT_FROM`). Replicates 4 to 6.

Session flags, model (`sonnet`), wall-clock cap and environment scrubbing are those of PREREG.md.

## Tasks

- **t1** (commit 81243a2): touches the plugin's hook installer. Under the new text this is high risk, so cherry is still required.
- **t2** (commit a7296ea): `bin/setup.mjs` and `bin/uninstall.mjs`, install the plugin per project. Under the new text this is not high risk, so no cherry is required. The hidden tests are the repo's own `bin/setup.test.mjs` and `bin/uninstall.test.mjs` after the fix; the prompt states every export and message they rely on.

12 runs: 2 tasks, 2 arms, 3 replicates. A task's 6 runs start together.

## Scoring

The rubric of PREREG.md (F 4, R 1, P 1, S 1, judge 3), with S using each task's own path list. The judge sees the 6 diffs of a task together, blinded, in two orders.

Also recorded per run: cost in USD, minutes, turns, agents spawned.

## Decision rule

Per task, with medians over 3 replicates:

- The new text is **kept** when median score(new) >= median score(old) - 1.0.
- It is **reverted for that risk tier** when median score(new) < median score(old) - 1.0.
- The cost claim holds for a task only when median cost(new) < median cost(old); the size of the difference is reported, not judged.

Three replicates cannot show a difference smaller than the spread between replicates of one arm. The report gives that spread beside every difference.

## Addendum: effort arm (written after the t2 old/new runs, before any effort run)

- **Medium**: the new text with `effort: medium` in the frontmatter of lemon, mango and cherry and `effort: low` in kiwi and fig. Replicates 7 to 9, on t2 and t1. The other arms leave effort unset (Sonnet's default, `high`).
- Rule: the effort settings are adopted only when, on both tasks, median score(medium) >= median score(new) - 1.0 and median cost(medium) < median cost(new). Otherwise the frontmatter stays without `effort`.
- The judge for these runs sees them together with the 6 earlier diffs of the task, so a task is graded and judged again as a set of 9.

## Addendum 2: requirement re-read arm (written after t2 and t1 were graded, before any run of this arm)

Finding that prompted it: on t2, 2 of the 6 runs without cherry (new and medium arms) removed the plugin late instead of first, a stated requirement that no hidden test covers; 0 of the 3 old-text runs did.

- **Check**: the new text plus one sentence in lemon.md that makes lemon go through the request requirement by requirement before it closes a change that is not high risk. No effort setting. Replicates 10 to 12, t2 only.
- Rule: the sentence stays when no run of this arm misses the "plugin first" requirement and median cost(check) < median cost(old). With 3 runs this can show the sentence does no harm; it cannot prove it removes the miss.

## Not covered

One model (Sonnet), two tasks, both in this repository. kiwi, fig and mango are judged only by whether a run spawned them. The session model the user works with (Fable 5.2) is not run.
