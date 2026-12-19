// Zen's sidebar manager (gZenVerticalTabsManager): it lays out the sidebar and
// the window buttons whenever compact mode, the toolbar layout or the sidebar's
// side changes.

import { waitFor } from "../core/window.mjs";

/**
 * Calls fn() after each of Zen's layout passes, and once now. An error in fn is
 * logged and never reaches Zen's own code.
 *
 * @param {Window} win
 * @param {() => void} fn
 */
export async function afterSidebarLayout(win, fn) {
  const manager = await waitFor(
    win,
    () => win.gZenVerticalTabsManager?._updateEvent && win.gZenVerticalTabsManager,
    { what: "Zen's sidebar manager" },
  );
  const safely = () => {
    try {
      fn();
    } catch (err) {
      console.error("[Almost Arc] sidebar layout:", err);
    }
  };
  const zenUpdate = manager._updateEvent.bind(manager);
  manager._updateEvent = (...args) => {
    const result = zenUpdate(...args);
    safely();
    return result;
  };
  win.addEventListener("ZenCompactMode:LayoutUpdate", () => win.setTimeout(safely, 0));
  safely();
}

/** The window buttons (close, minimize, zoom), and whether they're Windows-style. */
export function windowButtons(win) {
  const manager = win.gZenVerticalTabsManager;
  return {
    buttons: manager?.actualWindowButtons ?? null,
    windowsStyle: Boolean(manager?.isWindowsStyledButtons),
  };
}
