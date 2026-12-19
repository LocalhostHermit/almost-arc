// Zen's tab extras: Essentials, folders restoring at startup, and its preview tabs.

/** Zen is putting folders back from the last session (its moves aren't yours). */
export const restoringFolders = (win) => Boolean(win.gZenFolders?._sessionRestoring);

export const isEssential = (tab) => tab.hasAttribute("zen-essential");

/** Makes a tab an Essential; false if Zen can't. */
export function addToEssentials(win, tab) {
  if (!win.gZenPinnedTabManager?.addToEssentials) return false;
  win.gZenPinnedTabManager.addToEssentials(tab);
  return true;
}

/** Zen's own tabs that Firefox doesn't keep in "recently closed": a peek, the empty new tab. */
export const isZenPreview = (tab) =>
  tab.hasAttribute("zen-glance-tab") || tab.hasAttribute("zen-empty-tab");

/** The space (workspace) a tab is in. */
export const spaceOf = (tab) => tab.getAttribute("zen-workspace-id");
