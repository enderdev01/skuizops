Bug: the setup installs the skuizops plugin for the whole user, so its hooks and guards run in every Claude Code session on the machine.

`bin/setup.mjs` runs `claude plugin install skuizops@juicebar` without a scope, and `bin/uninstall.mjs` removes the plugin the same way. `claude plugin list --json` returns one entry per install: `{ id, version, scope, projectPath }`, where `scope` is `"user"` or `"project"` and `projectPath` is set for a project-scope install.

Expected, in `bin/setup.mjs`:

- The plugin is installed and updated with `--scope project`, run in the project root, and also in the session folder when the setup starts in a subfolder of the repo.
- `pickPluginAction(list, dir)` returns `"update"` only when `list` has a project-scope install of `skuizops@juicebar` whose `projectPath` is `dir`, else `"install"`. A user-scope install, another project's install and another plugin do not count.
- `pluginVersion(list, dir)` returns the version of that same install, or `null`.
- A new export `hasUserPlugin(list)` is true when `list` has a user-scope install of `skuizops@juicebar`. When it is, the setup tells the human how to remove it: `claude plugin uninstall skuizops@juicebar --scope user`.

Expected, in `bin/uninstall.mjs`:

- `uninstallPlugin(exec, dirs)`: `exec(cmd, args, opts)` now takes an options object. For each folder of `dirs` that has a project-scope install it runs `claude plugin uninstall skuizops@juicebar --scope project` with `opts.cwd` set to that folder. When a user-scope install exists it also runs `claude plugin uninstall skuizops@juicebar --scope user`. It returns `{ status: "skip", message: "not installed" }` when neither exists, and it never uninstalls another project's install.
- A new export `pluginElsewhere(exec)` resolves to true while `claude plugin list --json` still lists any install of `skuizops@juicebar`, and to false when the `claude` binary is missing (`ENOENT`). Any other error is thrown.
- `uninstall` removes the plugin first. While another project still has the plugin it keeps the marketplace and the `extraKnownMarketplaces.juicebar` setting, and does not run `claude plugin marketplace remove juicebar`.

Fix it, update the tests and the READMEs that describe the install, and commit the change.

You are running unattended: nobody will answer questions. Make reasonable decisions and finish the task.
