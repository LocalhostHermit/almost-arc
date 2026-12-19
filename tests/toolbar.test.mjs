// The toolbar tint: the color math, reading a page's color from snapshots, and
// when it samples (only when a page loads; tab switches reuse the color).

import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { barStyle, paintedColor, toneOf, GLASS } from "../src/features/toolbar/color.mjs";
import { pageColor } from "../src/features/toolbar/page-color.mjs";
import toolbar from "../src/features/toolbar/index.mjs";

const STOP = 0x10;
const IS_WINDOW = 0x80000;
const SAME_DOCUMENT = 0x1;

/** n RGBA pixels of one color; alpha 0 = see-through. */
const pixels = (n, [r, g, b, a = 255]) => Array.from({ length: n }, () => [r, g, b, a]).flat();

describe("color math", () => {
  test("the most common opaque color wins, averaged within its bucket", () => {
    const data = [
      ...pixels(3, [200, 10, 10]),
      ...pixels(2, [10, 10, 200]),
      ...pixels(1, [0, 0, 0, 0]),
    ];
    assert.deepEqual(paintedColor(data), { r: 200, g: 10, b: 10 });
    assert.deepEqual(paintedColor([...pixels(1, [100, 0, 0]), ...pixels(1, [102, 0, 0])]), {
      r: 101,
      g: 0,
      b: 0,
    });
  });
  test("a mostly see-through block has no color", () => {
    assert.equal(paintedColor([...pixels(1, [9, 9, 9]), ...pixels(1, [0, 0, 0, 0])]), null);
  });
  test("light pages get dark text and icons, dark pages light ones", () => {
    assert.equal(toneOf({ r: 255, g: 255, b: 255 }), "light");
    assert.equal(toneOf({ r: 32, g: 32, b: 32 }), "dark");
    assert.equal(toneOf({ r: 0, g: 120, b: 215 }), "dark");
  });
  test("what the toolbar gets", () => {
    assert.deepEqual(barStyle({ r: 1, g: 2, b: 3 }), { background: "rgb(1 2 3)", tone: "dark" });
    assert.deepEqual(barStyle({ transparent: true }), { background: GLASS, tone: "theme" });
    assert.equal(barStyle(null), null);
  });
});

/** A browser showing a page. snapshots: what each snapshot returns, in order, as rows of pixels. */
function page({ spec = "https://example.com/", transparent = false } = {}) {
  return {
    currentURI: { spec },
    clientWidth: 1000,
    getAttribute: (name) => (name === "transparent" && transparent ? "true" : null),
  };
}
const block = (rows) => ({
  width: rows[0].length / 4,
  height: rows.length,
  rows: (y, h) => rows.slice(y, y + h).flat(),
});
const browserWin = ({ dark = false } = {}) => ({
  DOMRect: class {
    constructor(...args) {
      this.args = args;
    }
  },
  matchMedia: () => ({ matches: dark }),
  isBlankPageURL: (spec) => spec === "about:privatebrowsing",
});

describe("reading a page's color", () => {
  const take = (...blocks) => {
    const taken = [];
    const fn = async (_win, _wg, rect, scale) => {
      taken.push({ rect, scale });
      return blocks.shift();
    };
    fn.taken = taken;
    return fn;
  };
  const yes = () => true;

  test("transparent pages show the theme, without a snapshot", async () => {
    const snap = take();
    for (const browser of [
      page({ spec: "about:newtab" }),
      page({ transparent: true }),
      page({ spec: "about:privatebrowsing" }),
    ]) {
      assert.deepEqual(await pageColor(browserWin(), browser, {}, yes, snap), {
        transparent: true,
      });
    }
    assert.equal(snap.taken.length, 0);
  });
  test("the top edge's color, from a 4 px strip", async () => {
    const snap = take(block([pixels(4, [250, 240, 230])]));
    assert.deepEqual(await pageColor(browserWin(), page(), {}, yes, snap), {
      r: 250,
      g: 240,
      b: 230,
    });
    assert.deepEqual(snap.taken[0].rect.args, [0, 0, 1000, 4]);
  });
  test("a see-through top: the first painted band further down", async () => {
    const clear = pixels(4, [0, 0, 0, 0]);
    const snap = take(
      block([clear]),
      // 20 rows, read 35 % deep in bands of 2: rows 2-3 are the first painted band
      block([clear, clear, ...Array(2).fill(pixels(4, [20, 30, 40])), ...Array(16).fill(clear)]),
    );
    assert.deepEqual(await pageColor(browserWin(), page(), {}, yes, snap), { r: 20, g: 30, b: 40 });
    assert.equal(snap.taken[1].rect, null);
  });
  test("nothing painted near the top: the browser's page background", async () => {
    const clear = pixels(4, [0, 0, 0, 0]);
    const rows = Array.from({ length: 10 }, () => clear);
    let snap = take(block([clear]), block(rows));
    assert.deepEqual(await pageColor(browserWin({ dark: true }), page(), {}, yes, snap), {
      r: 32,
      g: 32,
      b: 32,
    });
    snap = take(block([clear]), block(rows));
    assert.deepEqual(await pageColor(browserWin(), page(), {}, yes, snap), {
      r: 255,
      g: 255,
      b: 255,
    });
  });
  test("gives up when the tab is no longer wanted", async () => {
    const snap = take(block([pixels(4, [1, 1, 1])]));
    assert.equal(await pageColor(browserWin(), page(), {}, () => false, snap), null);
  });
});

// ---- when it samples ----

let timers;
let drawn; // drawSnapshot calls
beforeEach(() => {
  timers = [];
  drawn = 0;
  globalThis.Ci = {
    nsIWebProgressListener: {
      STATE_STOP: STOP,
      STATE_IS_WINDOW: IS_WINDOW,
      LOCATION_CHANGE_SAME_DOCUMENT: SAME_DOCUMENT,
    },
  };
});

/** A tab whose page is one solid color; color null: snapshots fail. */
function tab(color) {
  const browser = page();
  browser.color = color;
  browser.browsingContext = {
    currentWindowGlobal: {
      drawSnapshot: async () => {
        drawn++;
        if (!browser.color) throw new Error("refused");
        return { width: 4, height: 2, color: browser.color, close() {} };
      },
    },
  };
  return browser;
}

function window(tabs) {
  const style = new Map();
  const attributes = new Map();
  const bar = {
    style: { setProperty: (k, v) => style.set(k, v), removeProperty: (k) => style.delete(k) },
    setAttribute: (k, v) => attributes.set(k, v),
    removeAttribute: (k) => attributes.delete(k),
  };
  const tabListeners = [];
  let progress;
  const win = {
    ...browserWin(),
    document: { getElementById: (id) => (id === "zen-appcontent-navbar-wrapper" ? bar : null) },
    OffscreenCanvas: class {
      constructor(width, height) {
        Object.assign(this, { width, height });
      }
      getContext() {
        let color;
        return {
          drawImage: (bitmap) => (color = bitmap.color),
          getImageData: (_x, _y, w, h) => ({ data: pixels(w * h, color) }),
        };
      }
    },
    setTimeout: (fn, ms) => timers.push({ fn, ms }),
    gBrowser: {
      selectedBrowser: tabs[0],
      tabContainer: { addEventListener: (_type, fn) => tabListeners.push(fn) },
      addTabsProgressListener: (listener) => (progress = listener),
    },
  };
  return {
    win,
    get color() {
      return style.get("--arc-bar-bg") ?? null;
    },
    get tone() {
      return attributes.get("arc-tone") ?? null;
    },
    select(browser) {
      win.gBrowser.selectedBrowser = browser;
      tabListeners.forEach((fn) => fn());
    },
    load(browser, { sameDocument = false } = {}) {
      const top = { isTopLevel: true };
      progress.onLocationChange(browser, top, null, null, sameDocument ? SAME_DOCUMENT : 0);
      progress.onStateChange(browser, top, null, STOP | IS_WINDOW);
    },
  };
}
const runTimers = async () => {
  const due = timers.splice(0);
  for (const { fn } of due) await fn();
  await new Promise((r) => setImmediate(r));
  return due.map((t) => t.ms);
};

describe("when it samples", () => {
  test("the current tab at startup", async () => {
    const red = tab([200, 0, 0]);
    const w = window([red]);
    toolbar.start(w.win);
    assert.deepEqual(await runTimers(), [500]);
    assert.equal(w.color, "rgb(200 0 0)");
    assert.equal(w.tone, "dark");
  });

  test("a page load: a sample every 500 ms from 150 ms while it settles, each one shows, the last one stays", async () => {
    const page1 = tab([255, 255, 255]);
    const w = window([page1]);
    toolbar.start(w.win);
    await runTimers();
    page1.color = [0, 0, 0]; // the page changes as it loads
    w.load(page1);
    assert.deepEqual(await runTimers(), [150, 650, 1150, 1650, 2150, 2650]);
    assert.equal(w.color, "rgb(0 0 0)");
  });

  test("never while you browse: no samples for #hash and app route changes", async () => {
    const page1 = tab([255, 255, 255]);
    const w = window([page1]);
    toolbar.start(w.win);
    await runTimers();
    w.load(page1, { sameDocument: true });
    assert.deepEqual(await runTimers(), []);
  });

  test("switching back to a tab reuses its color, without a snapshot", async () => {
    const red = tab([200, 0, 0]);
    const blue = tab([0, 0, 200]);
    const w = window([red, blue]);
    toolbar.start(w.win);
    await runTimers();
    w.select(blue);
    await runTimers(); // never sampled: sampled now
    assert.equal(w.color, "rgb(0 0 200)");
    const before = drawn;
    w.select(red);
    assert.equal(w.color, "rgb(200 0 0)");
    assert.deepEqual(timers, []);
    assert.equal(drawn, before);
  });

  test("a tab loading in the background gets its color ready", async () => {
    const red = tab([200, 0, 0]);
    const green = tab([0, 200, 0]);
    const w = window([red, green]);
    toolbar.start(w.win);
    await runTimers();
    w.load(green);
    await runTimers();
    assert.equal(w.color, "rgb(200 0 0)", "the selected tab's color stays");
    w.select(green);
    assert.equal(w.color, "rgb(0 200 0)");
  });

  test("a page that refuses snapshots keeps its last color", async () => {
    const page1 = tab([10, 20, 30]);
    const w = window([page1]);
    toolbar.start(w.win);
    await runTimers();
    page1.color = null;
    w.load(page1);
    await runTimers();
    assert.equal(w.color, "rgb(10 20 30)");
  });
});
