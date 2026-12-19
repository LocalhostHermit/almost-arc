// Saved space themes: a "Saved themes" row in Zen's space theme picker (row.mjs),
// kept in <profile>/almost-arc-themes.json for every window and space.

import { definePrefs, getPref } from "../../core/prefs.mjs";
import { THEME_PANEL } from "../../zen/spaces.mjs";
import { themeStore } from "./store.mjs";
import { buildRow } from "./row.mjs";

const PREF = "almost-arc.saved-themes";
const REDRAW_MS = 250;

export default {
  name: "saved themes",

  start(win) {
    definePrefs({ [PREF]: true });
    if (!getPref(PREF, true)) return; // read when the window opens (the setting says restart Zen)
    const store = themeStore();
    let row = null;
    const isPanel = (event) => event.target?.id === THEME_PANEL;

    win.addEventListener(
      "popupshowing",
      (event) => {
        if (!isPanel(event)) return;
        row ??= buildRow(win, event.target, store);
        if (!row) return; // Zen changed its picker: leave it alone
        row.render(); // what this window knows, then the file's
        store.load().then(row.render, (err) => console.error("[Almost Arc] saved themes:", err));
      },
      true,
    );
    win.addEventListener("popuphidden", (event) => isPanel(event) && row?.endRename(), true);
    // Zen redraws the picker on every change to the space: keep the selected swatch right
    win.addEventListener(
      "mouseup",
      (event) => {
        if (row && event.target?.closest?.(`#${THEME_PANEL}`))
          win.setTimeout(row.render, REDRAW_MS);
      },
      true,
    );
  },
};
