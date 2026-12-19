// Zen's Glance (a peek: a link opened in a card over the page). From
// ZenGlanceManager.mjs, Zen 1.24.3b: the peek is its own tab ([zen-glance-tab]),
// selected while open. Its .browserSidebarContainer gets .zen-glance-overlay, and
// the card is that container's .browserContainer. The page behind gets
// .zen-glance-background (Zen fades it to 30 %).

/** Events on the tab container when a peek opens or closes. */
export const GLANCE_EVENTS = ["GlanceOpen", "GlanceClose"];

/** Whether an element is inside a card that is (still) shown as a peek. */
export const inPeekCard = (el) =>
  Boolean(el.closest(".browserSidebarContainer")?.classList.contains("zen-glance-overlay"));

/** The peek a tab shows, once Zen shows it as one: { tab, browser, card, stack }, or null. */
export function peekOf(tab) {
  if (!tab?.hasAttribute?.("zen-glance-tab")) return null;
  const browser = tab.linkedBrowser;
  if (!browser || !inPeekCard(browser)) return null;
  const card = browser.closest(".browserContainer");
  const stack = browser.closest(".browserStack");
  return card && stack ? { tab, browser, card, stack } : null;
}
