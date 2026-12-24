// The PiP player's Arc controls. 1.3.6 had no tests for them; these cover what
// the code decides: where the buttons go, the skips, Minimize, and leaving
// Firefox's player alone when it isn't what we expect.

import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { install } from "./fakes/firefox.mjs";
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import layout, { CSS_URL, toSeconds } from "../src/features/pip-player/layout.mjs";

let fakes;
beforeEach(() => {
  fakes = install();
});

class El {
  constructor(tag) {
    this.tagName = tag;
    this.children = [];
    this.parentNode = null;
    this.id = "";
    this.className = "";
    this.textContent = "";
    this.attrs = new Map();
    this.listeners = new Map();
    this.events = [];
    this.classList = {
      add: (c) => {
        this.className = `${this.className} ${c}`.trim();
      },
    };
  }
  setAttribute(k, v) {
    this.attrs.set(k, v);
  }
  append(...kids) {
    for (const k of kids) {
      k.remove();
      k.parentNode = this;
      this.children.push(k);
    }
  }
  prepend(k) {
    k.remove();
    k.parentNode = this;
    this.children.unshift(k);
  }
  remove() {
    if (!this.parentNode) return;
    this.parentNode.children.splice(this.parentNode.children.indexOf(this), 1);
    this.parentNode = null;
  }
  all() {
    return this.children.flatMap((c) => [c, ...c.all()]);
  }
  addEventListener(type, fn) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]);
  }
  dispatchEvent(event) {
    this.events.push(event);
  }
  click() {
    this.clicked = true;
  }
  fire(type) {
    for (const fn of this.listeners.get(type) ?? []) fn({ type, stopPropagation() {} });
  }
}

/** Firefox's player: #controls > [.center-controls > playpause, seeks, bottom > scrubber, timestamp, unpip, close]. */
function player({ timestamp = "1:00 / 10:00", missing = null } = {}) {
  const root = new El("html");
  const make = (tag, id, parent, className = "") => {
    const el = new El(tag);
    el.id = id;
    el.className = className;
    parent.append(el);
    return el;
  };
  const controls = make("div", "controls", root);
  const center = make("div", "", controls, "center-controls");
  make("button", "seekBackward", center);
  make("button", "playpause", center);
  make("button", "seekForward", center);
  const bottom = make("div", "controls-bottom", controls);
  const scrubber = make("input", "scrubber", bottom);
  scrubber.value = 0;
  make("span", "timestamp", bottom).textContent = timestamp;
  make("button", "unpip", controls);
  make("button", "close", controls);
  if (missing)
    root
      .all()
      .find((e) => e.id === missing)
      .remove();
  const sheets = [];
  const win = {
    document: {
      getElementById: (id) => root.all().find((e) => e.id === id) ?? null,
      querySelector: (sel) =>
        root.all().find((e) => e.className.split(" ").includes(sel.slice(1))) ?? null,
      createElementNS: (_ns, tag) => new El(tag),
    },
    windowUtils: {
      AUTHOR_SHEET: 2,
      loadSheetUsingURIString: (uri, type) => sheets.push([uri, type]),
    },
    Event: class {
      constructor(type, init) {
        Object.assign(this, { type, ...init });
      }
    },
    MouseEvent: class {
      constructor(type, init) {
        Object.assign(this, { type, ...init });
      }
    },
  };
  globalThis.ChromeUtils = {
    importESModule: () => ({
      PictureInPicture: {
        weakWinToBrowser: new Map([[win, { currentURI: { host: "www.youtube.com" } }]]),
      },
    }),
  };
  const byId = win.document.getElementById;
  return { win, root, controls, center, scrubber, sheets, byId };
}

describe("PiP layout", () => {
  test("top bar: Back to Tab, the domain, Minimize, Close; skips around play/pause", () => {
    const p = player();
    layout.start(p.win);
    const top = p.byId("arc-pip-top");
    assert.equal(p.controls.children[0], top);
    assert.deepEqual(
      top.children.map((e) => e.id),
      ["unpip", "arc-pip-host", "arc-pip-min", "close"],
    );
    assert.equal(p.byId("arc-pip-host").textContent, "www.youtube.com");
    assert.deepEqual(
      p.center.children.map((e) => e.id),
      ["arc-seek-back", "seekBackward", "playpause", "seekForward", "arc-seek-fwd"],
    );
    assert.equal(p.controls.children.at(-1), p.center, "center moved to the end, above the rest");
    assert.equal(p.sheets.length, 1);
    assert.equal(p.sheets[0][0], CSS_URL.href, "layout.css");
    assert.equal(p.sheets[0][1], 2, "an author sheet (the player's CSP blocks <style>)");
  });

  test("the stylesheet and every icon are files next to the module", () => {
    const p = player();
    layout.start(p.win);
    assert.ok(fs.existsSync(fileURLToPath(CSS_URL)));
    const icons = p.root.all().filter((e) => e.className === "arc-icon");
    assert.equal(icons.length, 5, "Back to Tab, Minimize, Close, two skips");
    for (const img of icons) {
      assert.match(img.src, /\/icons\/[\w-]+\.svg$/);
      assert.ok(fs.existsSync(fileURLToPath(img.src)), img.src);
    }
  });

  test("skips are 15 s, by the timestamp", () => {
    const p = player({ timestamp: "1:00 / 10:00" });
    layout.start(p.win);
    p.byId("arc-seek-fwd").fire("click");
    assert.equal(p.scrubber.value, 75 / 600);
    assert.deepEqual(
      p.scrubber.events.map((e) => e.type),
      ["input", "change"],
    );
    p.byId("arc-seek-back").fire("click");
    assert.equal(p.scrubber.value, 45 / 600);
  });

  test("skips stop at the ends", () => {
    const p = player({ timestamp: "0:05 / 1:00" });
    layout.start(p.win);
    p.byId("arc-seek-back").fire("click");
    assert.equal(p.scrubber.value, 0);
  });

  test("no timestamp (a live stream): Firefox's own skip", () => {
    const p = player({ timestamp: "" });
    layout.start(p.win);
    p.byId("arc-seek-fwd").fire("click");
    assert.ok(p.byId("seekForward").clicked);
  });

  test("Minimize is Firefox's Shift+Close", () => {
    const p = player();
    layout.start(p.win);
    p.byId("arc-pip-min").fire("click");
    const [event] = p.byId("close").events;
    assert.equal(event.type, "click");
    assert.equal(event.shiftKey, true);
  });

  test("times: h:mm:ss", () => {
    assert.equal(toSeconds(" 1:02:03 "), 3723);
    assert.equal(toSeconds("0:59"), 59);
  });

  test("a player that isn't what we expect is left alone", () => {
    for (const missing of ["unpip", "close", "scrubber", "controls"]) {
      const p = player({ missing });
      layout.start(p.win);
      assert.equal(p.byId("arc-pip-top"), null, missing);
      assert.equal(p.sheets.length, 0);
    }
  });

  test("pref off: Firefox's player", () => {
    fakes.Services.prefs.setBoolPref("almost-arc.pip-layout", false);
    const p = player();
    layout.start(p.win);
    assert.equal(p.byId("arc-pip-top"), null);
  });
});
