// Export and import (owner, 2026-11-29: to use saved themes on another
// computer). The file is like the saved one ({ v: 1, themes: [...] }), so a
// profile's own file can be imported too. Importing adds the file's themes after
// yours, skips any that look the same as one you have, and stops at MAX_THEMES.
// The file is someone else's input: size-checked and read through cleanFile.

import { MAX_THEMES, cleanFile, looksSame, newId } from "./themes.mjs";

const MAX_IMPORT_BYTES = 1024 * 1024;
const plural = (n) => `${n} theme${n === 1 ? "" : "s"}`;

/** Firefox's file dialog; the chosen path, or null if cancelled. */
function pickFile(win, save, fileName) {
  return new Promise((resolve) => {
    const modes = Ci.nsIFilePicker;
    const picker = Cc["@mozilla.org/filepicker;1"].createInstance(modes);
    picker.init(
      win.browsingContext,
      save ? "Export saved themes" : "Import themes",
      save ? modes.modeSave : modes.modeOpen,
    );
    picker.appendFilter("Themes", "*.json");
    picker.appendFilters(modes.filterAll);
    if (save) {
      picker.defaultString = fileName;
      picker.defaultExtension = "json";
    }
    picker.open((result) =>
      resolve(result !== modes.returnCancel && picker.file ? picker.file.path : null),
    );
  });
}

/** A file name from a theme's name. */
const fileNameFor = (name) =>
  `${name.replace(/[\\/:*?"<>|]/g, "-").replace(/^\.+/, "") || "Theme"}.json`;

/**
 * Exports one theme, or all of them.
 *
 * @returns {Promise<string | null>} what to tell you, or null if cancelled
 */
export async function exportThemes(win, store, one) {
  await store.load();
  const themes = one ? store.themes.filter((saved) => saved.id === one.id) : store.themes;
  if (!themes.length) return one ? "That theme is gone" : "No saved themes to export";
  const path = await pickFile(win, true, one ? fileNameFor(one.name) : "Almost Arc themes.json");
  if (!path) return null;
  try {
    await IOUtils.writeJSON(path, { v: 1, themes: structuredClone(themes) });
  } catch (err) {
    console.error("[Almost Arc] saved themes: export", err);
    return "Couldn't export";
  }
  return one ? `Exported ${one.name}` : `Exported ${plural(themes.length)}`;
}

/**
 * Imports a file's themes after yours.
 *
 * @returns {Promise<string | null>} what to tell you, or null if cancelled
 */
export async function importThemes(win, store) {
  const path = await pickFile(win, false);
  if (!path) return null;
  let incoming;
  try {
    const { size } = await IOUtils.stat(path);
    if (!(size <= MAX_IMPORT_BYTES)) throw new Error(`too big: ${size}`);
    incoming = cleanFile(await IOUtils.readJSON(path)).themes;
  } catch (err) {
    console.error("[Almost Arc] saved themes: import", err);
    return "Couldn't read that file";
  }
  let added = 0;
  let full = false;
  const written = await store.update((themes) => {
    for (const theme of incoming) {
      if (themes.some((saved) => looksSame(saved.theme, theme.theme))) continue;
      if (themes.length >= MAX_THEMES) {
        full = true;
        break;
      }
      themes.push({ id: newId(), name: theme.name, theme: theme.theme });
      added++;
    }
    return added > 0;
  });
  if (!written) return "Couldn't import";
  if (!incoming.length) return "No themes in that file";
  if (added) return `Imported ${plural(added)}${full ? " (list full)" : ""}`;
  return full ? "The list is full" : "You have these already";
}
