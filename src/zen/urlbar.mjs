// Zen's URL bar trimming (gURLBar._zenTrimURL): how Zen shortens the URL it
// shows. Zen applies it only in Single Toolbar mode on its own.

import { waitFor } from "../core/window.mjs";

/**
 * Replaces Zen's trimming with `trim(url, zenTrim)` and redraws the URL bar.
 * `zenTrim` is Zen's own, for the URLs `trim` leaves alone.
 *
 * @param {Window} win
 * @param {(url: string, zenTrim: (url: string) => string) => string} trim
 */
export async function wrapUrlTrimming(win, trim) {
  const urlbar = await waitFor(win, () => win.gURLBar?._zenTrimURL && win.gURLBar, {
    what: "Zen's URL trimming",
  });
  const zenTrim = urlbar._zenTrimURL.bind(urlbar);
  urlbar._zenTrimURL = (url) => trim(url, zenTrim);
  urlbar.setURI();
}
