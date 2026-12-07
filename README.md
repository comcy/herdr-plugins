# herdr-plugins

Extensions for [Herdr](https://herdr.dev). Herdr comes in two flavors with different extension systems, so the repo is split by what you run:

| Folder | For | What is in it |
|---|---|---|
| [`app/`](app) | the native **herdr-app** (main focus) | mods (JavaScript panels, dialogs, widgets), layouts, themes, helpers (idle watcher), tests |
| [`tui/`](tui) | the terminal UI **`herdr`** | plugins (`herdr-plugin.toml` + shell scripts) |

Start with [`app/README.md`](app/README.md) (install: `app/install.sh`) or [`tui/README.md`](tui/README.md) (install: `herdr plugin link ./tui/<plugin>`).

`gh-watch` and `ado-watch` exist on both sides: same idea (live GitHub Actions/PRs, Azure DevOps pipelines/PRs), but separate implementations, shell scripts for the TUI and JavaScript mods for the app. They share no code, only the `gh` / `az` CLIs they call, so there is no common folder. One will be added if code is ever actually shared.

Plugins and mods run unsandboxed as your user; skim the scripts before installing.
