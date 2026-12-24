// Firefox's session store (window.SessionStore) and Zen's session file: the real
// URL of a tab, the recently closed tabs, and backups of zen-sessions.jsonlz4.

const SESSION_FILE = "zen-sessions.jsonlz4";
const BACKUP_DIR = "zen-sessions-undo-backups";
const BACKUP_PREFIX = "zen-sessions-before-undo-";

/** Resolves once Zen has restored every window of the last session. */
export const sessionRestored = (win) => win.SessionStore.promiseAllWindowsRestored;

/** The URL a tab's session state is at. */
function stateUrl(state) {
  const entries = state?.entries ?? [];
  const index = Math.max(0, (state?.index || entries.length) - 1);
  return entries[index]?.url ?? null;
}

/**
 * A tab's real URL. Unloaded tabs (Zen keeps pinned tabs unloaded until you open
 * them) report about:blank; their session state has the real one.
 */
export function tabUrl(win, tab) {
  try {
    const url = stateUrl(JSON.parse(win.SessionStore.getTabState(tab)));
    if (url) return url;
  } catch {
    // not in the session store yet: fall back to what the browser shows
  }
  return tab?.linkedBrowser?.currentURI?.spec ?? "";
}

/** The URL of the window's most recently closed tab, or null. */
export function lastClosedUrl(win) {
  return stateUrl(win.SessionStore.getClosedTabDataForWindow(win)?.[0]?.state);
}

/** Reopens the window's most recently closed tab; returns it, or null. */
export const reopenLastClosed = (win) => win.SessionStore.undoCloseTab(win, 0, win) ?? null;

/**
 * Copies zen-sessions.jsonlz4 to <profile>/zen-sessions-undo-backups/, keeping
 * the newest `keep` copies.
 */
export async function backUpSessionFile(keep) {
  const dir = PathUtils.join(PathUtils.profileDir, BACKUP_DIR);
  await IOUtils.makeDirectory(dir, { ignoreExisting: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  await IOUtils.copy(
    PathUtils.join(PathUtils.profileDir, SESSION_FILE),
    PathUtils.join(dir, `${BACKUP_PREFIX}${stamp}.jsonlz4`),
  );
  const backups = (await IOUtils.getChildren(dir)).filter((f) => f.includes(BACKUP_PREFIX)).sort();
  for (const old of backups.slice(0, Math.max(0, backups.length - keep))) await IOUtils.remove(old);
}
