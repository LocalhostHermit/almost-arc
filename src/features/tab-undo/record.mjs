// What gets recorded: tabs you close, move, pin or unpin.

import { tabUrl } from "../../zen/session.mjs";
import { isEssential, isZenPreview, spaceOf } from "../../zen/tabs.mjs";

/**
 * Listens for changes and records the ones `canRecord()` allows.
 *
 * @param {Window} win
 * @param {{ record: (action: object) => void, canRecord: () => boolean, log: (message: string) => void }} to
 */
export function startRecording(win, { record, canRecord, log }) {
  const tabs = win.gBrowser.tabContainer;

  tabs.addEventListener("TabClose", (event) => {
    const tab = event.target;
    const url = tabUrl(win, tab);
    if (!canRecord()) return log(`close not recorded ${url}`);
    // Firefox doesn't keep these in "recently closed", so they can't come back
    if (isZenPreview(tab) || !url || url === "about:blank" || win.isBlankPageURL?.(url)) {
      return log(`close skipped (blank or preview) ${url}`);
    }
    const siblings = tab.group?.tabs ?? null;
    const at = siblings ? siblings.indexOf(tab) : -1;
    log(`close recorded ${url} pinned=${tab.pinned} folder=${tab.group?.id ?? "-"}`);
    record({
      type: "close",
      url,
      pinned: tab.pinned,
      essential: isEssential(tab),
      groupId: tab.group?.id ?? null,
      prevTab: at > 0 ? siblings[at - 1] : null,
      nextTab: siblings && at >= 0 && at < siblings.length - 1 ? siblings[at + 1] : null,
    });
  });

  tabs.addEventListener("TabMove", (event) => {
    const prev = event.detail?.previousTabState;
    if (!prev || !canRecord()) return;
    // moves between spaces aren't undone (too risky)
    if (prev.workspaceId && prev.workspaceId !== spaceOf(event.target)) return;
    record({ type: "move", tab: event.target, prev });
  });
  tabs.addEventListener("TabPinned", (event) => {
    if (canRecord()) record({ type: "pin", tab: event.target });
  });
  tabs.addEventListener("TabUnpinned", (event) => {
    if (canRecord()) record({ type: "unpin", tab: event.target });
  });
}
