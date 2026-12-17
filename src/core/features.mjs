// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

/**
 * A feature, the default export of src/features/<name>/index.mjs.
 *
 * @typedef {object} Feature
 * @property {string} name  folder name, used in error messages
 * @property {(win: Window) => void | Promise<void>} start  sets the feature up in one window
 */

/**
 * Starts each feature in a window. A feature that throws, or whose start()
 * rejects, is logged and skipped; the others still start. Async starts run side
 * by side, so a feature waiting for Zen doesn't hold up the rest.
 *
 * @param {Window} win
 * @param {Feature[]} features
 * @param {{ error: (...args: unknown[]) => void }} [log]
 * @returns {Promise<string[]>} the names of the features that started
 */
export async function startFeatures(win, features, log = console) {
  const fail = (name, err) => log.error(`[Almost Arc] ${name} didn't start:`, err);
  const runs = features.map(async (feature) => {
    try {
      await feature.start(win);
      return feature.name;
    } catch (err) {
      fail(feature.name, err);
      return null;
    }
  });
  return (await Promise.all(runs)).filter((name) => name !== null);
}
