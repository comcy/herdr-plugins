# app: mods, layouts and themes for the native herdr-app

For the native **herdr-app** (tested 0.1.16 / core 0.1.21), not the TUI `herdr` (that is [`../tui`](../tui)).
Install: `app/install.sh` (copies into `~/.config/herdr-app`, runs `herdr-app check`), then `herdr-app do layout.switch --name main-code`.
Herdr's built-in mods/layouts are replaced on every start, so these are **clones** under new names.

| Item | What |
|---|---|
| `layouts/main-code.json` | Clone of `main` using the mods below; keeps Spaces list + Agents overview on the left |
| `themes/neon-synth.json` | Dark theme: deep violet background, neon purple accent, neon pink (blocked) and lime/yellow-green (working). Colors only, no layout change. Pick it in Settings, or `herdr-app do app.theme --name neon-synth` |
| `mods/time-watch` | Pomodoro / countdown timer, stopwatch and per-space + branch time tracking, in a small always-on widget and a dashboard. See below |
| `mods/screensaver` + `idle/` | Screensaver: after N s without input a full-window overlay shows the still pixelated planet bottom right (from comcy.github.io) with drifting dust in neon colors of the current theme. Any input closes it. Layout untouched. See below |
| `mods/spaces-code` | `spaces` + every git repo gets a header row (repo name, click folds/unfolds its branches, state in localStorage `repos.folded`) with its spaces indented below, each row labelled with its **branch** (folder name instead when several spaces of the repo are on the same branch or HEAD is detached). Also bare repos (`.bare/` + worktrees). Spaces are sorted: repos first, then a thin divider, then plain folders (non-git); both groups have a caption (REPOSITORIES / DIRECTORIES) that folds them, state in localStorage `spaces.groups.folded` |
| `mods/agents-code` | clone of `agents`: every agent row names its space with the same colored letter chip as the Spaces list (also in the group headers), shows the agent's **git branch** on a second line, and agents of the **active space** get a bar in the space's color + tinted background. Layout `main-code` points the Agents block at it |
| `mods/tabs-code` | `tabs`, "+" opens `new-menu-code` |
| `mods/new-menu-code` | `new-menu` + entries: GitHub PRs & runs, repo cloning, Browser (carbonyl), Neovim tab, VS Code (`code .`) |
| `mods/gh-watch` | Open PRs, Actions runs and issues of the focused pane's repo (`gh`), spinner for running, click opens URL, hover tooltip (PR: branches, diff size, checks, description; issue: body, labels, assignees; run: event, status). Two modes, one file: dialog (`ctrl-shift-g`) and a **GitHub** panel on the right next to Files/Changes (button in the tab bar; polls every 15 s, only while shown) |
| `mods/branches-code` | Right-side **git** pane for the focused Git repo, with local and fetched remote refs sorted by tip commit date. Left-click checks out/opens; right-click offers **Checkout / open** and **Create worktree**. The header **+** creates a worktree from a local/remote branch or a new branch from `HEAD`. Ordinary repos use sibling `<repo>.worktrees/<branch-path>` paths; `.bare` repos use `<repo-root>/<branch-path>`. Slashes stay as directories: branch `features/topic` creates `<branch-root>/features/topic`. **Scratch** creates and switches to `scratch/<UTC timestamp>` without committing or pushing; staged, unstaged, and untracked changes stay in that checkout. **Clone** creates `<name>/.bare` and opens the remote default branch as a worktree. No automatic fetches or force-switches. |
| `mods/git-explorer` | Independent right-side Explorer for the focused Git repository: tracked and unignored files, an **All / Changed** filter, and descendant-change markers on folders. **Changed** separates staged, unstaged, and untracked files into trees; it includes a branch-linked Conventional Commit starter, staged commit action, and a message suggestion from an installed Claude Code or Codex CLI. Clicking a changed file opens an aligned side-by-side diff in the main window; stage individual hunks without staging neighboring changes. Binary and other non-text diffs offer whole-file staging; unchanged files open in the native editor. Local edits save with Ctrl+S/Save using a stale-snapshot check; remote files are read-only. Caps the tree at 5,000 files.
| `mods/ado-watch` | Azure DevOps pipelines and active PRs in a right-side pane; needs the Azure DevOps `az` extension and login. |
| `mods/servers-code` | **Servers** list under Agents in the left sidebar: every `Host` of `~/.ssh/config` (no wildcards), click = new space running `ssh <host>` on this computer |

In **Create worktree**, optionally choose a checked-out source branch and select staged, unstaged, or untracked states per file. A new branch starts at the selected source branch (otherwise the current `HEAD`); an existing target branch keeps its own starting commit. Changes are copied with their selected index/worktree states when they apply cleanly. For a file with both staged and unstaged edits, selecting its unstaged state also selects staged (the patch depends on it). **Remove selected files from source** is off by default; when enabled, only selected files are removed after successful transfer. Tracked files become staged deletions on the source branch; unrelated files remain untouched. If the destination branch has conflicting content, transfer stops and the source is retained; the newly created worktree remains available for inspection.

Needs: `git`; `az` with the Azure DevOps extension and login; `gh` (authenticated), `nvim`, `code`, `docker` (carbonyl: `fathyb/carbonyl`) for the respective entries.
Panel: click **Explorer**, **git**, **ADO**, or **GitHub** in the tab bar (layout `main-code`, children of `panel-body`; buttons come from `tabs-code`). Explorer is a separate workflow from Changes: it shows Git status beside the file tree, toggles between **All** and **Changed**, and keeps folders containing changed descendants marked. Clicking a changed file opens a side-by-side diff in the main window; stage only the selected hunks. Unchanged files open in the native editor. Git refs are sorted by latest tip commit date; right-click offers checkout/worktree actions, **+** opens the worktree dialog, **Scratch** creates a local scratch branch without committing, and **Clone** follows the `.bare` layout. Remote refs are shown without fetching. The new-menu also offers **Clone repository**. Key for the dialog of gh-watch (add to `~/.config/herdr-app/keys.json` → `global`): `"ctrl-shift-g": "mod.open:gh-watch"`.
Optional example layouts `code`, `pasture` (+ mods `vsc`, `pasture`): github.com/herdrdev/herdr-layout-examples.
If the layout switches back to `main` after a restart: `herdr-app do layout.switch --name main-code`; if the sidebar is hidden: `herdr-app do layout.show --id sidebar`.

## Servers (`servers-code`)

A list of your SSH hosts in the left sidebar, below Spaces and Agents (block `servers` in `layouts/main-code.json`; its height is `weight` 0.4, change it there). Same look as Agents: separator line on top, header with title and **+**.

- **Collapse:** click the title (`▾`/`▸`) → the block shrinks to its header (`layout.resize` to 41 px, state remembered in shared `servers.collapsed`, reapplied at start).
- **+ New connection:** popup with *Address* (`[user@]host[:port]`) and optional *Name* (default: host). **Save & connect** (Enter) appends a `Host <name>` block (`HostName`, `User`, `Port`) to `~/.ssh/config` (creates `~/.ssh` / the file if missing; an existing name is not duplicated), so it stays in the list, then connects with `ssh <name>`. **Connect once** = plain `ssh`, nothing saved. IPv6 addresses and `-i` keys: write the Host block by hand.

- **Right-click a row:** popup *Edit <name>* with Address and Name prefilled. **Save** rewrites that `Host` block in place (HostName / User / Port updated, other directives like `IdentityFile` kept; a shared `Host a b` line is split). **Delete** (asks again: *Really delete?*) removes the block from `~/.ssh/config`. Untested in the real app: only the text rewrite is covered by `test/hosts.test.mjs`.

- **Source:** `~/.ssh/config`, re-read every 30 s. Each `Host` name counts, patterns with `*`, `?` or `!` are skipped. The row shows `User@HostName` from the first matching `HostName` / `User` line. `Include` and `Match` are not followed. Add a server = add a `Host` block, nothing else to maintain:

      Host nas
        HostName 192.168.0.5
        User admin

- **Click:** opens a new space named like the host with `ssh <host>`, on this computer (not on a remote machine of the app). The shell stays open after the connection ends. Keys / ssh-agent are assumed: a password prompt works like in any terminal but is not automated.
- **Not (yet) there:** reachability indicator, groups or labels, opening in a tab of the current space, hosts from `Include`d files. The collapse/popup paths were only checked visually (layout shrinks, popup renders); clicking, saving and connecting were not run. Hosts added as a herdr *Machine* ("Add machine") are a separate feature of the app (remote spaces with `herdr` on the server).
- **Narrow sidebar** (< 160 px): initials only.
- Parser check: `node app/test/hosts.test.mjs`.

## Themes (`themes/`)

`neon-synth` and the `cyber-*` variants (`cyber-magenta-cyan`, `cyber-magenta-yellow`, `cyber-night-city`, `cyber-synth-dusk`, `cyber-neon-noir`, `cyber-magenta-glow` = magenta-cyan with violet-magenta borders and neon-yellow labels, `cyber-noir-frames` = pure black, all frames neon magenta, selected tab neon yellow). `install.sh` copies them to `~/.config/herdr-app/themes/`; pick one in Settings or `herdr-app do app.theme --name <name>`. Colors only, no layout change.

**Tweaking live:** edit `~/.config/herdr-app/themes/<name>.json` and save; the running app repaints within a second or two (edit the file itself, a symlink is not watched). Copy it back when you like it: `cp ~/.config/herdr-app/themes/<name>.json app/themes/`. Copy a file to a new name for a new theme.

`background`, `foreground`, `selection`, `cursor` and the 16 `ansi` colors are the terminal. `colors` overrides the app's own colors; what the main ones do (checked by recoloring each in turn): `chrome` sidebar and bars, `popover` dialogs, `raised` buttons and chips, `selected` the active space/tab, `accent` primary buttons and the focused pane frame, `border` frames and dividers, `dim` small section labels (SPACES, AGENTS, REPOSITORIES), `muted` secondary text and field labels, `working` / `blocked` / `done` / `idle` agent status. Two optional extra keys in `colors`, read by `mods/tabs-code` (other themes are unaffected): `tab_active` (text of the selected tab and panel button) and `tab_active_border` (its outline). There is no glow: themes only set flat colors (a layout can add a `shadow` of `sm`/`md`/`lg`, which stays neutral), so a brighter `border` and `accent` is the closest.

## Screensaver (`screensaver` + `idle/`)

Planet bottom right with dust, ported from the background of comcy.github.io (`site/static/bg.js`). Colors come from the current theme (`background`, `accent`, rim `ansi13`, dust `foreground` plus neon `ansi10`/`ansi11`/`ansi13` sparkles), so `neon-synth` gives purple / pink / lime-yellow. The planet is a PNG made by `mods/screensaver/planet.py` (stdlib only, ~0.5 s, cached in `~/.config/herdr-app/data/screensaver/` per window size and colors); the planet stands still, only the dust drifts through native `loop` animations (about 3 % of one core).

- Try it: `herdr-app do mod.open --name screensaver`; close with any key, click or mouse move, `Esc`, or `herdr-app do screensaver.close`.
- Automatic: `idle/install.sh [SECONDS]` (default 300 on first install) builds `idle/herdr-idle.c` (Wayland `ext-idle-notify-v1`: KDE Plasma 6, GNOME, sway, Hyprland) into `~/.local/bin` and enables the systemd user service `herdr-idle` (entry point `herdr-idle-run`). It runs `mod.open` on idle and `screensaver.close` on the first input anywhere in the session. The same binary also answers `--wait idle SECONDS` / `--wait active` for `time-watch`. Inhibitors (Steam, agents, video) are ignored; add `-i` to the `herdr-idle` call in `idle/herdr-idle-run` (and rerun the installer) to honor them. Needs `gcc`, `wayland-scanner`, `wayland-protocols`, `libwayland`. Remove: `systemctl --user disable --now herdr-idle`.
- Configure in the command palette (action menu):
  - **Screensaver: settings**: On/Off, timeout (± minutes or presets 1 to 60), Show now.
  - **Screensaver: enable / disable**: flips it at once and says so in a notification.
  - **Screensaver: show now**: preview.
  On/Off is the service (`systemctl --user enable|disable --now herdr-idle`, so it also holds across logins); the timeout is the number of seconds in `~/.config/herdr-app/data/screensaver/seconds`, read when the service starts, so changing it restarts the service.
- No layout change: the mod opens as an overlay (`mod.json`: dialog, 100 % x 100 %, no frame).

## Time (`time-watch`)

Timer, stopwatch and time tracking per space and git branch, without touching the layout.

- **Start:** `herdr-app do mod.open --name time-watch` (or the palette entry "Time: timer, stopwatch, tracking"; bind it in `keys.json`, e.g. `"alt-t": "mod.open:time-watch"`). Opening the dashboard also opens the **widget**, a small draggable window (initially bottom center) that is kept across restarts. The widget shows the running timer, the stopwatch, the shown space + branch with today's time, and a dot: green = tracking, yellow = idle, grey = window not in front. Click it for the dashboard.
- **The widget is the engine.** It rings the timer and adds up time once a second. If you close it, tracking and the timer bell stop until you open the dashboard again.
- **Timer:** *Pomodoro* (focus 25, short break 5, long break 15 after 4 focus phases; lengths and "next phase starts by itself / waits for me" are set in the dashboard) or *Countdown* (1 to 600 min). Start / Pause, Reset, Skip. At the end of a phase you get a notification and the "done" sound; the state survives restarts (it is a wall-clock end time).
- **Stopwatch:** Start / Pause / Reset.
- **Tracking:** the time goes to the **git repo** of the focused terminal's folder (one name for all its worktrees, so renamed spaces or a terminal that wandered into another folder do not split it; outside git: the space's name) and, inside it, to the **worktree** (the branch). It counts only while the herdr window is in front, there was keyboard or mouse input within the last N minutes (default 1; "Stops counting after" in the *Tracking* tab) and the screensaver is not showing. After that it stops: the widget dot turns into a pause symbol (two bars; yellow when idle or screensaver, grey when the window is not in front; the tooltip says why) and the time is booked as *idle in front*. The first N minutes of a pause still count.
- **Tracking tab:** chips *Today / 7 days / 30 days / All / By day*, with the date or range and active time, idle in front, a focus ratio `active / (active + idle)` and finished focus phases. Every range shows **repo → worktree**, each in a card. *Today*: repos with their total, worktrees with time and bar. *7 days / 30 days / All*: the repo's **total on top**, under each worktree its time and then **one line per day** (`Today · Sat 2026-12-05`, `Yesterday · Fri 2026-12-04`, …) with a bar and the time. *By day*: one card per day, newest first (today and yesterday always, even if empty), with that day's active/idle time and its repos and worktrees. Entries logged before this scheme keep the space name they had then.
- **Idle detection** uses `herdr-idle --wait idle|active` from `idle/` (Wayland only; build it with `idle/install.sh`). Without it, only "window in front" counts. The screensaver tells `time-watch` it is showing through `shared("screensaver.open")` (a timestamp refreshed every 15 s, 0 on close), so it works whatever the two timeouts are.
- **Data:** `~/.config/herdr-app/data/time-watch/log.json` (per day, space, branch, in seconds, flushed every 20 s) and `shared.json` (timer, stopwatch).
- Tests: `node app/test/time-watch.test.mjs` (timer phases, pause/resume, stopwatch, tracking sums and ranges). The widget, notifications and idle waits need the running app.

## Azure DevOps, Git, Explorer, Dev, Docker, Vault panels

Six more right-panel children next to Files / Changes / GitHub (tab-bar buttons **ADO**, **git**, **Explorer**, **Dev**, **Docker**, **Vault**; all poll only while shown). **ADO** uses `az` with the Azure DevOps extension and an authenticated account; it detects org/project from an Azure DevOps checkout or uses `az devops configure` defaults. It lists pipeline runs and active PRs, shows running jobs/current tasks and PR policy details on hover, and opens the run or PR in the browser on click. The **git** panel lists local and fetched remote refs of the focused pane's repository, sorted newest tip commit first; it never fetches automatically. Left-click checks out or opens an existing worktree; right-click opens **Checkout / open** and **Create worktree** actions. The header **+** opens a dialog for an existing local/remote branch or a new branch from `HEAD`; ordinary repositories use sibling `<repo>.worktrees/<branch-path>` folders, while `.bare` repositories place worktrees under their repo root. Slash-separated branch names become nested folders, e.g. `features/topic` → `features/topic`. **Scratch** switches the current checkout to a unique `scratch/<UTC timestamp>` branch without committing or pushing, preserving staged, unstaged, and untracked changes. **Clone** creates `<name>/.bare` and opens the remote default branch as a worktree; the new-menu has the same clone action. **Dev**, **Docker**, and **Vault** use the focused pane's folder; local spaces only (remote space → message). Linux/macOS use `sh`/`grep`, Windows uses PowerShell (`powershell`; Windows branches **untested**).

**Explorer** lists tracked and unignored repository files (up to 5,000) with Git status; changed directories carry a marker. **Changed** groups staged, unstaged, and untracked files into separate trees and provides a branch-linked commit starter, staged commit action, and Claude Code/Codex CLI message suggestion. Click a file to open the native editor as a main-window tab. Local files are editable and save with **Ctrl+S** or **Save**; a concurrent disk change rejects the save instead of being overwritten. Files in remote spaces open read-only. The panel is separate from Files and Changes, refreshes Git status every 15 seconds while shown, and has a manual refresh button.

| Mod | What |
|-----|------|
| `mods/ado-watch` | Azure CLI pipelines and active PRs (latest six runs and 15 PRs); status, running jobs/current task, PR policies. Refreshes every 15 s while shown. |
| `mods/branches-code` | Local/fetched refs sorted by latest commit date. Right-click for checkout or worktree creation; header **+** opens the worktree dialog. Ordinary repos use sibling `<repo>.worktrees/<branch-path>`; `.bare` layouts use `<repo-root>/<branch-path>`. Branch slashes create nested directories (`features/topic`). **Scratch** switches to a local timestamped branch without committing; **Clone** creates `<name>/.bare`. |
| `mods/git-explorer` | Separate Git-backed file tree with status marks (`M`/`A`/`D`/`U`) and a per-file **Stage** control. In **Changed**, staged, unstaged, and untracked paths are separated; commit uses the message field and can suggest a message with installed Claude Code or Codex CLI. Click opens a native, syntax-aware editor tab; local save uses compare-and-swap, while remote files are read-only. |
| `mods/dev-run` | `package.json` scripts (pm from `packageManager` or lockfile: pnpm/yarn/bun/npm) and `Makefile` targets (`target: ## description`). Click = new tab in that folder running the command; the shell stays open after `[exit N]`. Looks upwards for the nearest folder with a package.json/Makefile; workspace packages (literal folders in `pnpm-workspace.yaml` or `package.json` `workspaces`, no globs) get their own group and run in their folder. **Git hooks:** every hook in the repo's hooks folder (`git rev-parse --git-path hooks`, so `core.hooksPath`, husky and worktrees work; `.sample` files skipped) as its own group; click runs the hook in the repo root (Linux/macOS only, needs `ls`). Shown even without package.json/Makefile. |
| `mods/containers-watch` | `docker` (else `podman`) containers of the folder's compose project (label `com.docker.compose.project.working_dir`); toggle **this project / all containers**. Dot = state, `:port` = published ports, hover = image/status/ports. Click = `logs -f` in a new tab, `■/▶` stop/start, `↗` opens `localhost:<port>`. Refresh 5 s. |
| `mods/vault-watch` | Obsidian vault: **overdue / due today** open tasks (`- [ ] … [due:: YYYY-MM-DD]`, `grep` over `*.md`), **+ Capture**, **+ Todo** (quick todo onto the daily page or another file), **agent runs**. |
| `mods/vault-todo` | Quick todo: one line + Enter appends `- [ ] …` to today's daily page or another vault file. See *Vault config*. |

### Vault config

`~/.config/herdr-app/vault.json` (not part of the repo; template `vault.example.json`):

```json
{ "path": "~/Workspace/my-vault", "captureDir": "Inbox", "attachmentDir": "Attachments",
  "exclude": [".obsidian", ".git", "_kb", "Templates"], "excludeFiles": ["CONTEXT.md"],
  "agents": [ { "name": "Inbox triage", "argv": ["claude", "--model", "sonnet"], "task": "…fixed prompt…" } ] }
```

- Task row: click = open in Obsidian (`obsidian://`), `☐` = check off (`[ ]` → `[x]`, nothing else touched; refuses if the line changed meanwhile).
- **+ Capture** (or key `"ctrl-shift-v": "mod.open:vault"` in `keys.json` → `global`): multi-line note, first line = file name, saved as `<captureDir>/<date> <title>.md` with **Ctrl+S** or *Save* (Enter and Ctrl+Enter are newlines). **Screenshot:** Ctrl+V with an image in the clipboard (or the *📎 Screenshot* button) saves `<attachmentDir>/Pasted image <stamp>.png` (default `Attachments`) and inserts `![[…]]` at the cursor. Needs `wl-clipboard` or `xclip` (Linux), `pngpaste` (macOS), PowerShell (Windows; untested).
- **Quick todo** (palette "Vault: quick todo", the **+ Todo** button, or `"ctrl-shift-t": "mod.open:vault-todo"` in `keys.json` → `global`): one line, **Enter** appends it to the selected target and closes (with a notification), **Ctrl+Enter** appends and stays open for the next, **Tab** (or a click on the chip) switches the target; the last one is remembered. The line is `- [ ] text`; quick syntax in it: `@heute` / `@today`, `@morgen` / `@tomorrow`, `@YYYY-MM-DD` → `[due:: …]`; `!1` `!2` `!3` → `[priority:: n]`. Todos are plain Markdown in the vault, nothing is stored inside herdr. Targets (`vault.json`, default = the first two):

  ```json
  "todo": { "targets": [
    { "type": "daily" },
    { "type": "file", "name": "Inbox", "path": "Inbox/Todos.md" },
    { "type": "file", "name": "Backlog", "path": "Projects/x/Backlog.md", "section": "## Open" }
  ] }
  ```

  - `daily`: today's daily page (local date), at the end of its `## Journal` section, next to existing tasks. Page, folder, date format and template come from Periodic Notes (`.obsidian/plugins/periodic-notes/data.json`) or the core Daily notes setting; override with `"daily": { "folder", "format", "template", "section" }` at the top level of `vault.json` or on the target (date formats: `YYYY YY MM M DD D` and `[text]` only). If the page does not exist yet it is created from the daily template (Templater: `tp.file.title`, `tp.file.creation_date`, `tp.date.now` and a prev/next-link block are filled in; any other Templater code → a bare page with the section instead).
  - `file`: a Markdown file inside the vault (`path` relative, created when missing), todo at its end, or at the end of `section` (heading line; added when missing).
  - Several targets need distinct `name`s (shown on the chips). A write that races with Obsidian/sync is retried and never overwrites a file that changed meanwhile.
- **Agent runs**: each entry becomes a button; it opens a tab in the vault folder with `argv` (agent + model) and `task` as first message.

Tests: `node app/test/branches.test.mjs` (recency order, local/remote checkout, repo-relative and `.bare` worktrees, bare cloning, scratch branch preservation, dirty-tree safety); `node app/test/hosts.test.mjs`; `node app/test/vault-todo.test.mjs` (daily page path/format, targets, quick syntax, placement, template rendering); `node app/test/explorer.test.mjs` (Git tree, statuses, and staging); `node app/test/tools.test.mjs`. Live Azure DevOps, Docker containers, Dev scripts, and vault click paths still need their configured services and data.

