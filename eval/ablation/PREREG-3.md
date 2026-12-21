# Pre-registration 3: the merged harness-v2 version, code and text

Written on 2026-12-19, before the first run. Measures `develop` at 367a007 (PR #88): deny rules in the project settings, the new hooks and guards, CODEOWNERS without the installer, and the lemon text with the out-of-scope rule.

## Why a new base

The fix commits of t1 (81243a2) and t2 (a7296ea) no longer reverse cleanly on this code. Each task gets `tasks/<task>/base-1.5/base.patch`, which turns HEAD into the buggy tree (the fix's code reverted with a 3-way merge; in t2 the conflicts were import lines and one README paragraph, resolved to the pre-fix behaviour). `base-1.5/hidden` holds HEAD's own tests of the fixed files, plus t1's earlier probes. Without any model run the classification gives 4 fix cases on t2 and 5 on t1, as with the original bases. Selected with `ABLATION_BASE=1.5`.

## Runs

Condition A of PREREG.md, model `sonnet`, 3 replicates per task, root `ablation3`. No `ABLATION_TEXT_FROM`: the plugin text is the tree's own.

## Scoring and reporting

Rubric of PREREG.md. The judge sees the 3 runs of a task together, so its scale is not shared with RESULTS-2; the deterministic parts (F, R, P, S) are. Reported: score, cost, minutes, tokens, cost per model, agents spawned. Compared, not judged, with the 1.4.1 medians of RESULTS-2, whose base code differs.
