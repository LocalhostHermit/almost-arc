# Almost Arc: agent instructions (rewrite branch `deslopify`)

This branch rewrites Almost Arc from scratch; see `docs/PLAN.md` for the rules, the
structure and the order of work. Until the rewrite reaches parity, `main` holds the
shipping version, and its AGENTS.md describes every feature in detail. When porting a
feature, read its section there and the old code (`git show main:<path>`).

## Layout

| Path                   | What it is                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| ---------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `theme.json`           | Sine manifest: entries, `chrome.css`, `preferences.json`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `almost-arc.uc.mjs`    | Entry for each browser window; starts `windowFeatures`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `pip.uc.mjs`           | Entry for each Picture-in-Picture window; starts `pipFeatures`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| `chrome.css`           | Only `@import`s, one per feature (`src/features/<name>/style.css`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| `preferences.json`     | The one list of settings                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| `src/core/`            | Shared helpers: `window.mjs` (`startWindow`: `[almost-arc-js]`, the Little Zen guard; `waitFor`), `features.mjs` (starts each feature on its own), `prefs.mjs` (`definePrefs`, `getPref`, `setPref`, `watchPrefs`), `files.mjs` (`jsonFile`: atomic writes, unreadable files moved aside), `log.mjs` (`debugLog`: opt-in `almost-arc-<name>-debug.log`)                                                                                                                                                                                                                                                                                   |
| `src/zen/`             | One small adapter per Zen internal, added with the first feature that needs it; features don't touch Zen objects directly. `urlbar.mjs`: Zen's URL trimming; `vertical-tabs.mjs`: Zen's sidebar layout passes and window buttons                                                                                                                                                                                                                                                                                                                                                                                                          |
| `src/features/<name>/` | `index.mjs` (default export `{ name, start(win) }`), `style.css` if it styles the browser window, and its own helper modules; listed in `src/features/index.mjs`. `settings/`: the Almost Arc tab in about:preferences, built from `preferences.json`; `notices/`: the new-release notice and the "scripts aren't running" CSS notice; `toolbar/`: the card top, the tint (`tint.mjs`), the static URL pill (`url-pill.mjs`) the copy and site buttons beside it (`url-buttons.mjs`) and domain-only (`domain-only.mjs`), each started on its own; `sidebar/`: the hidden sidebar with the window buttons in it, and the Essentials tiles |
| `tests/`               | `node --test`, one file per feature or core module; `tests/fakes/firefox.mjs` fakes `Services.prefs`, `IOUtils`, `PathUtils` and a window; `tests/fakes/dom.mjs` a small document                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `docs/`                | The plan and the research behind it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |

## Checks

`npm ci` once, then `npx eslint .`, `npx prettier --check .` and `npm test`. CI
(`.github/workflows/checks.yml`) runs the same. ESLint and Prettier are development tools
only; nothing from `node_modules` ships.

## Conventions

- No license header in files; `LICENSE` (MPL-2.0) at the root covers the repo.
- ES modules with explicit relative `.mjs` imports; no build step. The files in the repo are
  the files that ship (Sine downloads the whole repo; install.sh copies it).
- A feature gets the window it runs in as `start(win)` and uses it, not globals, so tests can
  hand it a fake window.
- Prefs are namespaced `almost-arc.*`; names and defaults stay as in 1.3.6. Each feature declares
  its own with `definePrefs` when it starts.
- Every change goes through crdesk review, one CR per piece, in the order of `docs/PLAN.md`.

## Hard constraints — do not violate

1. **No LaunchAgent / auto-reinstall** of the loader after Zen updates. The user explicitly rejected this.
2. **Tab undo keeps every safeguard**: arm only after `SessionStore.promiseAllWindowsRestored` + 1.5 s; record only changes within 1.5 s of real user input; ignore Zen's startup-restore moves; refuse (and clear history) if an undo would move, pin or unpin >5 tabs (a step of closes only may reopen more through `SessionStore.undoCloseTab`, owner's decision 2026-11-12, but above 5 it only reopens: no pinning or folder moves); back up `zen-sessions.jsonlz4` to `<profile>/zen-sessions-undo-backups/` (keep 10) before each undo; only undo a close if the closed-tab URL matches; skip Cmd+Z when typing (`windowUtils.IMEStatus`, focused input/textarea). An earlier version without these wiped the user's pinned tabs and folders.
3. **Auto-PiP must not fire** on Control Center, Notification Center, Spotlight, screenshots, Dock, or other system UI — only on a real switch to a `Foreground` app or another desktop. Don't go back to focus/occlusion-based triggers (too sensitive / don't fire on Space switches).
4. **The URL pill is static**: hover highlight is fine, but clicking must not change, expand, or select its text — it only toggles the floating urlbar.
5. **Toolbar tint is sampled at load**, not continuously.
6. All prefs are namespaced `almost-arc.*`. Never reintroduce `arc-toolbar`.
7. `install.sh` and `uninstall.sh` must stay executable (`chmod +x` after rewriting).
8. Debug logging stays off by default and never writes outside the profile dir.

## Zen / Firefox gotchas

- Layout assumed: "Sidebar and Top Toolbar" (`zen.view.use-single-toolbar=false`), `zen.urlbar.behavior="float"`.
- `.urlbar-background` is a **class**, not an id.
- Zen sets `container: urlbar-container / inline-size` on `#urlbar-container`; override with `container-type: normal` or it collapses to 0 width.
- `browser.urlbar.trimHttps` only works with `trimURLs=true`.
- Zen folders are tab groups (`addTabs`); essentials use `gZenPinnedTabManager.addToEssentials`.
- Unloaded tabs report `about:blank` — use `SessionStore.getTabState` for the real URL.
- Zen sessions are `zen-sessions.jsonlz4` (mozlz4); backups in `zen-sessions-backup/`.
