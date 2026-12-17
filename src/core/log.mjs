// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { definePrefs, getPref } from "./prefs.mjs";

/**
 * An opt-in debug log: with the pref almost-arc.<name>-debug on, lines go to
 * <profile>/almost-arc-<name>-debug.log as "HH:MM:SS.mmm  message". Off by
 * default; the pref is read once, so turning it on takes a restart. Nothing is
 * ever written outside the profile folder.
 *
 * @param {string} name  e.g. "undo", "pip"
 * @returns {((message: string) => void) & { enabled: boolean }}
 */
export function debugLog(name) {
  const pref = `almost-arc.${name}-debug`;
  definePrefs({ [pref]: false });
  const enabled = getPref(pref, false) === true;
  const path = PathUtils.join(PathUtils.profileDir, `almost-arc-${name}-debug.log`);
  const log = (message) => {
    if (!enabled) return;
    const time = new Date().toISOString().slice(11, 23);
    IOUtils.writeUTF8(path, `${time}  ${message}\n`, { mode: "appendOrCreate" }).catch(() => {});
  };
  log.enabled = enabled;
  return log;
}
