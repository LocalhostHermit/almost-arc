// The URL pill: a static label in the middle of the toolbar showing the current
// URL (domain bright, path dimmed), sized to its text. Clicking it opens Zen's
// floating address bar, or closes it when it's open. Only with
// zen.urlbar.behavior = "float"; style.css hides it otherwise.
//
// Hard constraint: the pill is static. Hovering highlights it; clicking never
// changes, expands or selects its text.

import { waitFor } from "../../core/window.mjs";
import { placeButtons } from "./url-buttons.mjs";

const XHTML = "http://www.w3.org/1999/xhtml";
const SETTLE_MS = 150; // update again after a tab switch, when Zen has caught up
const GAP = 10; // space kept between the pill and the buttons beside it
const MIN_WIDTH = 60;

/** Pages that show the placeholder instead of a URL. */
function isBlank(win, uri) {
  const spec = uri?.spec ?? "";
  return (
    !spec ||
    ["about:blank", "about:newtab", "about:home"].includes(spec) ||
    Boolean(win.isBlankPageURL?.(spec))
  );
}

/** The current URL as Zen would show it (its own trimming, and domain-only if on); "" on blank pages. */
export function displayText(win) {
  const { gBrowser, gURLBar } = win;
  const uri = gBrowser.currentURI;
  if (isBlank(win, uri)) return "";
  const spec = uri.displaySpec || uri.spec;
  try {
    return gURLBar._trimValue?.(spec) ?? spec;
  } catch {
    return spec;
  }
}

/** "github.com/zen-browser" → { host: "github.com", path: "/zen-browser" }. */
export function splitUrl(text) {
  const [, host, path] = text.match(/^([^/?#]*)(.*)$/s);
  return { host, path };
}

/**
 * How wide the pill's group may be. It's centered in the toolbar, so it gets
 * twice the room on its narrower side, between the toolbar's center and the
 * nearest button.
 *
 * @param {{ left: number, right: number }} bar  the toolbar
 * @param {{ left: number, right: number }[]} before  buttons left of the URL bar
 * @param {{ left: number, right: number }[]} after  buttons right of it
 */
export function freeWidth(bar, before, after) {
  const center = (bar.left + bar.right) / 2;
  const left = Math.max(bar.left, ...before.map((r) => r.right));
  const right = Math.min(bar.right, ...after.map((r) => r.left));
  return Math.max(MIN_WIDTH, Math.floor(2 * Math.min(center - left, right - center) - 2 * GAP));
}

export default {
  name: "URL pill",

  async start(win) {
    const { document: doc } = win;
    const container = await waitFor(
      win,
      () => win.gURLBar?.inputField && doc.getElementById("urlbar-container"),
      { what: "the URL bar" },
    );
    const { gBrowser, gURLBar } = win;

    const make = (tag, className) => {
      const el = doc.createElementNS(XHTML, tag);
      if (className) el.className = className;
      return el;
    };
    const host = make("span", "arc-host");
    const path = make("span", "arc-path");
    // one text box, so a long URL gets a single "…" at its end
    const text = make("span", "arc-url-text");
    text.append(host, path);
    const pill = make("div");
    pill.id = "arc-url-pill";
    pill.setAttribute("role", "button");
    pill.setAttribute("tabindex", "-1");
    pill.append(text);
    // [copy][pill], centered in the toolbar by style.css
    const group = make("div");
    group.id = "arc-url-group";
    group.append(pill);
    container.append(group);
    doc.documentElement.setAttribute("arc-url-pill", "true");
    placeButtons(win);

    pill.addEventListener("mousedown", (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      toggleFloating();
    });

    function toggleFloating() {
      if (gURLBar.hasAttribute("zen-floating-urlbar") || gURLBar.hasAttribute("breakout-extend")) {
        gURLBar.handleRevert();
        gURLBar.view.close();
        gBrowser.selectedBrowser.focus();
        return;
      }
      // same as Cmd+L: Zen's floating address bar, URL selected
      doc.getElementById("Browser:OpenLocation").doCommand();
    }

    function update() {
      const shown = displayText(win);
      pill.toggleAttribute("empty", !shown);
      const parts = shown
        ? splitUrl(shown)
        : { host: gURLBar.inputField.placeholder || "Search or enter address", path: "" };
      host.textContent = parts.host;
      path.textContent = parts.path;
      pill.style.font = win.getComputedStyle(gURLBar.inputField).font;
      pill.title = gBrowser.currentURI?.spec ?? "";
    }

    function fit() {
      const navbar = doc.getElementById("nav-bar");
      const bar = navbar.getBoundingClientRect();
      if (!bar.width) return;
      const items = [...navbar.children].flatMap((el) =>
        el.id === "nav-bar-customization-target" ? [...el.children] : [el],
      );
      const at = items.indexOf(container);
      const rects = (els) =>
        els.map((el) => el.getBoundingClientRect()).filter((rect) => rect.width);
      const width = freeWidth(bar, rects(items.slice(0, at)), rects(items.slice(at + 1)));
      group.style.setProperty("--arc-url-avail", `${width}px`);
    }
    let fitFrame = 0;
    const scheduleFit = () => {
      fitFrame ||= win.requestAnimationFrame(() => {
        fitFrame = 0;
        fit();
      });
    };

    const refresh = () => {
      update();
      scheduleFit();
      win.setTimeout(() => {
        update();
        scheduleFit();
      }, SETTLE_MS);
    };

    gBrowser.tabContainer.addEventListener("TabSelect", refresh);
    gBrowser.addTabsProgressListener({
      onLocationChange(browser) {
        if (browser === gBrowser.selectedBrowser) refresh();
      },
    });
    const navbar = doc.getElementById("nav-bar");
    const target = doc.getElementById("nav-bar-customization-target");
    const resized = new win.ResizeObserver(scheduleFit);
    resized.observe(navbar);
    resized.observe(target);
    new win.MutationObserver(scheduleFit).observe(target, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["hidden", "collapsed"],
    });
    win.addEventListener("resize", scheduleFit);
    refresh();
  },
};
