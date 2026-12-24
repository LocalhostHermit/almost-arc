// Peeks like Arc's. While a peek (Zen's Glance) is open, Zen fades the page
// behind it, but the toolbar stayed bright. Here the toolbar fades with the rest
// of the background ([arc-glance] on the root, style.css), and the peek card gets
// its own toolbar (bar.mjs).

import { waitFor } from "../../core/window.mjs";
import { definePrefs, getPref, watchPrefs } from "../../core/prefs.mjs";
import { GLANCE_EVENTS, inPeekCard, peekOf } from "../../zen/glance.mjs";
import { BAR, buildBar, updateBar } from "./bar.mjs";

const PREF = "almost-arc.glance-bar";
const ROOT = "arc-glance";
// Zen marks the peek after selecting its tab, and finishes opening it later
const AGAIN_MS = [60, 450];

export default {
  name: "peek",

  async start(win) {
    definePrefs({ [PREF]: true });
    const doc = win.document;
    const gBrowser = await waitFor(win, () => win.gBrowser?.tabContainer && win.gBrowser, {
      every: 500,
      timeout: 10000,
      what: "the tab strip",
    });
    let current = null;

    function sync() {
      const on = getPref(PREF, true);
      // bars left in a card that's no longer a peek (expanded, closed), or all of them when off
      for (const bar of doc.querySelectorAll(`.${BAR}`)) {
        if (!on || !inPeekCard(bar)) bar.remove();
      }
      const peek = on ? peekOf(gBrowser.selectedTab) : null;
      doc.documentElement.toggleAttribute(ROOT, Boolean(peek));
      current = peek;
      if (peek) updateBar(win, peek, buildBar(win, peek));
    }
    const soon = () => {
      sync();
      for (const ms of AGAIN_MS) win.setTimeout(sync, ms);
    };

    for (const type of ["TabSelect", ...GLANCE_EVENTS]) {
      gBrowser.tabContainer.addEventListener(type, soon);
    }
    gBrowser.addTabsProgressListener({
      onLocationChange(browser) {
        if (browser === current?.browser) soon();
      },
      onStateChange(browser) {
        if (browser === current?.browser) sync();
      },
    });
    // the toolbar's color changes once the peek's page is sampled
    const toolbar = doc.getElementById("zen-appcontent-navbar-wrapper");
    if (toolbar) {
      new win.MutationObserver(() => current && sync()).observe(toolbar, {
        attributes: true,
        attributeFilter: ["style", "arc-tone"],
      });
    }
    watchPrefs(win, [PREF], sync);
    sync();
  },
};
