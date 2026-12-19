// Easel tabs, the window's side: registering the page, New Easel,
// whose keys, Zen's toolbar, several windows. Ported from part 1 of 1.3.6's
// tests/easel.test.mjs: same cases, same expectations.

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { install } from "./fakes/firefox.mjs";
import easel from "../src/features/easel/index.mjs";

const settle = () => new Promise((r) => setImmediate(r));
const PAGE_DIR = "/prof/chrome/almost-arc-easel";
const PREFIX = "chrome://almostarc-easel/content/";
const PAGE = new URL("../src/features/easel/page/", import.meta.url);
const MANIFEST = `content almostarc-easel ${PAGE.href}\n`;
// a page file, with runs of whitespace as one space (Prettier formats them)
const pageFile = (name) => fs.readFileSync(new URL(name, PAGE), "utf8").replace(/\s+/g, " ");

function startZen(opts = {}) {
  const o = { prefs: {}, files: new Map(), tabs: [], ...opts };
  const fakes = install();
  for (const [k, v] of Object.entries(o.prefs)) fakes.Services.prefs.setBoolPref(k, v);
  const writes = [];
  const reg = o.reg || { registered: false, autoRegistered: [] };
  Object.assign(fakes.Services, {
    io: { newURI: (spec) => ({ spec }) },
    scriptSecurityManager: { getSystemPrincipal: () => "SYSTEM" },
    wm: { getEnumerator: () => (o.wm ? o.wm.windows : []) },
    focus: {
      get activeWindow() {
        return o.wm?.active ?? null;
      },
    },
  });
  globalThis.Cc = {
    "@mozilla.org/chrome/chrome-registry;1": {
      getService: () => ({
        convertChromeURL(uri) {
          if (!reg.registered || !uri.spec.startsWith(PREFIX)) throw new Error("not registered");
          return { spec: "file://" + PAGE_DIR + "/" + uri.spec.slice(PREFIX.length) };
        },
      }),
    },
    "@mozilla.org/file/local;1": {
      createInstance: () => ({
        initWithPath(p) {
          this.path = p;
        },
        exists() {
          return o.files.has(this.path);
        },
      }),
    },
  };
  globalThis.Ci = {
    nsIChromeRegistry: {},
    nsIFile: {},
    nsIComponentRegistrar: {},
    nsIWebNavigation: { LOAD_FLAGS_REPLACE_HISTORY: 64 },
  };
  globalThis.Components = {
    manager: {
      QueryInterface: () => ({
        autoRegister(f) {
          reg.autoRegistered.push(f.path);
          reg.registered = true;
        },
      }),
    },
  };
  globalThis.IOUtils = {
    async makeDirectory() {},
    async readUTF8(p) {
      if (!o.files.has(p)) throw new Error("NotFound");
      return o.files.get(p);
    },
    async writeUTF8(p, text) {
      writes.push(p);
      o.files.set(p, text);
    },
    async remove(p) {
      o.files.delete(p);
    },
  };
  globalThis.PathUtils = { profileDir: "/prof", join: (...a) => a.join("/") };

  // items: ids, or {command} for Zen's + menu items (they have no id)
  const popup = (id, items) => {
    const kids = items.map((i) => ({
      ...(typeof i === "string" ? { id: i } : i),
      after(el) {
        kids.splice(kids.indexOf(this) + 1, 0, el);
      },
      before(el) {
        kids.splice(kids.indexOf(this), 0, el);
      },
    }));
    const matches = (k, sel) => sel === `#${k.id}` || sel === `menuitem[command="${k.command}"]`;
    return {
      id,
      kids,
      querySelector: (sel) => kids.find((k) => matches(k, sel)) || null,
      prepend(el) {
        kids.unshift(el);
      },
    };
  };
  const menus = {
    menu_FilePopup: popup("menu_FilePopup", ["menu_newNavigatorTab", "menu_newPrivateWindow"]),
    tabContextMenu: popup("tabContextMenu", ["context_openANewTab", "context_reloadTab"]),
  };
  if (!o.noPlus) {
    menus.zenCreateNewPopup = popup("zenCreateNewPopup", [
      { command: "cmd_zenOpenWorkspaceCreation" },
      { command: "cmd_zenOpenFolderCreation" },
      { command: "cmd_zenNewEmptySplit" },
      { command: "cmd_newNavigatorTab" },
    ]);
  }
  const winListeners = {};
  const rootAttrs = new Set();
  const document = {
    documentElement: { toggleAttribute: (k, on) => (on ? rootAttrs.add(k) : rootAttrs.delete(k)) },
    getElementById: (id) =>
      menus[id] ||
      Object.values(menus)
        .flatMap((m) => m.kids)
        .find((k) => k.id === id) ||
      o.tabs.find((t) => t.id === id) ||
      null,
    createXULElement: () => {
      const listeners = {};
      return {
        attrs: {},
        setAttribute(k, v) {
          this.attrs[k] = v;
        },
        addEventListener: (t, fn) => (listeners[t] = fn),
        command: () => listeners.command?.(),
      };
    },
  };
  const opened = [];
  const tabListeners = {};
  const progress = [];
  const winProgress = [];
  const gBrowser = {
    tabs: o.tabs,
    addTab(url, params) {
      const tab = { url, params };
      opened.push(tab);
      return tab;
    },
    selectedTab: null,
    selectedBrowser: { currentURI: { spec: o.selected || "https://example.com/" } },
    tabContainer: { addEventListener: (t, fn) => (tabListeners[t] ||= []).push(fn) },
    addTabsProgressListener: (l) => progress.push(l),
    addProgressListener: (l) => winProgress.push(l),
  };
  const rootListeners = {};
  const win = {
    document,
    gBrowser,
    SessionStore: { getTabState: (t) => JSON.stringify(t.state || {}) },
    crypto: {
      getRandomValues: (a) => {
        for (let i = 0; i < a.length; i++) a[i] = (i * 37 + 11) & 255;
        return a;
      },
    },
    windowRoot: { addEventListener: (t, fn) => (rootListeners[t] ||= []).push(fn) },
    addEventListener: (t, fn) => (winListeners[t] ||= []).push(fn),
    setTimeout: (...args) => setTimeout(...args),
  };
  for (const t of o.tabs) t.ownerGlobal = win;
  if (o.wm) o.wm.windows.push(win);
  const warn = console.warn;
  console.warn = () => {};
  try {
    easel.start(win);
  } finally {
    console.warn = warn;
  }
  return {
    files: o.files,
    writes,
    reg,
    opened,
    gBrowser,
    menus,
    get toolbarHidden() {
      return rootAttrs.has("almost-arc-easel");
    },
    /** You switch to a tab showing this address. */
    selectTab(spec, contentDocument = null) {
      gBrowser.selectedBrowser = { currentURI: { spec }, contentDocument };
      (tabListeners.TabSelect || []).forEach((fn) => fn());
    },
    /** A click (pointerdown) somewhere: Zen's window or a page in Zen's process. */
    click(target) {
      (rootListeners.pointerdown || []).forEach((fn) => fn({ target }));
    },
    loaded(doc) {
      (rootListeners.DOMContentLoaded || []).forEach((fn) => fn({ target: doc }));
    },
    /** The selected tab goes to another address. */
    navigate(spec) {
      gBrowser.selectedBrowser.currentURI = { spec };
      progress.forEach((l) => l.onLocationChange(gBrowser.selectedBrowser));
    },
    /** This window comes to the front. */
    activate() {
      (winListeners.activate || []).forEach((fn) => fn({}));
    },
    /** You select this tab object (TabSelect with detail.previousTab). */
    pick(tab) {
      const prev = gBrowser.selectedTab;
      if (prev) prev.selected = false;
      tab.selected = true;
      gBrowser.selectedTab = tab;
      gBrowser.selectedBrowser = tab.linkedBrowser || { currentURI: { spec: "about:blank" } };
      (tabListeners.TabSelect || []).forEach((fn) =>
        fn({ target: tab, detail: { previousTab: prev } }),
      );
    },
    /** The window is about to close. */
    closeWindow() {
      (winListeners.DOMWindowClose || []).forEach((fn) => fn({}));
    },
    /** Zen swaps the selected tab's page in from another window (only window progress listeners hear it). */
    swappedIn(spec, contentDocument = null) {
      gBrowser.selectedBrowser = { currentURI: { spec }, contentDocument };
      winProgress.forEach((l) => l.onLocationChange());
    },
    item: (id) =>
      Object.values(menus)
        .flatMap((m) => m.kids)
        .find((k) => k.id === id),
    /** Zen builds its + menu now (after the script ran) and opens it. */
    plusMenuAppears() {
      menus.zenCreateNewPopup ||= popup("zenCreateNewPopup", [{ command: "cmd_newNavigatorTab" }]);
      (winListeners.popupshowing || []).forEach((fn) => fn({ target: menus.zenCreateNewPopup }));
    },
  };
}

describe("easel: setting up the page", () => {
  test("points a manifest in the profile at the mod's page folder and registers it", async () => {
    const z = startZen();
    await settle();
    await settle();
    assert.equal(z.files.get(`${PAGE_DIR}/easel.manifest`), MANIFEST);
    assert.deepEqual(z.reg.autoRegistered, [`${PAGE_DIR}/easel.manifest`]);
    assert.deepEqual(z.writes, [`${PAGE_DIR}/easel.manifest`], "no copies of the page");
  });

  test("the next window (or next start) doesn't rewrite the manifest or register twice", async () => {
    const z = startZen();
    await settle();
    await settle();
    const z2 = startZen({ files: z.files, reg: z.reg });
    await settle();
    await settle();
    assert.deepEqual(z2.writes, []);
    assert.equal(z.reg.autoRegistered.length, 1);
  });

  test("on a restart it registers right away, before rewriting anything", () => {
    const files = new Map([[`${PAGE_DIR}/easel.manifest`, MANIFEST]]);
    const z = startZen({ files });
    assert.equal(z.reg.registered, true); // synchronously, so a restored easel tab can load
  });

  test("an older version's manifest and page copies: repointed, registered again, copies removed", async () => {
    const old = ["easel.html", "easel.js", "easel.css", "icon.svg", "menu-icon.svg"];
    const files = new Map([
      [`${PAGE_DIR}/easel.manifest`, "content almostarc-easel ./\n"],
      ...old.map((f) => [`${PAGE_DIR}/${f}`, "old"]),
    ]);
    const z = startZen({ files });
    assert.equal(z.reg.registered, true, "the old copies serve restored tabs meanwhile");
    for (let i = 0; i < 8; i++) await settle();
    assert.equal(files.get(`${PAGE_DIR}/easel.manifest`), MANIFEST);
    assert.equal(z.reg.autoRegistered.length, 2, "the new manifest replaces the old mapping");
    for (const f of old) assert.ok(!files.has(`${PAGE_DIR}/${f}`), f);
  });

  test("an easel tab that loaded before the page existed is loaded again", async () => {
    let reloads = 0;
    const tab = {
      hasAttribute: () => false,
      linkedBrowser: {
        currentURI: { spec: `${PREFIX}easel.html#abcdef0123456789` },
        documentURI: { spec: "about:neterror?e=fileNotFound" },
        reload: () => reloads++,
      },
    };
    const other = {
      hasAttribute: () => false,
      linkedBrowser: {
        currentURI: { spec: "https://example.com/" },
        documentURI: { spec: "about:neterror" },
        reload: () => reloads++,
      },
    };
    startZen({ tabs: [tab, other] });
    await settle();
    await settle();
    assert.equal(reloads, 1);
  });
});

describe("easel: New Easel", () => {
  test("is in the File menu after New Tab, and in the tab context menu", () => {
    const z = startZen();
    assert.deepEqual(
      z.menus.menu_FilePopup.kids.map((k) => k.id),
      ["menu_newNavigatorTab", "almost-arc-new-easel", "menu_newPrivateWindow"],
    );
    assert.equal(z.menus.tabContextMenu.kids[1].id, "almost-arc-new-easel-tab");
    assert.equal(z.item("almost-arc-new-easel").attrs.label, "New Easel");
  });

  test("is in Zen's + menu (bottom of the sidebar), just above New Tab, with an icon", () => {
    const z = startZen();
    const kids = z.menus.zenCreateNewPopup.kids;
    assert.deepEqual(
      kids.map((k) => k.id || k.command),
      [
        "cmd_zenOpenWorkspaceCreation",
        "cmd_zenOpenFolderCreation",
        "cmd_zenNewEmptySplit",
        "almost-arc-new-easel-plus",
        "cmd_newNavigatorTab",
      ],
    );
    assert.equal(kids[3].attrs.label, "New Easel");
    assert.equal(kids[3].attrs.image, "chrome://almostarc-easel/content/menu-icon.svg");
  });

  test("the + menu's icon is in the page folder, in the menu's text color", () => {
    assert.match(pageFile("menu-icon.svg"), /stroke="context-fill"/);
  });

  test("a + menu Zen builds later still gets it, once", () => {
    const z = startZen({ noPlus: true });
    z.plusMenuAppears();
    z.plusMenuAppears(); // opened again: no second copy
    assert.deepEqual(
      z.menus.zenCreateNewPopup.kids.map((k) => k.id || k.command),
      ["almost-arc-new-easel-plus", "cmd_newNavigatorTab"],
    );
  });

  test("New Easel in the + menu opens an easel", async () => {
    const z = startZen();
    z.item("almost-arc-new-easel-plus").command();
    await settle();
    await settle();
    assert.equal(z.opened.length, 1);
  });

  test("opens and selects a new easel tab with its own id", async () => {
    const z = startZen();
    z.item("almost-arc-new-easel").command();
    await settle();
    await settle();
    assert.equal(z.opened.length, 1);
    assert.match(
      z.opened[0].url,
      /^chrome:\/\/almostarc-easel\/content\/easel\.html#[a-f0-9]{16}$/,
    );
    assert.equal(z.opened[0].params.triggeringPrincipal, "SYSTEM");
    assert.equal(z.gBrowser.selectedTab, z.opened[0]);
  });

  test("pref almost-arc.easel off: nothing written, no menu items", async () => {
    const z = startZen({ prefs: { "almost-arc.easel": false } });
    await settle();
    assert.equal(z.files.size, 0);
    assert.equal(z.item("almost-arc-new-easel"), undefined);
  });
});

describe("easel: Zen's toolbar", () => {
  const EASEL = `${PREFIX}easel.html#abcdef0123456789`;
  test("hides while an easel tab is selected, and comes back on other tabs", () => {
    const z = startZen();
    assert.equal(z.toolbarHidden, false);
    z.selectTab(EASEL);
    assert.equal(z.toolbarHidden, true);
    z.selectTab("https://example.com/");
    assert.equal(z.toolbarHidden, false);
  });

  test("an easel selected when Zen starts: hidden from the start", () => {
    assert.equal(startZen({ selected: EASEL }).toolbarHidden, true);
  });

  test("follows the selected tab going to or from an easel", () => {
    const z = startZen();
    z.navigate(EASEL);
    assert.equal(z.toolbarHidden, true);
    z.navigate("https://example.com/");
    assert.equal(z.toolbarHidden, false);
  });

  test("Zen's toolbar still hides with an easel selected (two TabSelect listeners)", () => {
    const z = startZen();
    z.selectTab(EASEL, easelDoc());
    assert.equal(z.toolbarHidden, true);
  });

  test("style.css hides the top toolbar for it (Arc layout only)", () => {
    const css = fs.readFileSync(
      new URL("../src/features/easel/style.css", import.meta.url),
      "utf8",
    );
    const block = css.slice(
      css.indexOf(':root[almost-arc-easel]:not([zen-single-toolbar="true"])'),
    );
    assert.ok(block.length < css.length, "the easel rule is there");
    // Owner, 2026-11-19: display: none on the toolbar also took the gap above the card
    assert.match(
      block,
      /#zen-appcontent-navbar-wrapper \{[^}]*height: 0 !important;[^}]*visibility: hidden !important;/,
    );
    assert.doesNotMatch(
      block.match(/#zen-appcontent-navbar-wrapper \{[^}]*\}/)[0],
      /margin|display/,
      "keeps its margin",
    );
    assert.match(
      block,
      /\.browserSidebarContainer[^{]*\{\s*border-top-left-radius:\s*calc\(\s*var\(--zen-native-inner-radius\)/,
    );
  });
});

// Owner, 2026-11-19: with an easel selected, a click in the sidebar should give Cmd+Z back to Zen
const easelDoc = () => ({
  documentURI: `${PREFIX}easel.html#abcdef0123456789`,
  documentElement: { dataset: {} },
});
describe("easel: whose keys", () => {
  const EASEL = `${PREFIX}easel.html#abcdef0123456789`;
  test("a click in the easel: its keys; a click in the sidebar: Zen's", () => {
    const z = startZen();
    const doc = easelDoc();
    z.selectTab(EASEL, doc);
    z.click({ ownerDocument: doc }); // the canvas
    assert.equal(doc.documentElement.dataset.keys, "easel");
    z.click({ ownerDocument: { documentURI: "chrome://browser/content/browser.xhtml" } }); // the sidebar
    assert.equal(doc.documentElement.dataset.keys, "browser");
    z.click({ ownerDocument: doc });
    assert.equal(doc.documentElement.dataset.keys, "easel");
  });

  test("switching to an easel tab (a click in the sidebar, or the keyboard): Zen's until you click the easel", () => {
    const z = startZen();
    const doc = easelDoc();
    doc.documentElement.dataset.keys = "easel"; // from the last time you were on it
    z.selectTab(EASEL, doc);
    assert.equal(doc.documentElement.dataset.keys, "browser");
  });

  test("an easel tab that loads after you selected it starts with Zen's keys", () => {
    const z = startZen();
    const doc = easelDoc();
    z.selectTab(EASEL, doc);
    delete doc.documentElement.dataset.keys;
    z.loaded(doc);
    assert.equal(doc.documentElement.dataset.keys, "browser");
  });

  test("clicks elsewhere with a web page selected touch nothing", () => {
    const z = startZen();
    z.selectTab("https://example.com/", {
      documentURI: "https://example.com/",
      documentElement: { dataset: {} },
    });
    assert.doesNotThrow(() =>
      z.click({ ownerDocument: { documentURI: "chrome://browser/content/browser.xhtml" } }),
    );
  });
});

describe("easel: several windows (Zen's window sync)", () => {
  // Zen keeps a copy of each tab (same id) in every window and swaps the page into the window
  // where you select it, unless its copy there is marked as showing (_zenContentsVisible).
  const ID = "zen-tab-1";
  const EASEL_URL = `${PREFIX}easel.html#abcdef0123456789`;
  const tab = (id, spec, { remote = true, pending = false, state = null } = {}) => {
    const loads = [];
    return {
      id,
      localName: "tab",
      selected: false,
      closing: false,
      loads,
      state,
      hasAttribute: (a) => a === "pending" && pending,
      linkedPanel: pending ? null : "panel-" + id,
      linkedBrowser: pending
        ? null
        : {
            isRemoteBrowser: remote,
            currentURI: { spec },
            loadURI(uri, params) {
              loads.push([uri.spec, params.loadFlags, params.triggeringPrincipal]);
            },
          },
    };
  };
  const later = () => new Promise((r) => setTimeout(r, 5));
  /** win A has the easel; win B has Zen's copy of it (and a web tab) */
  function twoWindows(copy = tab(ID, "about:blank")) {
    const wm = { windows: [] };
    const easel = tab(ID, EASEL_URL, { remote: false });
    easel._zenContentsVisible = true;
    const web = tab("zen-tab-2", "https://example.com/");
    const a = startZen({ wm, tabs: [easel, web] });
    const webB = tab("zen-tab-2", "https://example.com/");
    const b = startZen({ wm, tabs: [webB, copy], files: a.files, reg: a.reg });
    a.pick(easel);
    b.pick(webB);
    return { a, b, easel, copy, web, webB, wm };
  }

  test("selecting Zen's copy of an easel loads the easel in that window, and Zen is told not to move it", async () => {
    const { b, copy } = twoWindows();
    b.pick(copy);
    assert.equal(copy._zenContentsVisible, true, "marked during TabSelect, before Zen's swap runs");
    assert.equal(b.toolbarHidden, true);
    await later();
    assert.deepEqual(copy.loads, [[EASEL_URL, 64, "SYSTEM"]]); // replaces the blank page in its history
  });

  test("switching away from an easel unmarks it, so Zen doesn't carry it into another window", () => {
    const { a, easel, web } = twoWindows();
    a.pick(web);
    assert.equal("_zenContentsVisible" in easel, false);
    a.pick(easel);
    assert.equal(easel._zenContentsVisible, true);
  });

  test("other tabs are left to Zen", async () => {
    const { a, b, web, webB } = twoWindows();
    web._zenContentsVisible = true;
    a.pick(tab("zen-tab-3", "https://example.org/"));
    assert.equal(web._zenContentsVisible, true);
    b.pick(tab("zen-tab-4", "https://example.net/"));
    b.pick(webB);
    await later();
    assert.equal(webB._zenContentsVisible, undefined);
    assert.deepEqual(webB.loads, []);
  });

  test("a copy still restoring the easel (pending) is marked but not loaded twice", async () => {
    const copy = tab(ID, null, {
      pending: true,
      state: { index: 1, entries: [{ url: EASEL_URL }] },
    });
    const { b } = twoWindows(copy);
    b.pick(copy);
    assert.equal(copy._zenContentsVisible, true);
    await later();
    assert.deepEqual(copy.loads, []);
  });

  test("an easel that's still restoring in the other window is found through its saved state", async () => {
    const wm = { windows: [] };
    const restoring = tab(ID, null, {
      pending: true,
      state: { index: 1, entries: [{ url: EASEL_URL }] },
    });
    startZen({ wm, tabs: [restoring] });
    const copy = tab(ID, "about:blank");
    const b = startZen({ wm, tabs: [copy] });
    b.pick(copy);
    await later();
    assert.deepEqual(
      copy.loads.map((l) => l[0]),
      [EASEL_URL],
    );
  });

  test("only a real easel address is ever loaded into a copy", async () => {
    const wm = { windows: [] };
    startZen({ wm, tabs: [tab(ID, `${PREFIX}easel.html#../../x`, { remote: false })] });
    const copy = tab(ID, "about:blank");
    const b = startZen({ wm, tabs: [copy] });
    b.pick(copy);
    await later();
    assert.deepEqual(copy.loads, []);
    assert.equal(copy._zenContentsVisible, undefined);
  });

  test("a window coming to the front marks its selected easel copy", async () => {
    const { b, copy } = twoWindows();
    b.gBrowser.selectedTab = copy; // selected before this version, say
    copy.selected = true;
    b.activate();
    assert.equal(copy._zenContentsVisible, true);
  });

  test("closing a window unmarks its easels, so Zen doesn't move them into another window", () => {
    const { a, easel } = twoWindows();
    a.closeWindow();
    assert.equal("_zenContentsVisible" in easel, false);
  });

  describe("the copy not in use is grayed out", () => {
    const page = (url) => ({ documentURI: url, documentElement: { dataset: {} } });
    const idle = (t) => "idle" in t.linkedBrowser.contentDocument.documentElement.dataset;
    const ctx = (z) => z.gBrowser.tabs[0].ownerGlobal;
    /** both windows have the easel selected, each with its own page */
    function pair() {
      const w = twoWindows();
      w.easel.linkedBrowser.contentDocument = page(EASEL_URL);
      w.b.pick(w.copy);
      w.copy.linkedBrowser.currentURI = { spec: EASEL_URL };
      w.copy.linkedBrowser.contentDocument = page(EASEL_URL);
      w.use = (z) => {
        w.wm.active = ctx(z);
        z.activate();
      };
      return w;
    }

    test("the window you're in shows it in color, the other one grayed; switching windows swaps them", () => {
      const w = pair();
      w.use(w.b);
      assert.equal(idle(w.easel), true);
      assert.equal(idle(w.copy), false);
      w.use(w.a);
      assert.equal(idle(w.easel), false);
      assert.equal(idle(w.copy), true);
    });

    test("switching to another tab in the window you're in: the other copy isn't grayed any more", () => {
      const w = pair();
      w.use(w.b);
      w.b.pick(w.webB);
      assert.equal(idle(w.easel), false);
    });

    test("a different easel in the other window isn't grayed", () => {
      const w = pair();
      w.copy.id = "zen-tab-7";
      w.copy.linkedBrowser.currentURI = { spec: `${PREFIX}easel.html#0123456789abcdef` };
      w.use(w.b);
      assert.equal(idle(w.easel), false);
    });

    test("Zen in the background (no active window) changes nothing", () => {
      const w = pair();
      w.use(w.b);
      w.wm.active = null;
      w.a.activate();
      assert.equal(idle(w.easel), true);
    });

    test("the page grays its canvas, name and toolbar for data-idle", () => {
      assert.match(
        pageFile("easel.css"),
        /:root\[data-idle\] #ink[^{]*\{ filter: grayscale\(1\); opacity: 0\.45; \}/,
      );
    });
  });

  test("after Zen moves a page in (window progress listener), the toolbar and keys follow", () => {
    const z = startZen();
    const doc = { documentURI: EASEL_URL, documentElement: { dataset: { keys: "easel" } } };
    z.swappedIn(EASEL_URL, doc);
    assert.equal(z.toolbarHidden, true);
    assert.equal(doc.documentElement.dataset.keys, "browser");
    z.swappedIn("https://example.com/");
    assert.equal(z.toolbarHidden, false);
  });
});

// ---- part 2: the page ----
