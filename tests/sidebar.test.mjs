// The hidden sidebar: window buttons and Zen's top buttons in the pop-out sidebar.

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { fakeDocument } from "./fakes/dom.mjs";
import sidebar, { relocate } from "../src/features/sidebar/index.mjs";

/** Zen's layout: titlebar > [tabs, top buttons]; window buttons in the toolbar. */
function zenWindow({ root = { "zen-compact-mode": "true" }, windowsStyle = false } = {}) {
  const doc = fakeDocument({ ids: ["titlebar", "nav-bar"] });
  for (const [name, value] of Object.entries(root)) doc.documentElement.setAttribute(name, value);
  const make = (id, parent) => {
    const el = doc.createElement("div");
    el.id = id;
    parent.append(el);
    return el;
  };
  const titlebar = doc.getElementById("titlebar");
  const tabs = make("tabbrowser-tabs", titlebar);
  const topButtons = make("zen-sidebar-top-buttons", titlebar);
  const buttons = make("window-buttons", doc.getElementById("nav-bar"));
  const listeners = [];
  const manager = {
    actualWindowButtons: buttons,
    isWindowsStyledButtons: windowsStyle,
    zenRan: 0,
    _updateEvent() {
      this.zenRan++;
      return "zen";
    },
  };
  const win = {
    document: doc,
    gZenVerticalTabsManager: manager,
    addEventListener: (type, fn) => listeners.push({ type, fn }),
    setTimeout: (fn) => fn(),
  };
  return {
    win,
    doc,
    root: doc.documentElement,
    titlebar,
    tabs,
    topButtons,
    buttons,
    manager,
    listeners,
  };
}

describe("the hidden sidebar", () => {
  test("compact mode: top buttons first in the sidebar, window buttons first in them", () => {
    const w = zenWindow();
    relocate(w.win);
    assert.deepEqual(w.titlebar.children, [w.topButtons, w.tabs]);
    assert.equal(w.topButtons.firstElementChild, w.buttons);
    assert.equal(w.root.getAttribute("arc-compact-sidebar"), "true");
    const toggle = w.doc.getElementById("almost-arc-sidebar-toggle");
    assert.equal(toggle.getAttribute("command"), "cmd_toggleCompactModeIgnoreHover");
    assert.equal(w.doc.getElementById("nav-bar").firstElementChild, toggle);
  });

  test("one toolbar button, however often Zen lays out", () => {
    const w = zenWindow();
    relocate(w.win);
    relocate(w.win);
    assert.equal(w.doc.all("toolbarbutton").length, 1);
  });

  test("left alone: sidebar shown, single toolbar, right side, Windows-style buttons", () => {
    for (const w of [
      zenWindow({ root: {} }),
      zenWindow({ root: { "zen-compact-mode": "true", "zen-single-toolbar": "true" } }),
      zenWindow({ root: { "zen-compact-mode": "true", "zen-right-side": "true" } }),
      zenWindow({ windowsStyle: true }),
    ]) {
      relocate(w.win);
      assert.deepEqual(w.titlebar.children, [w.tabs, w.topButtons]);
      assert.ok(!w.root.hasAttribute("arc-compact-sidebar"));
    }
  });

  test("leaving compact mode drops the layout", () => {
    const w = zenWindow();
    relocate(w.win);
    w.root.removeAttribute("zen-compact-mode");
    relocate(w.win);
    assert.ok(!w.root.hasAttribute("arc-compact-sidebar"));
  });

  test("runs after each of Zen's layout passes, and Zen's result stays", async () => {
    const w = zenWindow({ root: {} });
    await sidebar.start(w.win);
    w.root.setAttribute("zen-compact-mode", "true");
    assert.equal(w.manager._updateEvent(), "zen");
    assert.equal(w.manager.zenRan, 1);
    assert.equal(w.root.getAttribute("arc-compact-sidebar"), "true");
    assert.deepEqual(
      w.listeners.map((l) => l.type),
      ["ZenCompactMode:LayoutUpdate"],
    );
  });

  test("an error in ours never breaks Zen's layout", async () => {
    const w = zenWindow();
    await sidebar.start(w.win);
    w.doc.getElementById = () => {
      throw new Error("boom");
    };
    const error = console.error;
    console.error = () => {};
    try {
      assert.equal(w.manager._updateEvent(), "zen");
    } finally {
      console.error = error;
    }
  });
});
