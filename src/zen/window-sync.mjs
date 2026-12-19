// Zen's window sync (zen.window-sync, ZenWindowSync.sys.mjs, Zen 1.24.3b): Zen
// keeps a copy of every tab in each browser window, with the same tab.id, and
// shows a tab's page in the window where you select it by swapping docshells
// between the copies, unless the copy there is marked as already showing it
// (tab._zenContentsVisible).

/** Every open browser window. */
export function browserWindows() {
  const list = [];
  try {
    for (const w of Services.wm.getEnumerator("navigator:browser")) {
      if (!w.closed && w.gBrowser) list.push(w);
    }
  } catch {
    // no window list
  }
  return list;
}

/** Zen's copies of this tab in the other windows. */
export function copiesElsewhere(tab) {
  if (!tab?.id) return [];
  return browserWindows()
    .filter((w) => w !== tab.ownerGlobal)
    .map((w) => w.document.getElementById(tab.id))
    .filter((copy) => copy?.localName === "tab");
}

/** Tells Zen this window's copy already shows its page: Zen won't swap it. */
export const markShowing = (tab) => {
  tab._zenContentsVisible = true;
};

/** Lets Zen swap this tab's page again. */
export const unmarkShowing = (tab) => {
  delete tab._zenContentsVisible;
};
