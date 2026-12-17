# Almost Arc rewrite (branch `deslopify`)

The rewrite starts from an empty branch. It keeps every feature of 1.3.6 and gives the
code a structure. Each piece is one CR, reviewed in crdesk. Nothing ships until the
branch matches 1.3.6. Until then, `main` keeps getting fixes.

## Rules

- **Same behavior as 1.3.6.** Features, defaults and wording stay the same. Anything that
  changes on purpose is listed in its CR under **Decision for you**.
- **What users have stays working:**
  - every pref name (`almost-arc.*`) and its default;
  - the profile files: `almost-arc-themes.json`, `almost-arc-easels/`,
    `chrome/almost-arc-install.json`, the debug logs;
  - `theme.json` at the repo root (Sine reads it there);
  - the `almost-arc` command and its flags;
  - the curl URL and the tap formula's interface.

  Upgrading from 1.3.6 must change nothing for the user.
- **The hard constraints in AGENTS.md carry over unchanged:**
  - no LaunchAgent;
  - every tab-undo safeguard;
  - auto-PiP only on a real app or desktop switch;
  - the URL pill stays static;
  - the tint is sampled at load;
  - prefs stay `almost-arc.*`;
  - the scripts stay executable;
  - debug logs stay off by default.
- **Tests come with the code.** Every existing test is ported in the same CR as its
  feature, and every bug fixed along the way gets a test.
- **One idea per CR**, small enough to review in one sitting.

## Structure

There's no build: the files in the repo are the files that ship. The layout follows the
popular mods; see [the research](research.md).

```
theme.json               Sine manifest: the entries below, chrome.css, preferences.json
chrome.css               only @imports, one line per feature
preferences.json         the one list of settings (Sine's panel and our settings tab both read it)
almost-arc.uc.mjs        entry for each browser window: imports the features
pip.uc.mjs               entry for the PiP player window
almost-arc.sys.mjs       once per app: update check, saved-themes store, easel registration
src/
  core/                  prefs, once-per-window + Little Zen guard, wait for Zen,
                         atomic JSON files, opt-in debug log
  zen/                   one small adapter per Zen internal we use (workspaces, theme
                         picker, glance, session store, window sync); when Zen changes,
                         one file changes
  features/<name>/       index.mjs + style.css, more files only where a feature is big
                         (easel/page/, tab-undo/safeguards.mjs)
installer/               install.sh, uninstall.sh, get-zen.sh, app-icon.sh, curl installer
pkg/                     the macOS .pkg
site/                    almostarc.net
tests/                   harness + one test file per feature
docs/                    this plan, the research
```

Features:
- `toolbar`: the URL pill, copy and site buttons, tint, domain-only;
- `sidebar`;
- `tab-undo`;
- `color-wheel`;
- `saved-themes`;
- `space-scroll`;
- `peek`;
- `auto-pip`;
- `pip-player`: the PiP layout and fling;
- `easel`;
- `notices`;
- `settings`.

CI also runs Prettier (formatting) and ESLint, as development tools only. Nothing is
installed for users.

## Order (one CR each, stacked)

1. This plan.
2. Skeleton: the folders, the entries, the test harness, Prettier + ESLint, CI. It loads
   under Sine and install.sh, and does nothing yet.
3. `src/core/`, with tests. The `src/zen/` adapters come with the first feature that needs
   each one, so none is written ahead of its use.
4. Settings (the generated preferences.json and the settings tab) and notices.
5. Toolbar and the base CSS (card top, pill, buttons, tint, domain-only), and the sidebar.
6. Tab undo: safeguards first, all of its tests ported.
7. Spaces: color wheel, saved themes, space scroll.
8. Peek.
9. PiP: auto-PiP, player layout, fling.
10. Easel. The largest, so it may split into two CRs: the script, then the page.
11. Installers, .pkg and CI workflows.
12. Site.
13. README and AGENTS.md rewritten for the new layout.
14. Parity check: a checklist of every 1.3.6 behavior, ticked on your Mac.

## Decisions

Decided 2026-12-16: the recommendations below, as written.

1. **No build step** (changed after the research). ES modules (`.uc.mjs`, `.sys.mjs`) and
   CSS `@import`, which Sine and fx-autoconfig both load, as Second Sidebar, Natsumi and
   Nebula do. The other way is Zia's: many source files concatenated into one script and
   one chrome.css by a small build script.
2. **Only rewrite, no fixes.** The rewrite keeps today's behavior. Known bugs (the Cmd+Z
   that works in only one window) and new ideas (resizable easel text boxes) wait until
   after it, unless you say otherwise.
3. **File names.** The 17 `JS/arc*.uc.js` become the entries above plus `src/`. Sine
   replaces a mod's files on update; install.sh removes the old `arc*.uc.js` from the
   profile.
4. **Testing on your Mac.** You can install the branch from stage 5 on. Until then, only
   tests run. Betas from this branch would be `1.4.0-beta.N`, only once you say so.
5. **History.** When it's done, how the branch replaces `main` (a merge that keeps main's
   history, or replacing it) is decided then.
