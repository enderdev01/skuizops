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
