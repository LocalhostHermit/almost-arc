// Undoing one recorded action.

import { reopenLastClosed } from "../../zen/session.mjs";
import { addToEssentials, isEssential } from "../../zen/tabs.mjs";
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
 * @param {{ reopenOnly?: boolean, log: (message: string) => void }} options
 * @returns {boolean} whether it was undone
 */
export function undoAction(win, action, { reopenOnly = false, log }) {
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
  }
  return false;
}
