// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { startFeatures } from "./features.mjs";
import { definePrefs, getPref } from "./prefs.mjs";

const LITTLE_ZEN = "almost-arc.little-zen";

/**
 * Starts Almost Arc in a window:
 * - [almost-arc-js] on the root says the scripts run (chrome.css shows a notice
 *   when they don't);
 * - in a Little Zen window (Zen 1.25+) with almost-arc.little-zen off, nothing
 *   starts and [almost-arc-off] turns the styles off: Zen's own look there.
 *   Read when the window opens.
 *
 * @param {Window} win
 * @param {import("./features.mjs").Feature[]} features
 */
export function startWindow(win, features) {
  const root = win.document.documentElement;
  root.setAttribute("almost-arc-js", "true");
  definePrefs({ [LITTLE_ZEN]: false });
  if (root.hasAttribute("zen-little-window") && !getPref(LITTLE_ZEN, false)) {
    root.setAttribute("almost-arc-off", "true");
    return Promise.resolve([]);
  }
  return startFeatures(win, features);
}

/**
 * Waits for something Zen sets up after our scripts run (gZenWorkspaces, a
 * toolbar button ...): checks now and then every `every` ms.
 *
 * @template T
 * @param {Window} win
 * @param {() => T} check  returns the thing once it's there
 * @param {{ every?: number, timeout?: number, what?: string }} [options]
 * @returns {Promise<T>} rejects after `timeout` ms, or when the window closes
 */
export function waitFor(win, check, { every = 250, timeout = 15000, what = "it" } = {}) {
  return new Promise((resolve, reject) => {
    const tryNow = () => {
      try {
        return check();
      } catch {
        return undefined;
      }
    };
    const found = tryNow();
    if (found) return resolve(found);
    const stop = (fn, value) => {
      win.clearInterval(poll);
      win.clearTimeout(limit);
      win.removeEventListener("unload", closed);
      fn(value);
    };
    const poll = win.setInterval(() => {
      const value = tryNow();
      if (value) stop(resolve, value);
    }, every);
    const limit = win.setTimeout(
      () => stop(reject, new Error(`waited ${timeout} ms for ${what}`)),
      timeout,
    );
    const closed = () => stop(reject, new Error(`window closed while waiting for ${what}`));
    win.addEventListener("unload", closed);
  });
}
