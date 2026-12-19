// Cmd+Z for tab changes, and every safeguard around it (AGENTS.md hard constraint 2).
// Ported from 1.3.6's tests/tabUndo.test.mjs: same cases, same expectations.

import { test, describe, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { install } from "./fakes/firefox.mjs";
import tabUndo from "../src/features/tab-undo/index.mjs";
import { History } from "../src/features/tab-undo/history.mjs";
import {
  armAfterRestore,
  backUpBeforeUndo,
  isSameClosedTab,
  isTyping,
  planStep,
  userInput,
  zenRestoring,
} from "../src/features/tab-undo/safeguards.mjs";

const SESSION = "/profile/zen-sessions.jsonlz4";
const BACKUPS = "/profile/zen-sessions-undo-backups/";
const flush = async () => {
  for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r));
};

let fakes;
let warnings;
let warn;
beforeEach(() => {
  fakes = install();
  fakes.IOUtils.files.set(SESSION, "session");
  globalThis.Ci = { nsIDOMWindowUtils: { IME_STATUS_DISABLED: 0 } };
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
  warnings = [];
  warn = console.warn;
  console.warn = (...args) => warnings.push(args.join(" "));
});
afterEach(() => {
  mock.timers.reset();
  console.warn = warn;
});

async function tick(ms) {
  for (let passed = 0; passed < ms; passed += 10) {
    mock.timers.tick(10);
    await flush();
  }
}

const backups = () =>
  [...fakes.IOUtils.files.keys()].filter((f) =>
    f.startsWith(`${BACKUPS}zen-sessions-before-undo-`),
  );

/**
 * A Zen window with tabs. opts:
 *   tabs       open tabs to start with (default 20), urls https://site<i>.test/
 *   maxClosed  how many closed tabs Firefox remembers (browser.sessionstore.max_tabs_undo)
 *   prefs      user pref values
 *   noArm      true: the session restore never finishes
 *   settle     false: start right after the restore, before the 1.5 s settle time
 */
async function load(opts = {}) {
  const o = { tabs: 20, maxClosed: 25, prefs: {}, settle: true, ...opts };
  for (const [name, value] of Object.entries(o.prefs))
    fakes.Services.prefs.setBoolPref(name, value);

  // ---- tabs, folders, Firefox's recently closed list ----
  const open = []; // the tab strip, in order
  const closed = []; // recently closed, newest first: { url, index }
  const calls = []; // what the undo did: pin, unpin, move, group, reopen
  const groups = new Map();
  function groupOf(id) {
    if (!groups.has(id)) {
      groups.set(id, {
        id,
        tabs: [],
        addTabs(tabs) {
          for (const tab of tabs) {
            calls.push(`group ${tab.url} ${id}`);
            tab.group = this;
            this.tabs.push(tab);
          }
        },
      });
    }
    return groups.get(id);
  }
  function makeTab(url, extra = {}) {
    const attrs = new Set(extra.attrs ?? []);
    const tab = {
      url,
      pinned: Boolean(extra.pinned),
      group: null,
      isConnected: true,
      closing: false,
      hasAttribute: (name) => attrs.has(name),
      getAttribute: () => null,
      linkedBrowser: { currentURI: { spec: url } },
    };
    if (extra.group) {
      tab.group = groupOf(extra.group);
      tab.group.tabs.push(tab);
    }
    return tab;
  }
  for (let i = 0; i < o.tabs; i++) open.push(makeTab(`https://site${i}.test/`));

  const tabListeners = {};
  const gBrowser = {
    tabContainer: { addEventListener: (type, fn) => (tabListeners[type] ||= []).push(fn) },
    pinTab: (tab) => {
      calls.push(`pin ${tab.url}`);
      tab.pinned = true;
    },
    unpinTab: (tab) => {
      calls.push(`unpin ${tab.url}`);
      tab.pinned = false;
    },
    moveTabTo: (tab, { tabIndex }) => {
      calls.push(`move ${tab.url} ${tabIndex}`);
      open.splice(open.indexOf(tab), 1);
      open.splice(tabIndex, 0, tab);
    },
    moveTabBefore: (tab, other) => calls.push(`before ${tab.url} ${other.url}`),
    moveTabAfter: (tab, other) => calls.push(`after ${tab.url} ${other.url}`),
    getTabGroupById: (id) => groups.get(id) ?? null,
  };
  const state = (url) => ({ entries: [{ url }], index: 1 });
  const SessionStore = {
    promiseAllWindowsRestored: o.noArm ? new Promise(() => {}) : Promise.resolve(),
    getTabState: (tab) => JSON.stringify(state(tab.url)),
    getClosedTabDataForWindow: () => closed.map((c) => ({ state: state(c.url) })),
    undoCloseTab(_win, i) {
      const [c] = closed.splice(i, 1);
      if (!c) return null;
      const tab = makeTab(c.url);
      open.splice(Math.min(c.index, open.length), 0, tab);
      calls.push(`reopen ${c.url}`);
      return tab;
    },
  };

  // ---- the window, keyboard focus, spaces and the theme picker ----
  const winListeners = {};
  const rootListeners = {};
  const focus = { ime: false, element: null };
  const spaces = new Map([
    ["space-1", { uuid: "space-1", theme: { gradientColors: [], opacity: 0.5 } }],
  ]);
  const picker = { editing: "space-1" };
  const folders = { _sessionRestoring: false };
  const win = {
    gZenFolders: folders,
    closed: false,
    AppConstants: { platform: "macosx" },
    SessionStore,
    gBrowser,
    addEventListener: (type, fn) => (winListeners[type] ||= []).push(fn),
    // above Zen's window: the only place an easel page's keys (in Zen's process) pass
    windowRoot: { addEventListener: (type, fn) => (rootListeners[type] ||= []).push(fn) },
    windowUtils: {
      get IMEStatus() {
        return focus.ime ? 1 : 0;
      },
    },
    document: {
      commandDispatcher: {
        get focusedElement() {
          return focus.element;
        },
      },
    },
    isBlankPageURL: (url) => url === "about:blank" || url === "about:newtab",
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (id) => clearTimeout(id),
    gZenWorkspaces: {
      getWorkspaceFromId: (id) => spaces.get(id),
      saveWorkspace: (space) => calls.push(`save theme ${space.uuid}`),
    },
    gZenThemePicker: {
      get workspaceBeingEdited() {
        return spaces.get(picker.editing);
      },
      onWorkspaceChange: (space) => calls.push(`repaint ${space.uuid}`),
    },
  };
  const PANEL = { id: "PanelUI-zen-gradient-generator" };
  const inPanel = { closest: (sel) => (sel === "#PanelUI-zen-gradient-generator" ? PANEL : null) };
  const outside = { closest: () => null };

  tabUndo.start(win);
  await flush();
  if (!o.noArm && o.settle) await tick(1600); // session restored, plus the settle time

  const fire = (map, type, event) => (map[type] ?? []).forEach((fn) => fn(event));
  const input = () => fire(winListeners, "mousedown", { isTrusted: true, type: "mousedown" });
  // Firefox: a closed tab goes to the top of the recently closed list (capped)
  function closeTab(tab) {
    const index = open.indexOf(tab);
    open.splice(index, 1);
    tab.isConnected = false;
    if (tab.url !== "about:blank") {
      closed.unshift({ url: tab.url, index });
      closed.length = Math.min(closed.length, o.maxClosed);
    }
    fire(tabListeners, "TabClose", { target: tab });
  }
  function moveToEnd(tab) {
    const prev = { tabIndex: open.indexOf(tab), tabGroupId: null };
    open.splice(open.indexOf(tab), 1);
    open.push(tab);
    fire(tabListeners, "TabMove", { target: tab, detail: { previousTabState: prev } });
  }

  return {
    open,
    closed,
    calls,
    focus,
    spaces,
    picker,
    folders,
    makeTab,
    backups,
    get urls() {
      return open.map((t) => t.url);
    },
    /** You close these tabs in one go (one click: Zen's Clear, or a multi-select close). */
    async userCloses(tabs) {
      input();
      for (const tab of [].concat(tabs)) closeTab(tab);
      await tick(100); // the step ends
    },
    /** Something other than you closes a tab (a site, Zen itself). */
    async closesByItself(tab) {
      await tick(5000);
      closeTab(tab);
      await tick(100);
    },
    async userMoves(tabs) {
      input();
      for (const tab of [].concat(tabs)) moveToEnd(tab);
      await tick(100);
    },
    async userClosesAndMoves(toClose, toMove) {
      input();
      for (const tab of toClose) closeTab(tab);
      for (const tab of toMove) moveToEnd(tab);
      await tick(100);
    },
    async userPins(tabs) {
      input();
      for (const tab of [].concat(tabs)) {
        tab.pinned = true;
        fire(tabListeners, "TabPinned", { target: tab });
      }
      await tick(100);
    },
    openPicker: () => fire(winListeners, "popupshowing", { target: PANEL }),
    closePicker() {
      input();
      fire(winListeners, "popuphiding", { target: PANEL });
    },
    /** You change the space's theme in the picker (Zen updates it as you drag), then let go. */
    async userSetsTheme(theme, { letGo = true } = {}) {
      input();
      spaces.get(picker.editing).theme = theme;
      if (letGo) {
        fire(winListeners, "mouseup", { isTrusted: true, type: "mouseup", target: inPanel });
      }
      await tick(200);
    },
    /** A click somewhere else in Zen (not the picker). */
    clickOutside: () =>
      fire(winListeners, "mouseup", { isTrusted: true, type: "mouseup", target: outside }),
    tick,
    /** Press Cmd+Z; resolves when the undo is done. Returns whether Cmd+Z was taken. */
    async cmdZ(target = null) {
      let taken = false;
      const event = {
        key: "z",
        metaKey: true,
        ctrlKey: false,
        shiftKey: false,
        altKey: false,
        target,
        preventDefault: () => (taken = true),
        stopPropagation() {},
      };
      fire(rootListeners, "keydown", event);
      const inEasel = String(target?.ownerDocument?.documentURI ?? "").startsWith(
        "chrome://almostarc-easel/",
      );
      if (!inEasel) fire(winListeners, "keydown", event); // an easel page's keys don't pass Zen's window
      await flush();
      await tick(600);
      return taken;
    },
  };
}

const site = (i) => `https://site${i}.test/`;

describe("tab undo: reopening closed tabs", () => {
  test("Cmd+Z reopens a tab you closed, where it was", async () => {
    const z = await load({ tabs: 5 });
    await z.userCloses(z.open[2]);
    assert.equal(z.open.length, 4);
    assert.ok(await z.cmdZ());
    assert.deepEqual(z.urls, [0, 1, 2, 3, 4].map(site));
  });

  test("Cmd+Z after Zen's Clear reopens every tab it closed, more than 5 too", async () => {
    const z = await load({ tabs: 14 });
    const before = z.urls;
    await z.userCloses(z.open.slice(2)); // Clear closes 12 tabs at once
    assert.equal(z.open.length, 2);
    assert.ok(await z.cmdZ());
    assert.deepEqual(z.urls, before);
    assert.equal(z.calls.filter((c) => c.startsWith("reopen")).length, 12);
    assert.deepEqual(warnings, []);
  });

  test("more than 5 reopened tabs are only reopened: not pinned or put into folders", async () => {
    const z = await load({ tabs: 0 });
    for (let i = 0; i < 7; i++) {
      z.open.push(z.makeTab(`https://pinned${i}.test/`, { pinned: true, group: "work" }));
    }
    await z.userCloses([...z.open]);
    await z.cmdZ();
    assert.equal(z.open.length, 7);
    assert.deepEqual(
      z.calls.filter((c) => !c.startsWith("reopen")),
      [],
    );
  });

  test("5 or fewer reopened tabs go back pinned and into their folder", async () => {
    const z = await load({ tabs: 0 });
    for (let i = 0; i < 3; i++) {
      z.open.push(z.makeTab(`https://pinned${i}.test/`, { pinned: true, group: "work" }));
    }
    await z.userCloses([...z.open]);
    await z.cmdZ();
    assert.equal(z.calls.filter((c) => c.startsWith("pin")).length, 3);
    assert.equal(z.calls.filter((c) => c.startsWith("group")).length, 3);
  });

  test("Clear of more tabs than Firefox remembers reopens the ones it still has", async () => {
    const z = await load({ tabs: 32, maxClosed: 25 });
    await z.userCloses(z.open.slice(2)); // 30 closed, Firefox keeps the last 25
    await z.cmdZ();
    assert.equal(z.open.length, 2 + 25);
  });

  test("the session file is backed up before an undo, and only 10 backups are kept", async () => {
    const z = await load({ tabs: 15 });
    for (let i = 0; i < 12; i++) {
      await z.userCloses(z.open[0]);
      await z.cmdZ();
      await z.tick(1000);
    }
    assert.equal(z.backups().length, 10);
  });

  test("a big reopen is backed up first too", async () => {
    const z = await load({ tabs: 14 });
    await z.userCloses(z.open.slice(2));
    await z.cmdZ();
    assert.equal(z.backups().length, 1);
  });
});

describe("tab undo: the 5-tab limit for moves and pins", () => {
  test("an undo that would move more than 5 tabs is refused, and the history is cleared", async () => {
    const z = await load({ tabs: 10 });
    await z.userCloses(z.open[9]); // an earlier, small step
    await z.userMoves(z.open.slice(0, 6)); // 6 tabs moved at once
    const after = z.urls;
    await z.cmdZ();
    assert.deepEqual(z.urls, after);
    assert.match(warnings.join("\n"), /refused: it would change 6 tabs/);
    assert.equal(z.backups().length, 0); // refused before anything, no backup
    assert.equal(await z.cmdZ(), false); // and nothing older is undone after it
    assert.equal(z.calls.length, 0);
  });

  test("an undo that would pin or unpin more than 5 tabs is refused", async () => {
    const z = await load({ tabs: 10 });
    await z.userPins(z.open.slice(0, 6));
    await z.cmdZ();
    assert.deepEqual(z.calls, []);
    assert.match(warnings.join("\n"), /refused/);
  });

  test("a step that closes and moves tabs counts all of them against the limit", async () => {
    const z = await load({ tabs: 10 });
    // one click that closes 4 tabs and moves 2 others: one step, 6 tabs
    await z.userClosesAndMoves(z.open.slice(0, 4), z.open.slice(4, 6));
    await z.cmdZ();
    assert.equal(z.calls.length, 0);
    assert.match(warnings.join("\n"), /refused: it would change 6 tabs/);
  });

  test("undoing up to 5 moves works", async () => {
    const z = await load({ tabs: 8 });
    const before = z.urls;
    await z.userMoves(z.open.slice(0, 5));
    await z.cmdZ();
    assert.deepEqual(z.urls, before);
  });

  test("undoing a pin unpins the tab", async () => {
    const z = await load({ tabs: 3 });
    await z.userPins(z.open[1]);
    assert.ok(await z.cmdZ());
    assert.deepEqual(z.calls, [`unpin ${site(1)}`]);
    assert.equal(z.open[1].pinned, false);
  });
});

describe("tab undo: what gets recorded", () => {
  test("nothing is recorded until Zen has restored the session", async () => {
    const z = await load({ tabs: 5, noArm: true });
    await z.userCloses(z.open[0]);
    assert.equal(await z.cmdZ(), false);
    assert.equal(z.open.length, 4);
  });

  test("nothing is recorded in the 1.5 s after the restore", async () => {
    const z = await load({ tabs: 5, settle: false });
    await z.userCloses(z.open[0]); // 100 ms after the restore
    assert.equal(await z.cmdZ(), false);
    await z.tick(1500);
    await z.userCloses(z.open[0]);
    assert.ok(await z.cmdZ());
    assert.equal(z.open.length, 4, "only the second close came back");
  });

  const easelPage = (keys) => ({
    ownerDocument: {
      documentURI: "chrome://almostarc-easel/content/easel.html#abcdef0123456789",
      documentElement: { dataset: keys ? { keys } : {} },
    },
  });

  test("Cmd+Z in an easel tab you last clicked in is the easel's (its drawing), not a tab undo", async () => {
    const z = await load({ tabs: 5 });
    await z.userCloses(z.open[0]);
    assert.equal(await z.cmdZ(easelPage("easel")), false);
    assert.equal(await z.cmdZ(easelPage()), false);
    assert.equal(z.open.length, 4);
    assert.ok(await z.cmdZ()); // elsewhere it still undoes the close
  });

  // Owner, 2026-11-19: with an easel selected, Cmd+Z did nothing for tabs, even after a click in the sidebar
  test("easel selected, last click in the sidebar: Cmd+Z undoes tab changes", async () => {
    const z = await load({ tabs: 5 });
    await z.userCloses(z.open[0]);
    assert.ok(await z.cmdZ(easelPage("browser")));
    assert.equal(z.open.length, 5);
  });

  test("Cmd+Z in Zen's own window isn't undone twice (window and windowRoot both see it)", async () => {
    const z = await load({ tabs: 5 });
    await z.userCloses(z.open[0]);
    await z.userCloses(z.open[0]);
    await z.cmdZ();
    assert.equal(z.open.length, 4);
  });

  test("moves while Zen puts folders back from the session aren't recorded", async () => {
    const z = await load({ tabs: 5 });
    z.folders._sessionRestoring = true;
    await z.userMoves(z.open.slice(0, 2));
    assert.equal(await z.cmdZ(), false);
  });

  test("a tab closed without your input (by a site or Zen) isn't recorded", async () => {
    const z = await load({ tabs: 5 });
    await z.closesByItself(z.open[0]);
    assert.equal(await z.cmdZ(), false);
  });

  test("a reopen is refused if the last closed tab isn't the one you closed", async () => {
    const z = await load({ tabs: 5 });
    await z.userCloses(z.open[0]);
    await z.closesByItself(z.open[0]); // another tab closes on its own afterwards
    await z.cmdZ();
    assert.equal(z.calls.filter((c) => c.startsWith("reopen")).length, 0);
    assert.equal(z.open.length, 3);
  });

  test("off with almost-arc.tab-undo = false", async () => {
    const z = await load({ tabs: 5, prefs: { "almost-arc.tab-undo": false } });
    await z.userCloses(z.open[0]);
    assert.equal(await z.cmdZ(), false);
  });
});

describe("tab undo: typing", () => {
  test("Cmd+Z in a text field is left to the text field", async () => {
    const z = await load({ tabs: 5 });
    await z.userCloses(z.open[0]);
    z.focus.element = { localName: "input" };
    assert.equal(await z.cmdZ(), false);
    assert.equal(z.open.length, 4);
  });

  test("Cmd+Z while typing on a web page is left to the page", async () => {
    const z = await load({ tabs: 5 });
    await z.userCloses(z.open[0]);
    z.focus.ime = true;
    assert.equal(await z.cmdZ(), false);
    z.focus.ime = false;
    assert.ok(await z.cmdZ());
    assert.equal(z.open.length, 5);
  });
});

describe("theme undo: Zen's space color picker", () => {
  const RED = { gradientColors: [{ c: [200, 30, 30] }], opacity: 0.5 };
  const BLUE = { gradientColors: [{ c: [30, 30, 200] }], opacity: 0.5 };
  const ORIGINAL = { gradientColors: [], opacity: 0.5 };

  test("Cmd+Z puts the theme back after you drag a dot, saves it and redraws", async () => {
    const z = await load({ tabs: 3 });
    z.openPicker();
    await z.userSetsTheme(RED);
    assert.ok(await z.cmdZ());
    assert.deepEqual(z.spaces.get("space-1").theme, ORIGINAL);
    assert.ok(z.calls.includes("save theme space-1"));
    assert.ok(z.calls.includes("repaint space-1"));
    assert.equal(z.backups().length, 1, "session backed up first");
  });

  test("each change you finish is its own step", async () => {
    const z = await load({ tabs: 3 });
    z.openPicker();
    await z.userSetsTheme(RED);
    await z.userSetsTheme(BLUE);
    await z.cmdZ();
    assert.deepEqual(z.spaces.get("space-1").theme, RED);
    await z.cmdZ();
    assert.deepEqual(z.spaces.get("space-1").theme, ORIGINAL);
  });

  test("the many updates while you drag are one step, recorded when you let go", async () => {
    const z = await load({ tabs: 3 });
    z.openPicker();
    await z.userSetsTheme(RED, { letGo: false }); // still dragging
    await z.userSetsTheme(BLUE); // let go here
    await z.cmdZ();
    assert.deepEqual(z.spaces.get("space-1").theme, ORIGINAL);
  });

  test("a change still pending when the picker closes is recorded", async () => {
    const z = await load({ tabs: 3 });
    z.openPicker();
    await z.userSetsTheme(RED, { letGo: false });
    z.closePicker();
    await z.cmdZ();
    assert.deepEqual(z.spaces.get("space-1").theme, ORIGINAL);
  });

  test("clicks outside the picker record nothing", async () => {
    const z = await load({ tabs: 3 });
    z.openPicker();
    z.spaces.get("space-1").theme = RED;
    z.clickOutside();
    await z.tick(200);
    assert.equal(await z.cmdZ(), false);
  });

  test("tabs and themes share one history: the newest change is undone first", async () => {
    const z = await load({ tabs: 3 });
    await z.userCloses(z.open[0]);
    z.openPicker();
    await z.userSetsTheme(RED);
    await z.cmdZ();
    assert.deepEqual(z.spaces.get("space-1").theme, ORIGINAL);
    assert.equal(z.open.length, 2, "the tab is still closed");
    await z.cmdZ();
    assert.equal(z.open.length, 3);
  });

  test("the picker editing another space: that space's theme is put back", async () => {
    const z = await load({ tabs: 3 });
    z.spaces.set("space-2", { uuid: "space-2", theme: BLUE });
    z.picker.editing = "space-2";
    z.openPicker();
    await z.userSetsTheme(RED);
    await z.cmdZ();
    assert.deepEqual(z.spaces.get("space-2").theme, BLUE);
    assert.deepEqual(z.spaces.get("space-1").theme, ORIGINAL);
  });

  test("a space deleted since is left alone", async () => {
    const z = await load({ tabs: 3 });
    z.openPicker();
    await z.userSetsTheme(RED);
    z.spaces.delete("space-1");
    await z.cmdZ();
    assert.ok(!z.calls.some((c) => c.startsWith("save theme")));
  });

  test("nothing is recorded before Zen has restored the session", async () => {
    const z = await load({ tabs: 3, noArm: true });
    z.openPicker();
    await z.userSetsTheme(RED);
    assert.equal(await z.cmdZ(), false);
  });
});

describe("the history", () => {
  const win = {
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (id) => clearTimeout(id),
  };
  test("actions within 80 ms are one step; at most 50 steps", async () => {
    const history = new History(win);
    history.record("a");
    history.record("b");
    await tick(100);
    history.record("c");
    assert.deepEqual(history.pop(), ["c"]);
    assert.deepEqual(history.pop(), ["a", "b"]);
    for (let i = 0; i < 60; i++) {
      history.record(i);
      await tick(100);
    }
    assert.equal(history.size, 50);
  });
});

describe("the safeguards, one by one", () => {
  /** Just what the safeguards read from a window. */
  function safeguardWindow({ restored = Promise.resolve() } = {}) {
    const listeners = {};
    const focus = { ime: 0, element: null };
    const win = {
      listeners,
      focus,
      gZenFolders: { _sessionRestoring: false },
      closedUrls: [],
      SessionStore: {
        promiseAllWindowsRestored: restored,
        getClosedTabDataForWindow: () =>
          win.closedUrls.map((url) => ({ state: { entries: [{ url }], index: 1 } })),
      },
      addEventListener: (type, fn) => (listeners[type] ||= []).push(fn),
      setTimeout: (fn, ms) => setTimeout(fn, ms),
      windowUtils: {
        get IMEStatus() {
          return focus.ime;
        },
      },
      document: {
        commandDispatcher: {
          get focusedElement() {
            return focus.element;
          },
        },
      },
    };
    return win;
  }
  const press = (win, event) => win.listeners.mousedown.forEach((fn) => fn(event));

  test("1. armed 1.5 s after Zen restored the session", async () => {
    const win = safeguardWindow();
    const restore = armAfterRestore(win);
    await flush();
    assert.equal(restore.armed, false);
    await tick(1490);
    assert.equal(restore.armed, false);
    await tick(20);
    assert.equal(restore.armed, true);
  });

  test("1. never armed if the restore never finishes", async () => {
    const restore = armAfterRestore(safeguardWindow({ restored: new Promise(() => {}) }));
    await tick(5000);
    assert.equal(restore.armed, false);
  });

  test("2. only changes within 1.5 s of your own input", async () => {
    const win = safeguardWindow();
    const input = userInput(win);
    assert.equal(input.recent(), false);
    press(win, { isTrusted: false });
    assert.equal(input.recent(), false, "a synthetic event isn't you");
    press(win, { isTrusted: true });
    assert.equal(input.recent(), true);
    await tick(1500);
    assert.equal(input.recent(), false);
  });

  test("3. Zen putting folders back from the session", () => {
    const win = safeguardWindow();
    assert.equal(zenRestoring(win), false);
    win.gZenFolders._sessionRestoring = true;
    assert.equal(zenRestoring(win), true);
  });

  test("4. the 5-tab limit", () => {
    const tabs = Array.from({ length: 6 }, () => ({}));
    const moves = (n) => tabs.slice(0, n).map((tab) => ({ type: "move", tab }));
    const closes = (n) => tabs.slice(0, n).map(() => ({ type: "close" }));
    assert.deepEqual(planStep(moves(5)), { tabs: 5, refuse: false, reopenOnly: false });
    assert.deepEqual(planStep(moves(6)), { tabs: 6, refuse: true, reopenOnly: true });
    assert.deepEqual(planStep(closes(6)), { tabs: 6, refuse: false, reopenOnly: true });
    const mixed = [...closes(4), ...moves(6).slice(4)];
    assert.deepEqual(planStep(mixed), { tabs: 6, refuse: true, reopenOnly: true });
  });

  test("5. the session file is copied before an undo, the newest 10 kept", async () => {
    await backUpBeforeUndo();
    assert.equal(backups().length, 1);
    assert.equal(fakes.IOUtils.files.get(backups()[0]), "session");
    for (let i = 0; i < 12; i++) {
      await tick(1000); // a new timestamp
      await backUpBeforeUndo();
    }
    assert.equal(backups().length, 10);
  });

  test("5. no session file: the backup fails (the undo goes on, see index.mjs)", async () => {
    fakes.IOUtils.files.delete(SESSION);
    await assert.rejects(backUpBeforeUndo());
  });

  test("6. a closed tab comes back only if it's the last one closed", () => {
    const win = safeguardWindow();
    const action = { type: "close", url: "https://a.test/" };
    assert.equal(isSameClosedTab(win, action), false, "nothing closed");
    win.closedUrls = ["https://a.test/"];
    assert.equal(isSameClosedTab(win, action), true);
    win.closedUrls = ["https://b.test/", "https://a.test/"];
    assert.equal(isSameClosedTab(win, action), false, "another tab closed since");
  });

  test("7. typing: the OS input state, or a focused text field", () => {
    const win = safeguardWindow();
    assert.equal(isTyping(win), false);
    win.focus.ime = 1;
    assert.equal(isTyping(win), true, "typing on a web page");
    win.focus.ime = 0;
    for (const element of [
      { localName: "input" },
      { localName: "textarea" },
      { localName: "div", isContentEditable: true },
    ]) {
      win.focus.element = element;
      assert.equal(isTyping(win), true, element.localName);
    }
    win.focus.element = { localName: "button" };
    assert.equal(isTyping(win), false);
  });

  test("7. no input state: goes by the focused element", () => {
    const win = safeguardWindow();
    Object.defineProperty(win.windowUtils, "IMEStatus", {
      get() {
        throw new Error("no IME");
      },
    });
    assert.equal(isTyping(win), false);
    win.focus.element = { localName: "input" };
    assert.equal(isTyping(win), true);
  });
});
