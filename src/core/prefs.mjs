// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Prefs. Each feature declares the prefs it owns, with their defaults, through
// definePrefs(); the defaults go on the default branch, so they show in
// about:config for every install method and a user's own value always wins.
// (Defaults never go in user.js: it would reset the user's value every start.)

const setters = {
  boolean: (branch, name, value) => branch.setBoolPref(name, value),
  number: (branch, name, value) => branch.setIntPref(name, value),
  string: (branch, name, value) => branch.setStringPref(name, value),
};

/**
 * Sets default values. Safe to call from every window: same value, same result.
 * A default whose type differs from one already set is skipped (Firefox refuses it).
 *
 * @param {Record<string, boolean | number | string>} defaults  full pref name -> default
 */
export function definePrefs(defaults) {
  const branch = Services.prefs.getDefaultBranch("");
  for (const [name, value] of Object.entries(defaults)) {
    const set = setters[typeof value];
    if (!set) throw new TypeError(`${name}: a default must be a boolean, integer or string`);
    try {
      set(branch, name, value);
    } catch {
      // already set with another type
    }
  }
}

/**
 * Reads a pref by its own type; `fallback` if it isn't set at all.
 *
 * @template T
 * @param {string} name
 * @param {T} fallback
 * @returns {boolean | number | string | T}
 */
export function getPref(name, fallback) {
  const prefs = Services.prefs;
  switch (prefs.getPrefType(name)) {
    case prefs.PREF_BOOL:
      return prefs.getBoolPref(name);
    case prefs.PREF_INT:
      return prefs.getIntPref(name);
    case prefs.PREF_STRING:
      return prefs.getStringPref(name);
    default:
      return fallback;
  }
}

/**
 * Sets a user value, typed by the JS value.
 *
 * @param {string} name
 * @param {boolean | number | string} value
 */
export function setPref(name, value) {
  const set = setters[typeof value];
  if (!set) throw new TypeError(`${name}: a value must be a boolean, integer or string`);
  set(Services.prefs, name, value);
}

/**
 * Calls fn(name) whenever one of the prefs changes, until the window closes.
 *
 * @param {Window} win
 * @param {string[]} names
 * @param {(name: string) => void} fn
 */
export function watchPrefs(win, names, fn) {
  const observer = { observe: (_subject, _topic, name) => fn(name) };
  for (const name of names) Services.prefs.addObserver(name, observer);
  win.addEventListener(
    "unload",
    () => {
      for (const name of names) Services.prefs.removeObserver(name, observer);
    },
    { once: true },
  );
}
