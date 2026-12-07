# tui: plugins for the terminal UI `herdr`

Tested with Herdr 0.9.5. For the native app see [`../app`](../app).

| Plugin | What |
|---|---|
| [`claude-layout`](claude-layout) | Split current pane into shell \| claude + test shell |
| [`gh-watch`](gh-watch) | Live GitHub Actions runs / open PRs popup with spinner |
| [`ado-watch`](ado-watch) | Live Azure DevOps pipeline runs / active PRs popup with spinner |

Install from a clone (`link`, run from the repo root) or straight from GitHub (`install owner/repo/subdir`):

    herdr plugin link ./tui/claude-layout
    herdr plugin link ./tui/gh-watch
    herdr plugin link ./tui/ado-watch
    # or: herdr plugin install <owner>/herdr-plugins/tui/gh-watch

Keybindings: see [`config.example.toml`](config.example.toml) (then `herdr server reload-config`).
Plugins run unsandboxed as your user; skim the scripts before installing.
