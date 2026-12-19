// Firefox's Picture-in-Picture, as Zen ships it: the player windows, asking a
// tab for its auto-PiP, and closing a player the way Firefox does.

export const PIP_URL = "chrome://global/content/pictureinpicture/player.xhtml";

// Newer Firefox has it under moz-src://, older under resource://
const MODULE_URLS = [
  "moz-src:///toolkit/components/pictureinpicture/PictureInPicture.sys.mjs",
  "resource://gre/modules/PictureInPicture.sys.mjs",
];

/** PictureInPicture.sys.mjs (Firefox loads it once), or null if it isn't there. */
export function pipModule() {
  for (const url of MODULE_URLS) {
    try {
      return ChromeUtils.importESModule(url);
    } catch {
      // try the next
    }
  }
  return null;
}

/** Every open PiP player window. */
export function pipWindows() {
  const list = [];
  for (const w of Services.wm.getEnumerator(null)) {
    if (w.document?.documentURI === PIP_URL) list.push(w);
  }
  return list;
}

export const isPipWindow = (w) => w?.document?.documentURI === PIP_URL;

/** Whether Firefox already auto-PiP'd this browser's video. */
export const autoPipped = (browser) =>
  Boolean(pipModule()?.PictureInPicture?.weakAutoPipBrowserToParent?.has(browser));

/** The tab whose video a player shows, if Firefox says. */
export const ownerOf = (pipWindow) =>
  pipModule()?.PictureInPicture?.weakWinToBrowser?.get(pipWindow);

/** Asks the page's video to go into PiP, as Firefox's own auto-PiP does. */
export function requestAutoPip(browser) {
  browser.browsingContext.currentWindowGlobal
    .getActor("PictureInPictureLauncher")
    .sendAsyncMessage("PictureInPicture:AutoToggle");
}

/**
 * Closes a player the way Firefox closes its own auto-PiP (player.js
 * closeFromForeground, reason "Foregrounded"). A bare close() skips Firefox's
 * bookkeeping: the tab stays marked as in PiP, and switching tabs stops
 * auto-PiPing it.
 */
export function closePip(pipWindow) {
  if (typeof pipWindow.closeFromForeground === "function") pipWindow.closeFromForeground();
  else pipWindow.close();
}
