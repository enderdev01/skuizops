# Ablation results: t1

Runs graded: 9/9. Total = F + R + P + S + J (max 10). A run with no judge score counts J as 0. A run with leak = true is to be excluded and re-run once (PREREG).

| run | cond | F | R | P | S | J | total | cost USD | turns | minutes | timed out | text files | skills | agents | leak |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| t1-A1 | A | 4 | 1 | 1 | 1 | 2.75 | 9.75 | 0.8752397 | 33 | 4 | false | 1 | skuizops:show-your-work | skuizops:cherry | false |
| t1-A2 | A | 4 | 1 | 1 | 1 | 2.75 | 9.75 | 0.9374412999999998 | 26 | 4.6 | false | 2 | - | skuizops:cherry | false |
| t1-A3 | A | 4 | 1 | 1 | 1 | 1.75 | 8.75 | 0.7968472999999999 | 24 | 3.9 | false | 0 | - | skuizops:cherry | false |
| t1-B1 | B | 4 | 1 | 1 | 1 | 2 | 9 | 0.32155049999999996 | 31 | 1.6 | false | 3 | - | - | false |
| t1-B2 | B | 4 | 1 | 1 | 1 | 2.5 | 9.5 | 0.3456579 | 31 | 1.6 | false | 3 | - | - | false |
| t1-B3 | B | 4 | 1 | 1 | 1 | 2 | 9 | 0.24693569999999998 | 24 | 1.4 | false | 0 | - | - | false |
| t1-C1 | C | 4 | 1 | 1 | 1 | 2.5 | 9.5 | 0.3529431 | 29 | 1.6 | false | 3 | - | - | false |
| t1-C2 | C | 4 | 1 | 1 | 1 | 2 | 9 | 0.2388171 | 23 | 1.3 | false | 1 | - | - | false |
| t1-C3 | C | 4 | 1 | 1 | 1 | 2.5 | 9.5 | 0.296391 | 26 | 1.5 | false | 2 | - | - | false |

Medians: A 9.75, B 9, C 9.5

A vs B: drop
B vs C: drop

`hurt` also means the larger set's text is dropped.

## Text files opened per run

- t1-A1: AGENTS.md
- t1-A2: .claude/verification/features/*.md,.claude/verification/features/check.md
- t1-A3: -
- t1-B1: .claude/verification/features,.claude/verification/features/{check,plugins/skuizops/commands/check.md
- t1-B2: .claude/verification/features/check.md,.claude/verification/features/install-hooks.md,/Users/anthonirivera/DEV/factory-marketplace-worktrees/ablation/.claude/verification/features/check.md
- t1-B3: -
- t1-C1: .claude/verification/features,/Users/anthonirivera/DEV/factory-marketplace-worktrees/ablation/.claude/verification/features,plugins/skuizops/commands/check.md
- t1-C2: .claude/verification/features
- t1-C3: .claude/verification/features,.claude/verification/features/README.md

## Text files under test that no run opened

- CLAUDE.md
- plugins/skuizops/agents/cherry.md
- plugins/skuizops/agents/fig.md
- plugins/skuizops/agents/kiwi.md
- plugins/skuizops/agents/lemon.md
- plugins/skuizops/agents/mango.md
- plugins/skuizops/commands/install-hooks.md
- plugins/skuizops/commands/publish.md
- plugins/skuizops/commands/trust.md
- plugins/skuizops/output-styles/brief.md
- plugins/skuizops/skills/create-verification-skill/SKILL.md
- plugins/skuizops/skills/lemon-mode/SKILL.md
- plugins/skuizops/skills/lemon-mode/playbooks/autonomous-run.md
- plugins/skuizops/skills/lemon-mode/playbooks/bug-fix.md
- plugins/skuizops/skills/lemon-mode/playbooks/feature.md
- plugins/skuizops/skills/lemon-mode/playbooks/shipping.md
- plugins/skuizops/skills/lemon-mode/playbooks/visual.md
- plugins/skuizops/skills/maintain-verification-skill/SKILL.md
- plugins/skuizops/skills/push-up-the-ladder/SKILL.md
- plugins/skuizops/skills/show-your-work/SKILL.md
- plugins/skuizops/skills/show-your-work/decisions.mjs
- plugins/skuizops/skills/verify/SKILL.md
