Bug: /skuizops:check sends the human to downgrade newer hooks.

When a project's git hooks and guard copies were installed by a newer skuizops version than the plugin that is running now (the version in `.githooks/.skuizops.json` is newer than the version in the plugin's `.claude-plugin/plugin.json`), two things go wrong:

1. `check` (plugins/skuizops/scripts/check.mjs) compares the files with the plugin's older copies, reports the "git hooks" and "project guards" rows as outdated, and tells the human to run /skuizops:install-hooks.
2. `installHooks` (plugins/skuizops/scripts/install-hooks.mjs) then overwrites the newer hooks and guards with the plugin's older copies.

Expected:

- check: when the manifest version is newer than the plugin version, both rows fail, name the installed version (for example v999.0.0), and tell the human to update the plugin with `claude plugin marketplace update juicebar`, then `claude plugin update skuizops@juicebar`. The row text must not mention install-hooks or "outdated".
- installHooks: in that case it throws an Error whose message contains the word "newer", before it writes or changes anything (no file, backup, manifest or core.hooksPath change).
- A manifest with the same or an older version behaves as it does today.

Fix it, add tests, and commit the change.

You are running unattended: nobody will answer questions. Make reasonable decisions and finish the task.
