// The saved themes file, <profile>/almost-arc-themes.json, shared by every
// window and space. Each change reads the file first, so one window never
// writes over what another saved.

import { jsonFile } from "../../core/files.mjs";
import { cleanFile } from "./themes.mjs";

export const FILE = "almost-arc-themes.json";

export function themeStore() {
  const file = jsonFile(FILE);
  let themes = [];
  const store = {
    get themes() {
      return themes;
    },
    /** Reads the file (an unreadable one is moved aside by jsonFile). */
    async load() {
      themes = cleanFile(await file.read()).themes;
    },
    /**
     * Reads the file, lets `change` edit the list, and writes it if `change`
     * returns true.
     *
     * @returns {Promise<boolean>} false if the file couldn't be written
     */
    async update(change) {
      await store.load();
      if (!change(themes)) return true;
      return file.write({ v: 1, themes: structuredClone(themes) });
    },
  };
  return store;
}
