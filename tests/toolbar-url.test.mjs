// The URL pill and the buttons moved out of the URL bar.

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { fakeDocument } from "./fakes/dom.mjs";
import urlPill, { displayText, splitUrl, freeWidth } from "../src/features/toolbar/url-pill.mjs";
import urlButtons, { placeButtons } from "../src/features/toolbar/url-buttons.mjs";

/**
 * A browser window with Zen's toolbar:
 * nav-bar > [back, target > [urlbar-container > urlbar > [copy, site], extension]].
 */
function zenWindow({ url = "https://github.com/zen-browser" } = {}) {
  const doc = fakeDocument({ ids: ["nav-bar", "Browser:OpenLocation", "cmd_zenCopyCurrentURL"] });
  const el = (id, parent) => {
    const node = doc.createElement("div");
    node.id = id;
    parent.append(node);
    return node;
  };
  const navbar = doc.getElementById("nav-bar");
  const back = el("back-button", navbar);
  const target = el("nav-bar-customization-target", navbar);
  const container = el("urlbar-container", target);
  const urlbar = el("urlbar", container);
  const copy = el("zen-copy-url-button", urlbar);
  const site = el("zen-site-data-icon-button", urlbar);
  const extension = el("extension-button", target);

  const opened = { count: 0 };
  doc.getElementById("Browser:OpenLocation").doCommand = () => opened.count++;

  const timers = [];
  const frames = [];
  const tabListeners = [];
  const observers = [];
  let progress;
  const selected = { focused: 0, focus: () => selected.focused++ };
  const calls = [];
  const win = {
    document: doc,
    isBlankPageURL: (spec) => spec === "about:privatebrowsing",
    getComputedStyle: () => ({ font: "500 13px system-ui" }),
    requestAnimationFrame: (fn) => frames.push(fn),
    setTimeout: (fn, ms) => timers.push({ fn, ms }),
    clearTimeout: () => {},
    addEventListener: () => {},
    ResizeObserver: class {
      observe() {}
    },
    MutationObserver: class {
      constructor(fn) {
        observers.push(fn);
      }
      observe() {}
    },
    gURLBar: Object.assign(urlbar, {
      inputField: { placeholder: "Search or enter address" },
      _trimValue: (spec) => spec.replace(/^https:\/\//, ""),
      handleRevert: () => calls.push("revert"),
      view: { close: () => calls.push("close") },
    }),
    gBrowser: {
      currentURI: { spec: url, displaySpec: url },
      selectedBrowser: selected,
      tabContainer: { addEventListener: (_type, fn) => tabListeners.push(fn) },
      addTabsProgressListener: (listener) => (progress = listener),
    },
  };
  return {
    win,
    doc,
    navbar,
    back,
    target,
    container,
    urlbar,
    copy,
    site,
    extension,
    opened,
    calls,
    selected,
    timers,
    observers,
    pill: () => doc.getElementById("arc-url-pill"),
    group: () => doc.getElementById("arc-url-group"),
    shown: () => {
      const pill = doc.getElementById("arc-url-pill");
      const [host, path] = pill.children[0].children;
      return { host: host.textContent, path: path.textContent };
    },
    go(spec) {
      win.gBrowser.currentURI = { spec, displaySpec: spec };
      progress.onLocationChange(selected);
    },
    selectTab: () => tabListeners.forEach((fn) => fn()),
    frame: () => frames.splice(0).forEach((fn) => fn()),
    runTimers: () => timers.splice(0).forEach(({ fn }) => fn()),
  };
}

describe("the URL pill's text", () => {
  test("host and path, split so the path can be dimmed", () => {
    assert.deepEqual(splitUrl("github.com/zen-browser?tab=1"), {
      host: "github.com",
      path: "/zen-browser?tab=1",
    });
    assert.deepEqual(splitUrl("example.com"), { host: "example.com", path: "" });
  });
  test("Zen's own trimming; nothing on blank pages", () => {
    assert.equal(displayText(zenWindow().win), "github.com/zen-browser");
    for (const url of ["about:newtab", "about:blank", "about:privatebrowsing"]) {
      assert.equal(displayText(zenWindow({ url }).win), "");
    }
  });
});

describe("the URL pill", () => {
  test("[copy][pill] in a group inside the URL bar's container", async () => {
    const w = zenWindow();
    await urlButtons.start(w.win);
    await urlPill.start(w.win);
    assert.equal(w.group().parentNode, w.container);
    assert.deepEqual(w.group().children, [w.copy, w.pill()]);
    assert.equal(w.doc.documentElement.getAttribute("arc-url-pill"), "true");
    assert.deepEqual(w.shown(), { host: "github.com", path: "/zen-browser" });
    assert.equal(w.pill().title, "https://github.com/zen-browser");
    assert.equal(w.pill().style.font, "500 13px system-ui");
  });

  test("the copy button joins the pill whichever starts first", async () => {
    const w = zenWindow();
    await urlPill.start(w.win);
    await urlButtons.start(w.win);
    assert.deepEqual(w.group().children, [w.copy, w.pill()]);
  });

  test("blank pages show the placeholder, dimmed", async () => {
    const w = zenWindow({ url: "about:newtab" });
    await urlPill.start(w.win);
    assert.deepEqual(w.shown(), { host: "Search or enter address", path: "" });
    assert.ok(w.pill().hasAttribute("empty"));
  });

  test("follows the selected tab's page, and tab switches", async () => {
    const w = zenWindow();
    await urlPill.start(w.win);
    w.go("https://example.com/a");
    assert.deepEqual(w.shown(), { host: "example.com", path: "/a" });
    w.win.gBrowser.currentURI = { spec: "https://zen-browser.app/" };
    w.selectTab();
    assert.deepEqual(w.shown(), { host: "zen-browser.app", path: "/" });
    assert.ok(!w.pill().hasAttribute("empty"));
  });

  test("a click opens the floating address bar; the pill itself doesn't change", async () => {
    const w = zenWindow();
    await urlPill.start(w.win);
    const before = w.shown();
    const event = w.pill().dispatch("mousedown", { button: 0, stopPropagation() {} });
    assert.equal(w.opened.count, 1);
    assert.ok(event.defaultPrevented, "no focus or text selection in the pill");
    assert.deepEqual(w.shown(), before);
  });

  test("a click while the floating bar is open closes it", async () => {
    const w = zenWindow();
    await urlPill.start(w.win);
    w.urlbar.setAttribute("zen-floating-urlbar", "true");
    w.pill().dispatch("mousedown", { button: 0, stopPropagation() {} });
    assert.deepEqual(w.calls, ["revert", "close"]);
    assert.equal(w.selected.focused, 1);
    assert.equal(w.opened.count, 0);
  });

  test("right and middle clicks do nothing", async () => {
    const w = zenWindow();
    await urlPill.start(w.win);
    w.pill().dispatch("mousedown", { button: 2, stopPropagation() {} });
    w.pill().dispatch("mousedown", { button: 1, stopPropagation() {} });
    assert.equal(w.opened.count, 0);
  });
});

describe("the pill's width", () => {
  const bar = { left: 0, right: 1000 };
  test("twice the room on its narrower side, less a gap on each side", () => {
    // center 500; left buttons end at 100, right ones start at 800: 300 is the narrower side
    assert.equal(freeWidth(bar, [{ left: 0, right: 100 }], [{ left: 800, right: 1000 }]), 580);
    assert.equal(freeWidth(bar, [], []), 980);
  });
  test("never below 60 px", () => {
    assert.equal(freeWidth(bar, [{ left: 0, right: 490 }], []), 60);
  });
  test("measured from the buttons around the URL bar, hidden ones skipped", async () => {
    const w = zenWindow();
    w.navbar.rect = { left: 0, right: 1000, width: 1000 };
    w.back.rect = { left: 0, right: 100, width: 100 };
    w.extension.rect = { left: 900, right: 940, width: 40 };
    w.site.rect = { left: 0, right: 0, width: 0 }; // hidden
    await urlButtons.start(w.win);
    await urlPill.start(w.win);
    w.frame();
    // narrower side: 500 - 100 = 400 → 800 - 20
    assert.equal(w.group().style.getPropertyValue("--arc-url-avail"), "780px");
  });
});

describe("the buttons moved out of the URL bar", () => {
  test("copy left of the URL bar, site settings at the right end", async () => {
    const w = zenWindow();
    await urlButtons.start(w.win);
    assert.deepEqual(w.target.children, [w.copy, w.container, w.extension, w.site]);
    for (const button of [w.copy, w.site]) {
      assert.equal(button.getAttribute("skipintoolbarset"), "true");
      assert.equal(button.getAttribute("arc-moved"), "true");
    }
  });

  test("put back after the toolbar is rebuilt", async () => {
    const w = zenWindow();
    await urlButtons.start(w.win);
    w.target.append(w.extension); // CustomizableUI re-adds an item after the site button
    w.observers.forEach((fn) => fn());
    w.runTimers();
    assert.equal(w.target.lastElementChild, w.site);
  });

  test("copying shows a checkmark for 1.5 s", async () => {
    const w = zenWindow();
    await urlButtons.start(w.win);
    w.doc.getElementById("cmd_zenCopyCurrentURL").dispatch("command");
    assert.equal(w.copy.getAttribute("arc-copied"), "true");
    assert.deepEqual(
      w.timers.map((t) => t.ms),
      [1500],
    );
    w.runTimers();
    assert.ok(!w.copy.hasAttribute("arc-copied"));
  });

  test("nothing to place until Zen's buttons exist", () => {
    const w = zenWindow();
    w.copy.remove();
    assert.equal(placeButtons(w.win), false);
  });
});
