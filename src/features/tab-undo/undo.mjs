// Undoing one recorded action.

import { reopenLastClosed } from "../../zen/session.mjs";
import { addToEssentials, isEssential } from "../../zen/tabs.mjs";
import { setSpaceTheme } from "../../zen/spaces.mjs";
import { copy } from "./record.mjs";
import { isSameClosedTab } from "./safeguards.mjs";

const alive = (tab) => tab && tab.isConnected && !tab.closing;

/** Puts a reopened tab back where it was: Essentials, pinned, its folder, its place in it. */
function restorePlace(win, tab, action) {
  const { gBrowser } = win;
  if (action.essential && !isEssential(tab) && addToEssentials(win, tab)) return;
  if (action.pinned && !tab.pinned) gBrowser.pinTab(tab);
  if (action.groupId) {
    const group = gBrowser.getTabGroupById?.(action.groupId);
    if (group && tab.group !== group) group.addTabs([tab]);
  }
  const sameGroup = (other) => alive(other) && (other.group?.id ?? null) === action.groupId;
  if (sameGroup(action.nextTab)) gBrowser.moveTabBefore(tab, action.nextTab);
  else if (sameGroup(action.prevTab)) gBrowser.moveTabAfter(tab, action.prevTab);
}

/**
 * @param {Window} win
 * @param {object} action  as recorded by record.mjs
 * @param {{ reopenOnly?: boolean, log: (message: string) => void, themeUndone: (uuid: string, theme: object) => void }} options
 * @returns {boolean} whether it was undone
 */
export function undoAction(win, action, { reopenOnly = false, log, themeUndone }) {
  const { gBrowser } = win;
  switch (action.type) {
    case "close": {
      if (!isSameClosedTab(win, action)) {
        log(`reopen refused: the last closed tab isn't ${action.url}`);
        return false;
      }
      const tab = reopenLastClosed(win);
      if (!tab) return false;
      if (!reopenOnly) {
        try {
          restorePlace(win, tab, action);
        } catch (err) {
          log(`putting ${action.url} back in place failed: ${err}`);
        }
      }
      log(`reopened ${action.url}`);
      return true;
    }
    case "move": {
      if (!alive(action.tab)) return false;
      const { tabGroupId, tabIndex } = action.prev;
      if (tabGroupId && action.tab.group?.id !== tabGroupId) {
        gBrowser.getTabGroupById?.(tabGroupId)?.addTabs([action.tab]);
      }
      gBrowser.moveTabTo(action.tab, { tabIndex, forceUngrouped: !tabGroupId });
      return true;
    }
    case "pin":
      if (!alive(action.tab) || !action.tab.pinned) return false;
      gBrowser.unpinTab(action.tab);
      return true;
    case "unpin":
      if (!alive(action.tab) || action.tab.pinned) return false;
      gBrowser.pinTab(action.tab);
      return true;
    case "theme":
      if (!setSpaceTheme(win, action.uuid, copy(action.before))) {
        log(`theme undo: space ${action.uuid} is gone`);
        return false;
      }
      themeUndone(action.uuid, action.before);
      return true;
  }
  return false;
}
