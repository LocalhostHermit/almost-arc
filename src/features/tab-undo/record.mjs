// What gets recorded: tabs you close, move, pin or unpin, and changes you make
// to a space's theme in Zen's color picker.

import { tabUrl } from "../../zen/session.mjs";
import { isEssential, isZenPreview, spaceOf } from "../../zen/tabs.mjs";
import { THEME_PANEL, editedSpace } from "../../zen/spaces.mjs";

const THEME_SETTLE_MS = 150;

export const copy = (value) => (value === undefined ? undefined : structuredClone(value));
const sameTheme = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

/**
 * Listens for changes and records the ones `canRecord()` allows.
 *
 * @param {Window} win
 * @param {{ record: (action: object) => void, canRecord: () => boolean, log: (message: string) => void }} to
 * @returns {{ themeUndone: (uuid: string, theme: object) => void }} for the undo to keep the picker's state in step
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

  // Space themes. Zen updates the theme on every mouse move while you drag a
  // dot, so a step is recorded when a change ends: shortly after you let go,
  // click or change a control in the picker, and when the picker closes. Each
  // step keeps the theme from before it.
  let seen = null; // { uuid, theme } as of the last recorded change
  let timer = 0;
  const themeChanged = () => {
    win.clearTimeout(timer);
    const space = editedSpace(win);
    if (!space || !seen || space.uuid !== seen.uuid || sameTheme(space.theme, seen.theme)) return;
    if (canRecord()) {
      record({ type: "theme", uuid: space.uuid, before: seen.theme });
      log(`theme change recorded for space ${space.uuid}`);
    } else {
      log("theme change not recorded");
    }
    seen = { uuid: space.uuid, theme: copy(space.theme) };
  };
  const isPanel = (event) => event.target?.id === THEME_PANEL;
  win.addEventListener(
    "popupshowing",
    (event) => {
      if (!isPanel(event)) return;
      const space = editedSpace(win);
      seen = space ? { uuid: space.uuid, theme: copy(space.theme) } : null;
    },
    true,
  );
  win.addEventListener("popuphiding", (event) => isPanel(event) && themeChanged(), true);
  for (const type of ["mouseup", "click", "change", "keyup"]) {
    win.addEventListener(
      type,
      (event) => {
        if (!event.isTrusted || !event.target?.closest?.(`#${THEME_PANEL}`)) return;
        win.clearTimeout(timer);
        timer = win.setTimeout(themeChanged, THEME_SETTLE_MS);
      },
      true,
    );
  }

  return {
    themeUndone(uuid, theme) {
      if (seen?.uuid === uuid) seen.theme = copy(theme);
    },
  };
}
