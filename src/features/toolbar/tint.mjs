// Colors the top toolbar to match the top edge of the current page, like Arc.
// Transparent pages (the new tab) let the space gradient show through.
//
// Hard constraint: the color is sampled when a page loads (a few times while it
// settles), then kept. Nothing re-samples while you browse; tab switches reuse
// the stored color.

import { barStyle } from "./color.mjs";
import { pageColor } from "./page-color.mjs";

// Samples every 500 ms from 150 ms while a page settles; each one shows, the last one stays.
const SETTLE_MS = [150, 650, 1150, 1650, 2150, 2650];
const RESTORED_TAB_MS = 60; // a tab selected before it was ever sampled
const STARTUP_MS = 500;

export default {
  name: "toolbar tint",

  start(win) {
    const { gBrowser } = win;
    const { nsIWebProgressListener } = Ci;
    const wrapper = () => win.document.getElementById("zen-appcontent-navbar-wrapper");
    const colors = new WeakMap(); // browser -> its page's color, so switching doesn't flicker
    const loading = new WeakSet(); // browsers whose new page isn't sampled yet
    const selected = (browser) => browser === gBrowser.selectedBrowser;

    /** Sets the toolbar's --arc-bar-bg and [arc-tone]; null clears both (the CSS default). */
    function paintToolbar(color) {
      const bar = wrapper();
      if (!bar) return;
      const style = barStyle(color);
      if (!style) {
        bar.style.removeProperty("--arc-bar-bg");
        bar.removeAttribute("arc-tone");
        return;
      }
      bar.style.setProperty("--arc-bar-bg", style.background);
      bar.setAttribute("arc-tone", style.tone);
    }

    /** background: keep going even if the tab isn't selected (to have its color ready). */
    async function updateTabColor(browser, { background = false } = {}) {
      try {
        const windowGlobal = browser?.browsingContext?.currentWindowGlobal;
        if (!windowGlobal) {
          if (selected(browser)) paintToolbar(colors.get(browser) ?? null);
          return;
        }
        const color = await pageColor(
          win,
          browser,
          windowGlobal,
          () => background || selected(browser),
        );
        if (!color) return;
        colors.set(browser, color);
        if (selected(browser)) paintToolbar(color);
      } catch {
        // privileged or unloaded pages can refuse snapshots: keep the last known color
        if (selected(browser)) paintToolbar(colors.get(browser) ?? null);
      }
    }

    gBrowser.tabContainer.addEventListener("TabSelect", () => {
      const browser = gBrowser.selectedBrowser;
      if (colors.has(browser)) paintToolbar(colors.get(browser));
      else win.setTimeout(() => updateTabColor(browser), RESTORED_TAB_MS);
    });

    gBrowser.addTabsProgressListener({
      onLocationChange(browser, webProgress, _request, _location, flags) {
        if (!webProgress?.isTopLevel) return;
        // same document: a single-page app's route or a #hash, not a new page
        if (flags & nsIWebProgressListener.LOCATION_CHANGE_SAME_DOCUMENT) return;
        loading.add(browser);
      },
      onStateChange(browser, webProgress, _request, flags) {
        if (!webProgress?.isTopLevel || !loading.has(browser)) return;
        const done = nsIWebProgressListener.STATE_STOP | nsIWebProgressListener.STATE_IS_WINDOW;
        if ((flags & done) !== done) return;
        loading.delete(browser);
        // A few samples while the page settles (apps like Gmail show a loading
        // screen first); each one shows, the last stays for this page.
        for (const ms of SETTLE_MS) {
          win.setTimeout(() => updateTabColor(browser, { background: !selected(browser) }), ms);
        }
      },
    });

    win.setTimeout(() => updateTabColor(gBrowser.selectedBrowser), STARTUP_MS);
  },
};
