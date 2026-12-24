// Easels, like Arc's: a tab you draw in. "New Easel" (Zen's + button at the
// bottom of the sidebar, the File menu, the tab context menu) opens one. It
// saves as you draw and comes back with the tab: pin it, put it in a folder,
// restart Zen, and the drawing is still there. Zen's top toolbar hides while an
// easel tab is selected (style.css).
//
// The page itself is page/, served as chrome://almostarc-easel/content/
// (register.mjs); this is the window's side of it.

import { definePrefs, getPref } from "../../core/prefs.mjs";
import { PREFIX, setUpPage } from "./register.mjs";
import { isEasel, syncWindows } from "./windows.mjs";

const PREF = "almost-arc.easel";
const PLUS_POPUP = "zenCreateNewPopup";

export default {
  name: "easel",

  start(win) {
    definePrefs({ [PREF]: true });
    if (!getPref(PREF, true)) return;
    const { document: doc, gBrowser } = win;
    const warn = (err) => console.warn("[Almost Arc] easel:", err);

    const ready = setUpPage();
    ready.catch(warn);

    async function openEasel() {
      try {
        await ready;
      } catch {
        return; // already warned
      }
      const bytes = win.crypto.getRandomValues(new Uint8Array(8));
      const id = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
      gBrowser.selectedTab = gBrowser.addTab(`${PREFIX}easel.html#${id}`, {
        triggeringPrincipal: Services.scriptSecurityManager.getSystemPrincipal(),
      });
    }

    // ---- New Easel in the menus ----
    /** After `ref` (before, with before: true); without it, at the top. */
    function menuItem(id, popup, ref, { before = false, image = null } = {}) {
      if (!popup || doc.getElementById(id)) return;
      const item = doc.createXULElement("menuitem");
      item.id = id;
      item.setAttribute("label", "New Easel");
      if (image) item.setAttribute("image", image);
      item.addEventListener("command", openEasel);
      const at = ref && popup.querySelector(ref);
      if (!at) popup.prepend(item);
      else if (before) at.before(item);
      else at.after(item);
    }
    // Zen's + button at the bottom of the sidebar: just above its New Tab
    const addToPlus = () =>
      menuItem(
        "almost-arc-new-easel-plus",
        doc.getElementById(PLUS_POPUP),
        'menuitem[command="cmd_newNavigatorTab"]',
        {
          before: true,
          image: `${PREFIX}menu-icon.svg`,
        },
      );
    menuItem("almost-arc-new-easel", doc.getElementById("menu_FilePopup"), "#menu_newNavigatorTab");
    menuItem(
      "almost-arc-new-easel-tab",
      doc.getElementById("tabContextMenu"),
      "#context_openANewTab",
    );
    addToPlus();
    // in case Zen builds the + menu later
    win.addEventListener(
      "popupshowing",
      (event) => event.target?.id === PLUS_POPUP && addToPlus(),
      true,
    );

    // ---- whose keys ----
    // After a click in the easel, its own (Cmd+Z undoes the drawing); after a click
    // anywhere else in Zen (the sidebar ...), Zen's (Cmd+Z undoes tab changes), even
    // though the page keeps the keyboard focus (owner, 2026-11-19). The page reads
    // <html data-keys="easel|browser">; switching to an easel tab starts as Zen's.
    const easelDocOf = (target) => {
      const d = target?.ownerDocument ?? target;
      return isEasel(d?.documentURI) ? d : null;
    };
    const keysTo = (d, who) => {
      if (d?.documentElement) d.documentElement.dataset.keys = who;
    };
    const selectedEaselDoc = () => {
      try {
        const d = gBrowser.selectedBrowser?.contentDocument;
        return isEasel(d?.documentURI) ? d : null;
      } catch {
        return null; // a remote page
      }
    };
    // windowRoot sees events in Zen's window and in easel pages (same process)
    const root = win.windowRoot;
    root.addEventListener(
      "pointerdown",
      (event) => {
        const d = easelDocOf(event.target);
        if (d) keysTo(d, "easel");
        else keysTo(selectedEaselDoc(), "browser");
      },
      true,
    );
    root.addEventListener(
      "DOMContentLoaded",
      (event) => {
        const d = easelDocOf(event.target);
        if (d && d === selectedEaselDoc()) keysTo(d, "browser");
      },
      true,
    );
    gBrowser.tabContainer.addEventListener("TabSelect", () =>
      keysTo(selectedEaselDoc(), "browser"),
    );

    // ---- several windows, and Zen's toolbar ----
    const windows = syncWindows(win);
    const syncToolbar = () =>
      doc.documentElement.toggleAttribute("almost-arc-easel", windows.easelSelected());
    gBrowser.tabContainer.addEventListener("TabSelect", windows.onSelect);
    gBrowser.tabContainer.addEventListener("TabSelect", syncToolbar);
    gBrowser.tabContainer.addEventListener("TabSelect", windows.markIdle);
    gBrowser.addTabsProgressListener({
      onLocationChange(browser) {
        if (browser === gBrowser.selectedBrowser) syncToolbar();
      },
    });
    // Zen moving a page in from another window: only window progress listeners hear it
    gBrowser.addProgressListener?.({
      onLocationChange() {
        syncToolbar();
        keysTo(selectedEaselDoc(), "browser");
      },
    });
    win.addEventListener("activate", windows.showSelected, true);
    win.addEventListener("activate", windows.markIdle, true);
    root.addEventListener(
      "DOMContentLoaded",
      (event) => isEasel(easelDocOf(event.target)?.documentURI) && windows.markIdle(),
      true,
    );
    win.addEventListener("DOMWindowClose", windows.closing, true);
    win.addEventListener("close", windows.closing, true);
    syncToolbar();
    win.setTimeout(windows.showSelected, 0);

    // An easel tab that loaded before the page was there shows an error page: load it again
    ready.then(() => {
      for (const tab of gBrowser.tabs) {
        const browser = tab.linkedBrowser;
        if (!browser || tab.hasAttribute("pending") || !isEasel(browser.currentURI?.spec)) continue;
        const shown = browser.documentURI?.spec;
        if (shown && !isEasel(shown)) browser.reload();
      }
    }, warn);
  },
};
