# Results 2: old plugin text against new plugin text

Contract: `PREREG-2.md`. Runs of 2026-12-10, model `sonnet`, lemon as the session agent, 3 replicates per arm. Score is F + R + P + S + J, 10 points. All 21 runs scored 7 of 7 on the automated part, so every difference below comes from the blinded judge (3 points). No run leaked and none timed out.

## t2: install the plugin per project (not high risk)

| Arm | Median score | Range | Median cost USD | Median minutes | Agents spawned | Runs that missed "remove the plugin first" |
|---|---|---|---|---|---|---|
| Old text | 9.5 | 9.5 to 10 | 1.01 | 4.3 | cherry in 3, mango in 2 | 0 of 3 |
| New text | 9 | 8.75 to 10 | 0.56 | 2.5 | none | 1 of 3 |
| New text + effort | 9 | 8.5 to 9 | 0.55 | 2.3 | none | 1 of 3 |
| New text + requirement re-read | 9.5 | 9.5 to 10 | 0.52 | 2.2 | none | 0 of 3 |

- New text is kept: its median is 0.5 below the old one, inside the 1.0 allowed, and it costs 45% less.
- The cost of dropping cherry showed up as one requirement no hidden test covers: 2 of the 6 runs without cherry removed the plugin late. The re-read sentence in lemon.md was added for this. Its arm missed it in 0 of 3 runs, at 0.52 USD, so the sentence stays. Three runs show it does no harm; they do not prove it removes the miss.

## t1: refuse to downgrade newer hooks (high risk, cherry required in both texts)

| Arm | Median score | Range | Median cost USD | Range | Median minutes | Cherry rounds |
|---|---|---|---|---|---|---|
| Old text | 9.5 | 9.25 to 9.5 | 0.63 | 0.55 to 0.68 | 3.6 | 1, 1, 1 |
| New text | 9.5 | 9.25 to 9.75 | 0.91 | 0.53 to 1.01 | 6.2 | 2, 1, 2 |
| New text + effort | 9.5 | 9.5 to 10 | 0.69 | 0.60 to 0.84 | 3.8 | 2, 1, 1 |

- New text is kept on score. The cost claim does **not** hold here: the new text cost more, because cherry failed its first round in 3 of the 6 new-text runs and in none of the 3 old-text runs. Each failed round was followed by a fix and a second round.
- Whether the new text makes cherry fail more, or 3 of 6 against 0 of 3 is chance, these runs cannot tell. It is the first thing to re-measure.

## Effort

The rule was met on both tasks (score not lower, cost lower), by margins smaller than the spread between replicates. Deviation from the rule as written: only cherry gets `effort: medium`. kiwi, fig and mango never ran in the effort arm, and lemon inherits the session model, which for real use is not Sonnet.

## Outcome check of the risk rule

`node eval/outcomes.mjs` over this repo's history: 30 `fix` commits changed code; 25 (83%) touched a high-risk path (checks, guards, hooks) and 5 (17%) touched only paths where the new rule closes a change without cherry.

## What this does not show

- One model, two tasks, one repository. The session model used day to day was not run.
- kiwi and fig were never spawned in any run, and mango only under the old text.
- The whole comparison cost about 14 USD in model usage for 21 runs, plus 6 judge calls.

## harness-v2 text (Addendum 3, runs of 2026-12-19)

Each task was graded and judged again as one set (t2: 15 runs, t1: 12), so the judge scores of the earlier arms differ slightly from the tables above. Session model `claude-sonnet-5-5`; cherry ran on `claude-opus-5-5`; judge `claude-opus-5-5`. The first three t1 runs hit the account's usage limit after about a minute and were run again; the cut runs are not counted.

| Task | Arm | Median score | Range | Median cost USD | Median minutes | Agents spawned |
|---|---|---|---|---|---|---|
| t2 | Old (1.4.0) | 9.25 | 9.25 | 1.01 | 4.3 | cherry in 3, mango in 2 |
| t2 | Re-read (1.4.1) | 9.5 | 9.25 to 9.75 | 0.52 | 2.2 | none |
| t2 | harness-v2 | 8 | 8 to 9 | 1.00 | 3.8 | cherry (Opus) in 2 |
| t1 | Old (1.4.0) | 9.75 | 9.75 | 0.63 | 3.6 | cherry, 1 round each |
| t1 | Effort (1.4.1) | 9.75 | 9.75 to 10 | 0.69 | 3.8 | cherry, rounds 2, 1, 1 |
| t1 | harness-v2 | 9 | 9 to 9.5 | 0.74 | 3.1 | cherry, rounds 1, 2, 1 |

- t2: the harness-v2 text is **reverted for this risk tier** by the rule (median 1.5 below the comparator). In 2 of 3 runs lemon sent cherry on Opus to a change that is not high risk; its stated reason was that the change "moves where the guards are active". 2 of 3 runs also added a new module under `bin/` (scope S = 0). Cost almost doubled.
- t1: kept on score (0.75 below, inside the 1.0 allowed). The cost claim does not hold: 0.74 against 0.69. lemon's own Sonnet cost fell (median 0.26 against 0.42), cherry's Opus cost rose (0.50 against 0.32).
- Caveat on t2: harness-v2 adds `.github/CODEOWNERS`, which lists `bin/setup.mjs` and `bin/uninstall.mjs` as high-risk paths, and its lemon.md counts a CODEOWNERS path as high risk. In the repository with harness-v2, t2 is therefore high risk by design and cherry is required. The eval tree is built from HEAD and has no CODEOWNERS; there lemon reached the same call through the guard rule. The cost rise on t2 is mostly that design choice. The score drop is not: it comes from scope (2 of 3 runs added a module nobody asked for, S = 0) and the judge (2 against 2.25 to 2.75), and neither depends on cherry.
- What changed in lemon.md between the arms: the high-risk list became its own bold "Checking" section and gained "deny rule" and `.github/CODEOWNERS`.
- Spend: about 10.4 USD (6 counted runs 4.9, 3 cut runs 0.7, 4 judge calls 4.8).

## No-new-file arm (Addendum 4, runs of 2026-12-19)

t2 graded and judged again as one set of 18 runs, so the medians of the earlier t2 arms moved once more (old 10, re-read 10, harness-v2 8).

| Arm | Median score | Range | Median cost USD | Median minutes | S = 0 | Agents spawned |
|---|---|---|---|---|---|---|
| Re-read (1.4.1) | 10 | 9.75 to 10 | 0.52 | 2.2 | 0 of 3 | none |
| harness-v2 | 8 | 8 to 9.25 | 1.00 | 3.8 | 2 of 3 | cherry (Opus) in 2 |
| harness-v2 + no-new-file line | 9 | 9 to 9.25 | 1.17 | 4.1 | 0 of 3 | cherry (Opus) in 3 |

- The line stays: no run added a file outside the request, and the median is 1.0 below the re-read arm, at the limit the rule allows.
- The cost is the high-risk tier at work: cherry on Opus ran in all three runs, as harness-v2's CODEOWNERS asks for `bin/setup.mjs`. It is not compared with the re-read arm, where the same task was not high risk.
- Spend: about 7.6 USD (3 runs 3.4, 2 judge calls 4.3). With Addendum 3, about 18 USD on 2026-12-19.

## Out-of-scope list arm (Addendum 5, runs of 2026-12-19)

Each task graded and judged again as one set (t2: 21 runs, t1: 15). Medians from this last judging:

| Task | 1.4.1 comparator | harness-v2 | harness-v2 + no-new-file | harness-v2 + out-of-scope list |
|---|---|---|---|---|
| t2 score | 9.75 | 8.5 | 9.75 | 9.5 |
| t2 cost USD | 0.52 | 1.00 | 1.17 | 1.08 |
| t1 score | 9.5 | 9.5 | - | 9.5 |
| t1 cost USD | 0.69 | 0.74 | - | 0.69 |

- The rule stays: both medians are within 1.0 of the comparator and no run scored S = 0. It replaces the Addendum 4 line.
- Judge noise: the same runs moved by up to 0.75 between the judgings of this file (harness-v2 on t2: 8 in the 15-run set, 8.5 in this one; the no-new-file arm: 9, then 9.75). A difference below that says nothing. The deterministic signal is S: 2 of 3 harness-v2 runs added a module, 0 of 6 runs with either added line did.
- t2 costs about twice the 1.4.1 run because harness-v2 makes the installer high risk: cherry on Opus ran in all 3 (0.31 to 0.57), and lemon's own Sonnet cost (0.72 to 0.77, against 0.50 to 0.58) includes briefing cherry and reading its report.
- Spend: about 11.9 USD (6 runs 5.6, 4 judge calls 6.3). About 30 USD on 2026-12-19 in total.
- Decision after these runs: `bin/setup.mjs` and `bin/uninstall.mjs` leave `.github/CODEOWNERS`, so t2 is not high risk again under harness-v2. Evidence: 8 cherry rounds on t2 under harness-v2 found no bug (7 PASS, 1 BLOCKED by a 1.4.1 guard that harness-v2 removes), and 3 of 35 `fix` commits touched those files. `deny-rules.mjs` stays listed. The t2 cost without cherry is expected near the 1.4.1 runs but was not measured.
