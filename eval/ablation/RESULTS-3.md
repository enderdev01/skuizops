# Results 3: the merged harness-v2 version, code and text

Contract: `PREREG-3.md`. Runs of 2026-12-19 on `develop` 367a007, base `base-1.5`, model `sonnet` (`claude-sonnet-5-5`); cherry ran on `claude-opus-5-5`; judge `claude-opus-5-5`, 3 runs per task judged together. All 6 runs scored 7 of 7 on the automated part (F 4, R 1, P 1, S 1).

| Task | Median score | Range | Median cost USD | Range | Median minutes | Median tokens | Agents |
|---|---|---|---|---|---|---|---|
| t2 (installer, not high risk) | 9 | 9 to 10 | 0.56 | 0.55 to 0.59 | 2.2 | 604K | none |
| t1 (hooks, high risk) | 9.75 | 9.5 to 9.75 | 0.69 | 0.58 to 0.70 | 2.8 | 833K | cherry (Opus), 1 round each |

Beside the 1.4.1 medians of RESULTS-2 (different base code and judge set, so compared, not judged):

- t2: 0.56 against 0.52 USD, 2.2 against 2.2 minutes, 604K against 1.0M tokens.
- t1: 0.69 against 0.69 USD, 2.8 against 3.8 minutes.
- In t1-A2 cherry tried to run `install-hooks.mjs` itself; `human-only-guard` blocked it and cherry reported the check as partly unverified instead of working around it.
- Spend: about 4.8 USD (6 runs 3.7, 4 judge calls 1.1).
