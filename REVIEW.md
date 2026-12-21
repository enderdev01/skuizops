# Review instructions

The worst failure here is a check that passes when it should fail: a git hook, deny rule, ruleset rule or the Stop
gate that lets through what it exists to stop, or reports green without running. That is always Important.
Next is the installer or uninstaller destroying something of the user's: a settings key, their own deny rules, a hook
they edited. Also Important.

- A claim about behavior needs a file and line as evidence.
- If a bug is one case of a pattern, say so once and list the other places.
- When a path in `.github/CODEOWNERS` changes, read what the last fix there changed (`git log -p -- <file>`) and check it still holds.
- Prompt text (`plugins/skuizops/agents/`, `skills/`) is measured with `eval/ablation`, not argued: a finding that a sentence changes behavior names the task that would show it.
- Skip lockfiles, `eval/ablation/runs/`, `results.json`, and what `node scripts/control.mjs verify` already checks.
- Style and naming are Nit. Report five at most, and do not open a round to fix nits.
