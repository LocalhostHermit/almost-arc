# How popular browser mods are organized (December 2026)

I looked at the most-starred Zen and Firefox chrome mods on GitHub, and read Sine's and
fx-autoconfig's source to see what they can load.

| Mod | Stars | What it is | How the code is organized |
| --- | --- | --- | --- |
| [firefox-gnome-theme](https://github.com/rafaelmardojai/firefox-gnome-theme) | 3.9k | CSS theme | `theme/parts/*.css`, `theme/pages/`, `theme/colors/`, joined with `@import`. No build |
| [Sine](https://github.com/CosmoCreeper/Sine) | 1.7k | the mod manager | ES modules in `core/`, `services/`, `utils/`; oxlint + formatter, tests, CI |
| [Zen Nebula](https://github.com/JustAdumbPrsn/Zen-Nebula) | 1.4k | Zen theme (Sine) | `nebula/chrome.css` only `@import`s 14 `modules/<feature>.css`; one small script; Prettier, stylelint |
| [Natsumi](https://github.com/greeeen-dev/natsumi-browser) | 0.9k | Zen/Floorp theme + scripts | about 40 `scripts/<feature>.uc.mjs`, shared `*.sys.mjs` (files, notifications, version), window actors, `modules/<feature>.css` |
| [Second Sidebar](https://github.com/aminought/firefox-second-sidebar) | 0.65k | one big uc.js feature | one `.uc.mjs` entry, about 90 small modules: `controllers/`, `wrappers/` (one per Firefox global), `patchers/`, `settings/`, `utils/`, `css/`. No build; ESLint + Prettier in CI; AGENTS.md with a code map |
| [Zia](https://github.com/z1n-k/zia) | 0.28k | Zen like Dia, the closest to us (Sine, page card, site-colored toolbar) | `src/js/NN-feature.js` and `src/css/NN-feature.css`, joined by a 20-line `build.sh` into one `zia.uc.js` and `chrome.css` (both committed; CI fails if they're stale). Shared helpers in `00-core.js`, all in one closure |
| [zen-custom-js](https://github.com/BibekBhusal0/zen-custom-js) | 83 | several Sine mods | a folder per mod with `utils/`; Bun bundles each into one `.uc.js` in `dist/`; ESLint, Prettier |

## What they have in common

1. **One file per feature**, for CSS and JS alike, named after the feature. Nobody keeps
   a 700-line `chrome.css` or 1,000-line scripts. The largest bundle (Zia) is still split
   into 60 sources.
2. **Shared code in one place:**
   - prefs, files and logging helpers (Zia's `00-core`, Natsumi's `files.sys.mjs`,
     Second Sidebar's `utils/`);
   - access to the browser's internals behind small adapters (Second Sidebar's
     `wrappers/`, one per Firefox global).

   When Zen renames something, one file changes.
3. **The bigger JS mods use ES modules with no build step.** Second Sidebar and Natsumi
   ship `.uc.mjs` entries that `import` their other files.
4. **CSS is joined with `@import`** (Nebula, GNOME theme, Natsumi) or concatenated (Zia).
5. **A formatter and a linter in CI** (Sine, Nebula, Second Sidebar, zen-custom-js), and an
   AGENTS.md code map (Second Sidebar, zen-custom-js).

## What our loaders allow (checked in their source)

- **Sine** downloads the mod's whole repo, not only the files `theme.json` names
  (`manager.sys.mjs`: `codeload.github.com/.../zip`). So an entry can import any other
  file in the repo, and `chrome.css` can `@import` any other CSS file.
- **Scripts in `theme.json`:**
  - `.uc.js`: classic, as today;
  - `.uc.mjs`: an ES module, imported into each matching window (`module_loader.mjs`);
  - `.sys.mjs`: a background module, loaded once for the whole app.
- **fx-autoconfig** (our install.sh, vendored): the same three kinds (`boot.sys.mjs`:
  `isESM`, `inbackground`).

## What this means for the plan

- **No build step needed.** That changes my earlier recommendation in decision 1. Modules
  and `@import` work under Sine and install.sh alike, so the files you edit are the
  files that ship.
- **Things that exist once per app become `.sys.mjs` modules**, as in Natsumi, so windows
  stop coordinating through the file system and polling:
  - the update check;
  - the saved-themes store;
  - the easel page registration and its files.
- **A settings tab that reads `preferences.json` itself** (via `import.meta.url`) would
  remove the second copy of the settings list. Not verified yet: whether about:preferences
  can read that file under both loaders.
