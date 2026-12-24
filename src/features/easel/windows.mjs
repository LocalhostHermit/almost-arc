// An easel in several windows. Zen's window sync shows a tab's page in the
// window where you select it by moving it there. That doesn't work for an easel
// (a page in Zen's own process): 1.2.8 showed a blank page in the other
// windows, and 1.2.9, which let Zen move it, left a window broken until Zen
// restarted (owner, 2026-11-20). So Zen never moves an easel: each window shows
// its own copy of the page (the same drawing file; a copy on screen picks up
// what another saved), and Zen is told this window's copy is already showing.
// With the same easel on screen in two windows, the one you're not using is
// grayed out (owner, 2026-11-20).

import { PREFIX } from "./register.mjs";
import {
  browserWindows,
  copiesElsewhere,
  markShowing,
  unmarkShowing,
} from "../../zen/window-sync.mjs";

const EASEL_URL = /^chrome:\/\/almostarc-easel\/content\/easel\.html#[a-z0-9]{8,32}$/;
const LOAD_GUARD_MS = 2000; // until a load we started shows in currentURI

export const isEasel = (uri) => String(uri ?? "").startsWith(PREFIX);

/** The easel this tab itself shows, or will show when it restores. */
function ownEasel(win, tab) {
  const spec = tab?.linkedPanel && tab.linkedBrowser?.currentURI?.spec;
  if (EASEL_URL.test(spec ?? "")) return spec;
  if (tab?.hasAttribute?.("pending")) {
    try {
      const state = JSON.parse(win.SessionStore.getTabState(tab));
      const url = state.entries?.[(state.index || state.entries.length) - 1]?.url;
      if (EASEL_URL.test(url ?? "")) return url;
    } catch {
      // no saved state
    }
  }
  return null;
}

/** The easel a tab is: itself, or Zen's copy of one in another window. */
export function easelOf(win, tab) {
  if (!tab) return null;
  const own = ownEasel(win, tab);
  if (own) return own;
  for (const copy of copiesElsewhere(tab)) {
    const url = ownEasel(copy.ownerGlobal ?? win, copy);
    if (url) return url;
  }
  return null;
}

export function syncWindows(win) {
  const { gBrowser } = win;
  const loading = new WeakSet();

  /** A selected easel tab here shows its own page, and Zen leaves it alone. */
  function showHere(tab) {
    const url = easelOf(win, tab);
    if (!url) return;
    markShowing(tab);
    if (ownEasel(win, tab)) return;
    // Zen's blank copy: load the easel in it, after Zen's own handling of this switch
    win.setTimeout(() => {
      const browser = tab.linkedBrowser;
      if (!tab.selected || tab.closing || tab.hasAttribute("pending") || !browser) return;
      if (ownEasel(win, tab) || loading.has(tab)) return;
      loading.add(tab);
      win.setTimeout(() => loading.delete(tab), LOAD_GUARD_MS);
      browser.loadURI(Services.io.newURI(url), {
        triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
        loadFlags: Ci.nsIWebNavigation?.LOAD_FLAGS_REPLACE_HISTORY ?? 0,
      });
    }, 0);
  }

  return {
    /**
     * TabSelect. Zen swaps after it (in a promise callback, so after this), and
     * only tabs marked showing: switching away from an easel unmarks it, so Zen
     * doesn't move it into another window that has the same easel selected.
     */
    onSelect(event) {
      const previous = event?.detail?.previousTab;
      if (previous && easelOf(win, previous)) unmarkShowing(previous);
      showHere(gBrowser.selectedTab);
    },
    showSelected: () => showHere(gBrowser.selectedTab),

    /** Grays out a copy on screen in a window you're not using. Zen in the background changes nothing. */
    markIdle() {
      const active = Services.focus.activeWindow;
      if (!active?.gBrowser) return;
      const inUse = easelOf(active, active.gBrowser.selectedTab);
      for (const w of browserWindows()) {
        const doc = w.gBrowser.selectedBrowser?.contentDocument;
        if (!doc?.documentElement || !isEasel(doc.documentURI)) continue;
        const idle = w !== active && Boolean(inUse) && easelOf(w, w.gBrowser.selectedTab) === inUse;
        if (idle) doc.documentElement.dataset.idle = "";
        else delete doc.documentElement.dataset.idle;
      }
    },

    /** Closing a window, Zen moves the tabs it shows into another window: not easels. */
    closing() {
      for (const tab of gBrowser.tabs) if (easelOf(win, tab)) unmarkShowing(tab);
    },

    easelSelected: () =>
      isEasel(gBrowser.selectedBrowser?.currentURI?.spec) ||
      Boolean(easelOf(win, gBrowser.selectedTab)),
  };
}
