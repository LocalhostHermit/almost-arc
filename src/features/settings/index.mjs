// An "Almost Arc" tab in Zen's settings (about:preferences), with the settings
// listed in preferences.json: the same list Sine shows on the mod's page, read
// from the file itself so there's one copy.
//
// The files are read here, in the browser window: about:preferences may refuse
// to load the mod's files itself (it already refuses its images).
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

/** The App icon tiles' styles. */
export const CSS_URL = new URL("./app-icon.css", import.meta.url);

const isPreferences = (doc) => /^about:(preferences|settings)/.test(String(doc?.documentURI ?? ""));

export default {
  name: "settings",

  /** Resolves once the files are read; rejects (and the feature is logged as failed) if they can't be. */
  async start(win) {
    definePrefs({ [ICON_PREF]: "almost-arc" });

    const read = (url, as) => win.fetch(url).then((response) => response[as]());
    const loading = Promise.all([read(SETTINGS_URL, "json"), read(CSS_URL, "text")]).then(
      ([list, css]) => ({ list, css }),
    );
    let files = null;

    const build = (doc, loaded) => {
      try {
        buildPane(doc, loaded);
      } catch (err) {
        console.error("[Almost Arc] settings tab:", err);
      }
    };
    win.windowRoot.addEventListener(
      "DOMContentLoaded",
      (event) => {
        const doc = event.target;
        if (!isPreferences(doc)) return;
        // Usually the files are read long before anyone opens the settings.
        if (files) build(doc, files);
        else loading.then((loaded) => build(doc, loaded)).catch(() => {});
      },
      true,
    );

    files = await loading;
  },
};
