// An "Almost Arc" tab in Zen's settings (about:preferences), with the settings
// listed in preferences.json: the same list Sine shows on the mod's page, read
// from the file itself so there's one copy.
//
// about:preferences runs in Zen's own process, so its load events reach this
// window's windowRoot. The listener captures them before preferences.js's own
// DOMContentLoaded handler runs, so the pane is registered in time for
// about:preferences#almostArc to open on it.

import { definePrefs } from "../../core/prefs.mjs";
import { ICON_PREF } from "./app-icon.mjs";
import { buildPane } from "./pane.mjs";

/** preferences.json, next to theme.json at the mod's root. */
export const SETTINGS_URL = new URL("../../../preferences.json", import.meta.url);

const isPreferences = (doc) => /^about:(preferences|settings)/.test(String(doc?.documentURI ?? ""));

export default {
  name: "settings",

  /** Resolves once the list is read; rejects (and the feature is logged as failed) if it can't be. */
  async start(win) {
    definePrefs({ [ICON_PREF]: "almost-arc" });

    const list = win.fetch(SETTINGS_URL).then((response) => response.json());
    let settings = null;

    const build = (doc, items) => {
      try {
        buildPane(doc, items);
      } catch (err) {
        console.error("[Almost Arc] settings tab:", err);
      }
    };
    win.windowRoot.addEventListener(
      "DOMContentLoaded",
      (event) => {
        const doc = event.target;
        if (!isPreferences(doc)) return;
        // Usually the list is read long before anyone opens the settings.
        if (settings) build(doc, settings);
        else list.then((items) => build(doc, items)).catch(() => {});
      },
      true,
    );

    settings = await list;
  },
};
