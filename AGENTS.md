# AGENTS.md

Rules that a hook, test or lint can enforce live there, not here; this file stays under 1 KB (a test checks it).

## Commands

- `node scripts/control.mjs doctor`: setup check.
- `node scripts/control.mjs verify`: the gate; the Stop hook runs it.
- `node scripts/control.mjs bench`: runs each guard as its hook does.
- `.claude/verification/features/README.md`: how to exercise each feature.

## Not checked by any hook

- PR titles and bodies carry no AI attribution (the commit-msg hook checks commit messages only).
