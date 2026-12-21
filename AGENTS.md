# Almost Arc: agent instructions

Almost Arc makes Zen Browser look and behave like Arc. It ships as a Sine mod
(`theme.json`) and can also be installed without Sine with `./install.sh`, or with
Homebrew (`brew install localhosthermit/tap/almost-arc`, formula in the
`localhosthermit/homebrew-tap` repo; it wraps `install.sh` / `uninstall.sh` as
`almost-arc install|update|uninstall`, `--beta` for the newest tag).
License: MPL-2.0. Author: localhosthermit. Target: Zen 1.24.x (Firefox 159) on
macOS (Apple Silicon); Linux is best-effort, Windows is unsupported.

**2.0.0 is a rewrite** of 1.3.6 (`docs/PLAN.md`); 1.x's code is in the tags up to
`v1.3.6`. Every change goes through crdesk review, one CR per piece.

## Layout

| Path                          | What it is                                                                                                                                                                                                                                                                                                                                                                                                      |
| ----------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `theme.json`                  | Sine manifest: the two entries, `chrome.css`, `preferences.json`                                                                                                                                                                                                                                                                                                                                                |
| `almost-arc.uc.mjs`           | Entry for each browser window; starts `windowFeatures`                                                                                                                                                                                                                                                                                                                                                          |
| `pip.uc.mjs`                  | Entry for each Picture-in-Picture window; starts `pipFeatures`                                                                                                                                                                                                                                                                                                                                                  |
| `chrome.css`                  | Only `@import`s, one per feature (`src/features/<name>/style.css`)                                                                                                                                                                                                                                                                                                                                              |
| `preferences.json`            | The one list of settings: Sine's page, the settings tab and install.sh's `user.js` block read it                                                                                                                                                                                                                                                                                                                |
| `src/core/`                   | Shared helpers: `window.mjs` (`startWindow`: `[almost-arc-js]`, the Little Zen guard; `waitFor`), `features.mjs` (starts each feature on its own), `prefs.mjs` (`definePrefs`, `getPref`, `setPref`, `watchPrefs`), `files.mjs` (`jsonFile`: atomic writes, unreadable files moved aside), `log.mjs` (`debugLog`: opt-in `almost-arc-<name>-debug.log`)                                                         |
| `src/zen/`                    | One small adapter per Zen internal, added with the first feature that needs it; features don't touch Zen objects directly (below)                                                                                                                                                                                                                                                                               |
| `src/features/<name>/`        | `index.mjs` (default export `{ name, start(win) }`), `style.css` if it styles the browser window, and its own helper modules; listed in `src/features/index.mjs` (below)                                                                                                                                                                                                                                        |
| `install.sh` / `uninstall.sh` | What Homebrew, curl, git and the Update button run, so they stay at the root. install.sh puts the mod in `<profile>/chrome/JS/almost-arc/`, writes two loaders in `chrome/JS/` (fx-autoconfig only runs scripts there), imports `JS/almost-arc/chrome.css` from `userChrome.css`, removes 1.3.6's `arc*.uc.js` and `almost-arc.css`, and writes the `user.js` block, `almost-arc-install.json` and the app icon |
| `get-zen.sh`, `app-icon.sh`   | The official Zen if it's missing, and the Zen app icon (macOS)                                                                                                                                                                                                                                                                                                                                                  |
| `pkg/`                        | The macOS .pkg: `build.sh`, pre/postinstall, its pages (Prettier skips them: `textutil` converts them to RTF)                                                                                                                                                                                                                                                                                                   |
| `site/`                       | almostarc.net (deployed from `main` by `pages.yml`), with `site/install.sh`, the curl installer                                                                                                                                                                                                                                                                                                                 |
| `vendor/fx-autoconfig/`       | The script loader, unchanged from upstream (ESLint and Prettier skip it)                                                                                                                                                                                                                                                                                                                                        |
| `tests/`                      | `node --test`, one file per feature or core module; `tests/fakes/firefox.mjs` fakes `Services.prefs`, `IOUtils`, `PathUtils` and a window, `tests/fakes/dom.mjs` a small document, `tests/fakes/macos.mjs` the macOS lookups; `installer.test.mjs` runs install.sh on a fake profile                                                                                                                            |
| `docs/`                       | The plan and the research behind it                                                                                                                                                                                                                                                                                                                                                                             |

### Zen adapters (`src/zen/`)

| File                | Zen internal                                    |
| ------------------- | ----------------------------------------------- |
| `urlbar.mjs`        | URL trimming                                    |
| `vertical-tabs.mjs` | The sidebar's layout passes and window buttons  |
| `session.mjs`       | The session store and session file backups      |
| `tabs.mjs`          | Essentials, folder restore, preview tabs        |
| `spaces.mjs`        | Space themes, the color picker, space switching |
| `library.mjs`       | Zen's Library                                   |
| `glance.mjs`        | Peeks (Glance)                                  |
| `window-sync.mjs`   | Zen's copies of each tab in every window        |
| `pip.mjs`           | Picture-in-Picture players                      |

### Features (`src/features/`)

| Folder          | What it is                                                                                                                                                                                                       |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `settings/`     | The Almost Arc tab in about:preferences, built from `preferences.json`; the App icon tiles (macOS)                                                                                                               |
| `notices/`      | The new-release notice with its Update button, and the "scripts aren't running" CSS notice                                                                                                                       |
| `toolbar/`      | The card top, the tint (`tint.mjs`, sampled at load), the static URL pill (`url-pill.mjs`), the copy and site buttons beside it (`url-buttons.mjs`) and domain-only (`domain-only.mjs`), each started on its own |
| `sidebar/`      | The compact-mode pop-out sidebar with the window buttons in it, and the Essentials tiles                                                                                                                         |
| `tab-undo/`     | Cmd+Z for tab and space theme changes; its safeguards in `safeguards.mjs`                                                                                                                                        |
| `color-wheel/`  | Arc's color map in Zen's theme picker, and white text on lighter theme colors                                                                                                                                    |
| `saved-themes/` | The Saved themes row in the theme picker (`row.mjs`), its file (`store.mjs`), drag to reorder, export and import                                                                                                 |
| `space-scroll/` | Mouse-wheel space switching that stops at the ends and opens Zen's Library                                                                                                                                       |
| `peek/`         | The toolbar fades behind a peek; the peek card gets its own toolbar (`bar.mjs`)                                                                                                                                  |
| `auto-pip/`     | Auto PiP on a real app or desktop switch (macOS lookups in `macos.mjs`, the `almost-arc.pip-debug` timeline in `timeline.mjs`)                                                                                   |
| `pip-player/`   | Arc's controls in the PiP player (`layout.mjs`) and flinging it to a corner (`fling.mjs`)                                                                                                                        |
| `easel/`        | Easel tabs: the page is `page/` (`easel.html`, `easel.css`, its icons, `easel.mjs` and its modules), served from there as chrome://almostarc-easel/ by `register.mjs`; several windows in `windows.mjs`          |

## Little Zen (Zen 1.25+)

Zen's small window (`:root[zen-little-window]`). Pref `almost-arc.little-zen` (default off):
off, `startWindow` sets `[almost-arc-js]` and `[almost-arc-off]` and starts no feature, and
the styles carry `:not([almost-arc-off])`. On, the URL pill takes at most half the window's
width, leaving bar to drag the window by. Read when the window opens.

## Install / test loop

- Zen must be **closed** before `./install.sh`. On macOS with a terminal it asks to quit
  Zen (AppleScript, never force) and opens it again afterwards; without one it refuses.
  `ALMOST_ARC_FROM_ZEN=1` (the Update button) skips the check. Restart Zen to pick up changes.
- A Zen update can remove the loader's `config.js` from the app folder; rerunning
  `./install.sh` restores it.
- install.sh writes the recommended **Zen/Firefox** prefs between `// >>> almost-arc` and
  `// <<< almost-arc` in `user.js`. Never put `almost-arc.*` prefs there (user.js resets them
  every startup): each feature declares its own defaults with `definePrefs`.
- Debug logs are off by default and go to the profile: `almost-arc.pip-debug` →
  `almost-arc-pip-debug.log` (with the auto-PiP timeline), `almost-arc.undo-debug` →
  `almost-arc-undo-debug.log`.
- The tests check decisions against a faked Zen and macOS: still verify in a running Zen.
  Add a test for every new case or bug.

## Checks

`npm ci` once, then `npx eslint .`, `npx prettier --check .` and `npm test`. CI
(`.github/workflows/checks.yml`) runs the same. ESLint and Prettier are development tools
only; nothing from `node_modules` ships. `pkg.yml` checks the installers on macOS.

## Conventions

- No license header in files; `LICENSE` (MPL-2.0) at the root covers the repo.
- ES modules with explicit relative `.mjs` imports; no build step. The files in the repo are
  the files that ship (Sine downloads the whole repo; install.sh copies it).
- A feature gets the window it runs in as `start(win)` and uses it, not globals, so tests can
  hand it a fake window. It degrades silently when a Zen internal is missing.
- Prefs are namespaced `almost-arc.*`; names and defaults stay as in 1.3.6. Each feature declares
  its own with `definePrefs` when it starts.
- Moved Zen buttons get `skipintoolbarset` + `arc-moved`.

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

## Releasing

Every version is a tag. Small fixes are published as GitHub **pre-releases**
(betas); a full **Release** happens only when the owner explicitly asks for one.

Beta names (owner, 2026-11-28): a beta is named after the _next_ Release, as
`X.Y.Z-beta.N`: after Release 1.2.9 come 1.2.10-beta.1, 1.2.10-beta.2, …, then
Release 1.2.10. Only when several features are in progress without a Release may
the number itself go up (e.g. 1.2.11-beta.1), and ask the owner first. (1.2.10-beta.1
to .3 were tagged 1.2.10 / 1.2.11 / 1.2.12 at first and renamed.) Linux builds are
`X.Y.Z-linux.N` on branch `linux` and never reach the beta channel.

|                                                            | Pre-release | Release |
| ---------------------------------------------------------- | ----------- | ------- |
| Sine, `git pull` users                                     | get it      | get it  |
| `almost-arc install --beta` / `update --beta` (newest tag) | get it      | get it  |
| Homebrew, curl (`almost-arc update`)                       | no          | get it  |

Pre-release (the default):

1. Set `version` in `theme.json` to `X.Y.Z-beta.N`.
2. Update `README.md` (features, settings, limitations) if behavior changed.
3. Commit, push to `main`, then `git tag vX.Y.Z-beta.N && git push origin vX.Y.Z-beta.N`.
4. `gh release create vX.Y.Z-beta.N --verify-tag --prerelease --latest=false --title "Almost Arc X.Y.Z-beta.N"`,
   notes starting "Beta. Install it with `almost-arc update --beta`."

Full Release, only when asked:

- New version: steps 1-3 with `version` `X.Y.Z` and tag `vX.Y.Z`, then `gh release create vX.Y.Z --verify-tag`. The notes
  cover everything since the last full Release, including the betas in between.
- Either way, add the Release to the site's **What's new** (`site/index.html`,
  `#whats-new`): a short entry in plain words, and move the Latest badge to it.
- A beta isn't promoted in place (its version string says `-beta.N`): the Release is
  a new commit with `version` `X.Y.Z`, tagged `vX.Y.Z`, as above.

`.github/workflows/pkg.yml` attaches `Almost-Arc-for-Zen-X.Y.Z.pkg` to every Release
and pre-release.

`.github/workflows/share-release.yml` waits for a full Release's own workflows to
succeed (never pre-releases), then starts localhosthermit.dev's sharing, which posts
the Release on Bluesky and X if its notes end with a share block (`<!-- share`, then
`bluesky: …` and `x: …` lines, then `-->`; format in localhosthermit.dev's
`docs/sharing.md`). Publishing the Release publishes those posts, with no other review,
so only add a share block with the exact text the owner gave or approved. Without one,
nothing is shared.

`.github/workflows/update-homebrew.yml` attaches `almost-arc-X.Y.Z.tar.gz` (a
`git archive` of the tag) to every Release and pre-release. Homebrew, the curl
installer and `--beta` download that file, so GitHub counts downloads (it doesn't
count its automatic "Source code" archives). The count is an internal tracker, not
shown in the README:
`gh api repos/localhosthermit/Almost-Arc/releases -q '.[]|"\(.tag_name) \([.assets[].download_count]|add // 0)"'`
When only the formula's wrapper changes (e.g. its `--beta`), add or bump `revision N` in the formula, or `brew upgrade` keeps the old wrapper (2026-11-28: the owner's `--beta` still picked plain vX.Y.Z tags and installed 1.2.9); the workflow drops the revision when it moves to a new release. For full Releases only (event `released`), it then points `Formula/almost-arc.rb` in
`localhosthermit/homebrew-tap` at that file. It needs the
`HOMEBREW_TAP_TOKEN` secret (fine-grained token, Contents read/write on the tap
only). Check the Actions tab; rerun it manually with the tag if it failed.
