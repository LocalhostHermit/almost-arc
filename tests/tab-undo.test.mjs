// Cmd+Z for tab changes, and every safeguard around it (AGENTS.md hard constraint 2).
// Ported from 1.3.6's tests/tabUndo.test.mjs: same cases, same expectations.

import { test, describe, beforeEach, afterEach, mock } from "node:test";
import assert from "node:assert/strict";
import { install } from "./fakes/firefox.mjs";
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
beforeEach(() => {
  fakes = install();
  fakes.IOUtils.files.set(SESSION, "session");
  globalThis.Ci = { nsIDOMWindowUtils: { IME_STATUS_DISABLED: 0 } };
  mock.timers.enable({ apis: ["setTimeout", "Date"], now: 1_000_000 });
});
afterEach(() => {
  mock.timers.reset();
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
