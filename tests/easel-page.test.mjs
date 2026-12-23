// The easel page (page/easel.mjs), started on a fake page window. Ported from
// part 2 of 1.3.6's tests/easel.test.mjs: same cases, same expectations.

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { startEasel } from "../src/features/easel/page/easel.mjs";

const settle = () => new Promise((r) => setImmediate(r));

// a page file, with runs of whitespace as one space (Prettier formats them)
const pageFile = (name) =>
  fs
    .readFileSync(new URL(`../src/features/easel/page/${name}`, import.meta.url), "utf8")
    .replace(/\s+/g, " ");

const ID = "abcdef0123456789";
const FILE = `/prof/almost-arc-easels/${ID}.json`;

/** opts: hash, saved (file contents), unreadable (file exists but can't be parsed) */
async function openPage(opts = {}) {
  const o = { hash: `#${ID}`, ...opts };
  const disk = new Map();
  const mtime = new Map();
  let clock = 1000;
  if (o.saved) {
    disk.set(FILE, JSON.parse(JSON.stringify(o.saved)));
    mtime.set(FILE, clock);
  }
  const io = { reads: 0, moves: [], writes: 0 };
  const IOUtils = {
    async exists(p) {
      return disk.has(p) || (o.unreadable && p === FILE);
    },
    async readJSON(p) {
      io.reads++;
      if (o.unreadable) throw new Error("bad JSON");
      return JSON.parse(JSON.stringify(disk.get(p)));
    },
    async writeJSON(p, data) {
      io.writes++;
      disk.set(p, JSON.parse(JSON.stringify(data)));
      mtime.set(p, ++clock);
    },
    async stat(p) {
      if (!disk.has(p)) throw new Error("NotFound");
      return { lastModified: mtime.get(p) };
    },
    async makeDirectory() {},
    async move(a, b) {
      io.moves.push([a, b]);
    },
  };
  // canvas: records text drawn; text is 0.5 x font size wide per character
  const drawn = { texts: [] };
  const ctx2d = new Proxy(
    {
      font: "10px x",
      measureText(t) {
        return { width: t.length * parseFloat(this.font) * 0.5 };
      },
      fillText(t, x, y) {
        drawn.texts.push([t, x, y]);
      },
      clearRect() {
        drawn.texts = [];
      },
    },
    { get: (t, k) => (k in t ? t[k] : () => {}), set: (t, k, v) => ((t[k] = v), true) },
  );
  let focused = null;
  const el = (id) => {
    const listeners = {};
    return {
      id,
      hidden: id === "editor",
      disabled: false,
      value: "",
      width: 0,
      height: 0,
      attrs: {},
      style: {},
      addEventListener: (t, fn) => (listeners[t] = fn),
      listeners,
      setAttribute(k, v) {
        this.attrs[k] = v;
      },
      getAttribute(k) {
        return this.attrs[k] ?? null;
      },
      querySelectorAll: () => [],
      setPointerCapture() {},
      focus() {
        focused = this;
      },
      blur() {
        if (focused === this) {
          focused = null;
          listeners.blur?.();
        }
      },
      getContext: () => ctx2d,
    };
  };
  const els = Object.fromEntries(
    [
      "ink",
      "name",
      "editor",
      "broken",
      "bar",
      "tools",
      "colors",
      "sizes",
      "undo",
      "redo",
      "clear",
    ].map((i) => [i, el(i)]),
  );
  const docListeners = {};
  const document = {
    title: "Untitled Easel",
    visibilityState: "visible",
    get activeElement() {
      return focused;
    },
    documentElement: { dataset: {} },
    getElementById: (id) => els[id] || null,
    addEventListener: (t, fn) => (docListeners[t] = fn),
  };
  let timers = [],
    frames = [],
    intervals = [];
  const win = {
    innerWidth: 800,
    innerHeight: 600,
    devicePixelRatio: 2,
    addEventListener() {},
    matchMedia: () => ({ addEventListener() {} }),
    document,
    IOUtils,
    location: { hash: o.hash },
    navigator: { platform: "MacIntel" },
    PathUtils: { profileDir: "/prof", join: (...a) => a.join("/") },
    getComputedStyle: () => ({ getPropertyValue: () => "#111" }),
    requestAnimationFrame: (fn) => (frames.push(fn), frames.length),
    setTimeout: (fn) => (timers.push(fn), timers.length),
    clearTimeout: () => {
      timers = timers.filter((f) => f.keep);
    },
    setInterval: (fn) => (intervals.push(fn), intervals.length),
    console: { error() {} },
  };
  startEasel(win);
  await settle();
  await settle();
  frames.splice(0).forEach((f) => f());

  const ink = els.ink.listeners;
  const pointer = (type, [x, y], shiftKey = false) =>
    ink[type]?.({
      button: 0,
      pointerId: 1,
      clientX: x,
      clientY: y,
      shiftKey,
      getCoalescedEvents: () => [],
    });
  const click = (group, attr, value) =>
    els[group].listeners.click({
      target: { closest: (sel) => (sel === `[${attr}]` ? { getAttribute: () => value } : null) },
    });
  const p = {
    els,
    io,
    disk,
    document,
    drawn,
    get focused() {
      return focused;
    },
    /** Another window's copy of this easel saves this. */
    elsewhere(data) {
      disk.set(FILE, JSON.parse(JSON.stringify(data)));
      mtime.set(FILE, ++clock);
    },
    /** A second passes (the page checks the file while on screen). */
    async second() {
      intervals.forEach((f) => f());
      await settle();
      await settle();
    },
    /** Let the save happen. */
    async saved() {
      timers.splice(0).forEach((f) => f());
      await settle();
      await settle();
      return disk.get(FILE);
    },
    /** The canvas as it is now. */
    render() {
      frames.splice(0).forEach((f) => f());
      return drawn;
    },
    stroke(...pts) {
      pointer("pointerdown", pts[0]);
      for (const q of pts.slice(1)) pointer("pointermove", q);
      pointer("pointerup", pts.at(-1));
    },
    shiftClick(q) {
      pointer("pointerdown", q, true);
      pointer("pointerup", q, true);
    },
    shiftStroke(...pts) {
      pointer("pointerdown", pts[0], true);
      for (const q of pts.slice(1)) pointer("pointermove", q, true);
      pointer("pointerup", pts.at(-1), true);
    },
    dblclick([x, y]) {
      ink.dblclick({ clientX: x, clientY: y });
    },
    tool: (t) => click("tools", "data-tool", t),
    color: (c) => click("colors", "data-color", c),
    size: (s) => click("sizes", "data-size", String(s)),
    key(key, { shift = false, mod = true, target = null } = {}) {
      const e = {
        key,
        metaKey: mod,
        ctrlKey: false,
        altKey: false,
        shiftKey: shift,
        target,
        taken: false,
        preventDefault() {
          this.taken = true;
        },
        stopPropagation() {
          this.stopped = true;
        },
      };
      docListeners.keydown(e);
      return e;
    },
    typeName(v) {
      els.name.value = v;
      els.name.listeners.input();
    },
    /** Type into the open text box (replacing what's in it). */
    type(v) {
      els.editor.value = v;
      els.editor.listeners.input();
    },
    editorKey(key, mod = false) {
      els.editor.listeners.keydown({ key, metaKey: mod, ctrlKey: false, preventDefault() {} });
    },
  };
  return p;
}

const firsts = (data) => data.items.map((s) => (s.k === "text" ? s.v : s.k ? s.k : s.p[0]));

describe("easel page: drawing and saving", () => {
  test("a line you draw is saved with its color and size", async () => {
    const p = await openPage();
    p.stroke([10, 10], [20, 12], [40, 20]);
    const data = await p.saved();
    assert.equal(data.items.length, 1);
    assert.deepEqual(data.items[0], {
      c: "ink",
      w: 5,
      p: [
        [10, 10],
        [20, 12],
        [40, 20],
      ],
    });
  });

  test("color and size buttons change the next line", async () => {
    const p = await openPage();
    p.color("#0090ff");
    p.size(10);
    p.stroke([0, 0], [5, 5]);
    const s = (await p.saved()).items[0];
    assert.equal(s.c, "#0090ff");
    assert.equal(s.w, 10);
  });

  test("a click without moving is a dot", async () => {
    const p = await openPage();
    p.stroke([30, 30]);
    assert.deepEqual((await p.saved()).items[0].p, [[30, 30]]);
  });

  test("the name you type becomes the tab title and is saved", async () => {
    const p = await openPage();
    p.typeName("Trip ideas");
    assert.equal(p.document.title, "Trip ideas");
    assert.equal((await p.saved()).name, "Trip ideas");
    p.typeName("  ");
    assert.equal(p.document.title, "Untitled Easel");
  });

  test("reopening the tab (or restarting Zen) brings the drawing and name back", async () => {
    const saved = {
      v: 2,
      name: "Plans",
      items: [
        {
          c: "#e5484d",
          w: 2,
          p: [
            [1, 2],
            [3, 4],
          ],
        },
        { k: "text", c: "ink", f: 24, x: 5, y: 6, v: "hello" },
      ],
    };
    const p = await openPage({ saved });
    assert.equal(p.document.title, "Plans");
    assert.equal(p.els.name.value, "Plans");
    assert.deepEqual(
      p.render().texts.map((t) => t[0]),
      ["hello"],
    );
    p.stroke([50, 50], [60, 60]);
    assert.deepEqual(firsts(await p.saved()), [[1, 2], "hello", [50, 50]]);
  });

  test('an easel saved by 1.2.5 (lines only, as "strokes") still opens', async () => {
    const p = await openPage({
      saved: {
        v: 1,
        name: "Old",
        strokes: [
          {
            c: "ink",
            w: 5,
            p: [
              [1, 1],
              [2, 2],
            ],
          },
        ],
      },
    });
    p.stroke([9, 9]);
    const data = await p.saved();
    assert.equal(data.v, 2);
    assert.deepEqual(firsts(data), [
      [1, 1],
      [9, 9],
    ]);
    assert.equal(data.strokes, undefined);
  });

  test("anything odd in the saved file is dropped, the rest kept", async () => {
    const saved = {
      name: 42,
      items: [
        { c: "url(javascript:1)", w: 2, p: [[1, 1]] },
        { c: "ink", w: "big", p: [[1, 1]] },
        { c: "ink", w: 999, p: [[1, 1], "x", [2, 2]] },
        null,
        { k: "text", c: "ink", f: 24, x: 1, y: 1, v: "   " },
        { k: "text", c: "ink", f: 500, x: 1, y: 1, v: "big" },
        { k: "text", c: "ink", f: 24, x: "1", y: 1, v: "bad x" },
      ],
    };
    const p = await openPage({ saved });
    p.stroke([9, 9]);
    const data = await p.saved();
    assert.equal(data.name, "");
    assert.deepEqual(data.items[0], {
      c: "ink",
      w: 40,
      p: [
        [1, 1],
        [2, 2],
      ],
    });
    assert.deepEqual(data.items[1], { k: "text", c: "ink", f: 120, x: 1, y: 1, v: "big" });
    assert.equal(data.items.length, 3);
  });

  test("a file that can't be read is set aside, never overwritten", async () => {
    const p = await openPage({ unreadable: true });
    assert.equal(p.io.moves.length, 1);
    assert.equal(p.io.moves[0][0], FILE);
    assert.match(p.io.moves[0][1], /\.json\.broken-\d+$/);
  });

  test("a broken address (not an easel id) reads and writes nothing", async () => {
    const p = await openPage({ hash: "#../../prefs" });
    assert.equal(p.els.broken.hidden, false);
    assert.equal(p.els.bar.hidden, true);
    assert.equal(p.io.reads + p.io.writes, 0);
  });
});

describe("easel page: undo, eraser, clear", () => {
  test("Cmd+Z undoes the last line, Cmd+Shift+Z redoes it", async () => {
    const p = await openPage();
    p.stroke([1, 1], [9, 9]);
    p.stroke([20, 20], [30, 30]);
    const e = p.key("z");
    assert.ok(e.taken && e.stopped, "Cmd+Z is the easel's, not Zen's");
    assert.deepEqual(firsts(await p.saved()), [[1, 1]]);
    p.key("z", { shift: true });
    assert.deepEqual(firsts(await p.saved()), [
      [1, 1],
      [20, 20],
    ]);
  });

  test("after a click outside the easel (data-keys=browser), its keys are Zen's", async () => {
    const p = await openPage();
    p.stroke([1, 1], [9, 9]);
    p.document.documentElement.dataset.keys = "browser";
    for (const [k, mod] of [
      ["z", true],
      ["a", true],
      ["Backspace", false],
    ]) {
      assert.equal(p.key(k, { mod }).taken, false, k);
    }
    assert.equal((await p.saved()).items.length, 1);
    p.document.documentElement.dataset.keys = "easel";
    p.key("z");
    assert.equal((await p.saved()).items.length, 0);
  });

  test("Cmd+Z while typing the name is left to the text box", async () => {
    const p = await openPage();
    p.stroke([1, 1], [9, 9]);
    const e = p.key("z", { target: p.els.name });
    assert.equal(e.taken, false);
    assert.equal((await p.saved()).items.length, 1);
  });

  test("the eraser removes the lines it touches; Cmd+Z puts them back in place", async () => {
    const p = await openPage();
    p.stroke([0, 0], [100, 0]); // A
    p.stroke([0, 50], [100, 50]); // B
    p.stroke([0, 100], [100, 100]); // C
    p.tool("eraser");
    p.stroke([50, -5], [50, 5], [52, 60], [55, 98], [50, 102]); // through A, B and C in one drag
    assert.equal((await p.saved()).items.length, 0);
    p.key("z");
    assert.deepEqual(firsts(await p.saved()), [
      [0, 0],
      [0, 50],
      [0, 100],
    ]);
  });

  test("erasing the first and last of three in one drag, then undo: same order", async () => {
    const p = await openPage();
    p.stroke([0, 0], [100, 0]); // A
    p.stroke([200, 50], [300, 50]); // B, out of the way
    p.stroke([0, 100], [100, 100]); // C
    p.tool("eraser");
    p.stroke([50, 0], [50, 50], [50, 100]);
    assert.deepEqual(firsts(await p.saved()), [[200, 50]]);
    p.key("z");
    assert.deepEqual(firsts(await p.saved()), [
      [0, 0],
      [200, 50],
      [0, 100],
    ]);
  });

  test("Clear empties the easel and Cmd+Z brings everything back", async () => {
    const p = await openPage();
    p.stroke([1, 1], [2, 2]);
    p.stroke([5, 5], [6, 6]);
    p.els.clear.listeners.click();
    assert.equal((await p.saved()).items.length, 0);
    p.key("z");
    assert.equal((await p.saved()).items.length, 2);
  });

  test("picking a color switches back from the eraser to the pen", async () => {
    const p = await openPage();
    p.tool("eraser");
    p.color("#30a46c");
    p.stroke([1, 1], [5, 5]);
    assert.equal((await p.saved()).items[0].c, "#30a46c");
  });
});

describe("easel page: text boxes", () => {
  // font size for the size buttons: thin 16, medium 24, thick 40; text is 12 px per character at 24
  test("click with the text tool, type, click away: a text box in the color and size picked", async () => {
    const p = await openPage();
    p.tool("text");
    p.color("#e5484d");
    p.stroke([100, 100]);
    assert.equal(p.els.editor.hidden, false);
    assert.equal(p.focused, p.els.editor);
    p.type("Groceries\nmilk");
    p.stroke([400, 400]); // click away: ends it, doesn't start another
    assert.equal(p.els.editor.hidden, true);
    const data = await p.saved();
    assert.equal(data.items.length, 1);
    assert.deepEqual(data.items[0], {
      k: "text",
      c: "#e5484d",
      f: 24,
      x: 100,
      y: 85,
      v: "Groceries\nmilk",
    });
    assert.deepEqual(
      p.render().texts.map((t) => t[0]),
      ["Groceries", "milk"],
    );
  });

  test("the text field sits where the text will be drawn and grows as you type", async () => {
    const p = await openPage();
    p.tool("text");
    p.stroke([100, 100]);
    p.type("abcd");
    const st = p.els.editor.style;
    assert.equal(st.left, "100px");
    assert.equal(st.top, "85px");
    assert.equal(st.width, `${4 * 12 + 24}px`);
    p.type("abcd\nefgh");
    assert.equal(st.height, `${2 * 30}px`);
  });

  test("an empty text box leaves nothing behind (and nothing to undo)", async () => {
    const p = await openPage();
    p.tool("text");
    p.stroke([100, 100]);
    p.editorKey("Escape");
    assert.equal(p.els.editor.hidden, true);
    assert.equal(await p.saved(), undefined);
    assert.equal(p.els.undo.disabled, true);
  });

  test("clicking a text box with the text tool edits it; Cmd+Z undoes the edit", async () => {
    const p = await openPage({
      saved: {
        v: 2,
        name: "",
        items: [{ k: "text", c: "ink", f: 24, x: 100, y: 100, v: "hello" }],
      },
    });
    p.tool("text");
    p.stroke([110, 110]);
    assert.equal(p.els.editor.value, "hello");
    assert.deepEqual(p.render().texts, [], "the field shows it while you type");
    p.type("hello world");
    p.editorKey("Enter", true); // Cmd+Enter ends it
    assert.equal((await p.saved()).items[0].v, "hello world");
    assert.equal((await p.saved()).items.length, 1);
    p.key("z");
    assert.equal((await p.saved()).items[0].v, "hello");
  });

  test("emptying a text box removes it; Cmd+Z brings it back", async () => {
    const p = await openPage({
      saved: {
        v: 2,
        name: "",
        items: [{ k: "text", c: "ink", f: 24, x: 100, y: 100, v: "hello" }],
      },
    });
    p.tool("text");
    p.stroke([110, 110]);
    p.type("");
    p.editorKey("Escape");
    assert.equal((await p.saved()).items.length, 0);
    p.key("z");
    assert.deepEqual(firsts(await p.saved()), ["hello"]);
  });

  test("keys while typing in a text box are the text box's", async () => {
    const p = await openPage();
    p.stroke([1, 1], [9, 9]);
    p.tool("text");
    p.stroke([100, 100]);
    for (const [k, mod] of [
      ["z", true],
      ["a", true],
      ["Backspace", false],
    ]) {
      assert.equal(p.key(k, { mod, target: p.els.editor }).taken, false, k);
    }
  });

  test("picking a color while typing recolors the text box", async () => {
    const p = await openPage();
    p.tool("text");
    p.stroke([100, 100]);
    p.type("hi");
    p.color("#0090ff");
    assert.equal(p.focused, p.els.editor, "still typing");
    p.editorKey("Escape");
    assert.equal((await p.saved()).items[0].c, "#0090ff");
  });

  test("the eraser removes text boxes too", async () => {
    const p = await openPage({
      saved: {
        v: 2,
        name: "",
        items: [{ k: "text", c: "ink", f: 24, x: 100, y: 100, v: "hello" }],
      },
    });
    p.tool("eraser");
    p.stroke([120, 110]);
    assert.equal((await p.saved()).items.length, 0);
  });
});

describe("easel page: selecting", () => {
  const three = {
    v: 2,
    name: "",
    items: [
      {
        c: "ink",
        w: 5,
        p: [
          [0, 0],
          [50, 0],
        ],
      }, // A
      {
        c: "ink",
        w: 5,
        p: [
          [300, 300],
          [350, 300],
        ],
      }, // B
      { k: "text", c: "ink", f: 24, x: 100, y: 100, v: "hello" }, // C: 100..160 x 100..130
    ],
  };

  test("drag a box: what's in it is selected; drag a selected thing: it all moves; Cmd+Z moves it back", async () => {
    const p = await openPage({ saved: three });
    p.tool("select");
    p.stroke([-10, -10], [200, 200]); // around A and C, not B
    p.stroke([110, 110], [130, 150]); // grab C, move 20 right, 40 down
    let data = await p.saved();
    assert.deepEqual(data.items[0].p, [
      [20, 40],
      [70, 40],
    ]);
    assert.deepEqual([data.items[2].x, data.items[2].y], [120, 140]);
    assert.deepEqual(
      data.items[1].p,
      [
        [300, 300],
        [350, 300],
      ],
      "B stays",
    );
    p.key("z");
    data = await p.saved();
    assert.deepEqual(data.items[0].p, [
      [0, 0],
      [50, 0],
    ]);
    assert.deepEqual([data.items[2].x, data.items[2].y], [100, 100]);
  });

  test("click one thing: only it moves", async () => {
    const p = await openPage({ saved: three });
    p.tool("select");
    p.stroke([325, 300], [325, 310]);
    const data = await p.saved();
    assert.deepEqual(data.items[1].p, [
      [300, 310],
      [350, 310],
    ]);
    assert.deepEqual(data.items[0].p, [
      [0, 0],
      [50, 0],
    ]);
  });

  test("Delete removes the selection; Cmd+Z puts it back in place", async () => {
    const p = await openPage({ saved: three });
    p.tool("select");
    p.stroke([-10, -10], [200, 200]);
    assert.ok(p.key("Backspace", { mod: false }).taken);
    assert.deepEqual(firsts(await p.saved()), [[300, 300]]);
    p.key("z");
    assert.deepEqual(firsts(await p.saved()), [[0, 0], [300, 300], "hello"]);
  });

  test("shift-click adds to the selection and takes away from it", async () => {
    const p = await openPage({ saved: three });
    p.tool("select");
    p.stroke([25, 0]); // A
    p.shiftClick([325, 300]); // + B
    p.shiftClick([25, 0]); // - A
    p.key("Delete", { mod: false });
    assert.deepEqual(firsts(await p.saved()), [[0, 0], "hello"]);
  });

  test("Cmd+A selects everything; a color then recolors all of it (one Cmd+Z)", async () => {
    const p = await openPage({ saved: three });
    p.key("a");
    p.color("#8e4ec6");
    assert.deepEqual(
      (await p.saved()).items.map((s) => s.c),
      ["#8e4ec6", "#8e4ec6", "#8e4ec6"],
    );
    p.key("z");
    assert.deepEqual(
      (await p.saved()).items.map((s) => s.c),
      ["ink", "ink", "ink"],
    );
  });

  test("a size with lines and text selected: thicker lines, bigger text", async () => {
    const p = await openPage({ saved: three });
    p.key("a");
    p.size(10);
    const data = await p.saved();
    assert.deepEqual([data.items[0].w, data.items[2].f], [10, 40]);
  });

  test("double-click a text box with the select tool to edit it", async () => {
    const p = await openPage({ saved: three });
    p.tool("select");
    p.dblclick([110, 110]);
    assert.equal(p.els.editor.hidden, false);
    assert.equal(p.els.editor.value, "hello");
  });

  test("a click on empty space or Escape drops the selection", async () => {
    const p = await openPage({ saved: three });
    p.key("a");
    assert.ok(p.key("Escape", { mod: false }).taken);
    assert.equal(p.key("Backspace", { mod: false }).taken, false, "nothing selected any more");
    p.key("a");
    p.stroke([600, 500]);
    assert.equal(p.key("Backspace", { mod: false }).taken, false);
  });

  test("a click on a thing without moving it isn't a step to undo", async () => {
    const p = await openPage({ saved: three });
    p.tool("select");
    p.stroke([25, 0]);
    assert.equal(p.els.undo.disabled, true);
  });
});

describe("easel page: shapes", () => {
  test("drag with the rectangle, ellipse or arrow tool: that shape, from where you started to where you let go", async () => {
    const p = await openPage();
    p.color("#0090ff");
    for (const [t, from, to] of [
      ["rect", [10, 10], [110, 60]],
      ["ellipse", [200, 200], [150, 120]],
      ["arrow", [0, 300], [80, 250]],
    ]) {
      p.tool(t);
      p.stroke(from, [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2], to);
    }
    assert.deepEqual((await p.saved()).items, [
      { k: "rect", c: "#0090ff", w: 5, x0: 10, y0: 10, x1: 110, y1: 60 },
      { k: "ellipse", c: "#0090ff", w: 5, x0: 200, y0: 200, x1: 150, y1: 120 },
      { k: "arrow", c: "#0090ff", w: 5, x0: 0, y0: 300, x1: 80, y1: 250 },
    ]);
  });

  test("Shift: a square, a circle, an arrow at 45 degrees", async () => {
    const p = await openPage();
    p.tool("rect");
    p.shiftStroke([0, 0], [100, -40]);
    p.tool("ellipse");
    p.shiftStroke([0, 0], [-30, 70]);
    p.tool("arrow");
    p.shiftStroke([0, 0], [100, 90]);
    const [r, e, a] = (await p.saved()).items;
    assert.deepEqual([r.x1, r.y1], [100, -100]);
    assert.deepEqual([e.x1, e.y1], [-70, 70]);
    assert.ok(Math.abs(a.x1 - a.y1) < 0.2 && a.x1 > 90, `${a.x1}, ${a.y1}`);
  });

  test("a click without dragging makes no shape", async () => {
    const p = await openPage();
    p.tool("rect");
    p.stroke([50, 50], [51, 51]);
    assert.equal(await p.saved(), undefined);
    assert.equal(p.els.undo.disabled, true);
  });

  const box = {
    v: 2,
    name: "",
    items: [
      { k: "rect", c: "ink", w: 5, x0: 100, y0: 100, x1: 200, y1: 200 },
      { k: "arrow", c: "ink", w: 5, x0: 300, y0: 300, x1: 400, y1: 300 },
      { k: "ellipse", c: "ink", w: 5, x0: 500, y0: 100, x1: 600, y1: 160 },
    ],
  };

  test("select, move, restyle and delete shapes like anything else", async () => {
    const p = await openPage({ saved: box });
    p.tool("select");
    p.stroke([100, 150], [110, 160]); // grab the rectangle by its left edge
    let data = await p.saved();
    assert.deepEqual(
      [data.items[0].x0, data.items[0].y0, data.items[0].x1, data.items[0].y1],
      [110, 110, 210, 210],
    );
    p.size(10);
    assert.equal((await p.saved()).items[0].w, 10);
    p.key("Backspace", { mod: false });
    assert.deepEqual(firsts(await p.saved()), ["arrow", "ellipse"]);
  });

  test("a shape is picked by its outline, not its empty middle", async () => {
    const p = await openPage({ saved: box });
    p.tool("select");
    p.stroke([150, 150], [160, 160]); // middle of the rectangle: a selection box, nothing moves
    assert.equal(p.els.undo.disabled, true);
    p.stroke([550, 100], [550, 110]); // top of the ellipse
    assert.equal((await p.saved()).items[2].y0, 110);
    p.stroke([395, 295], [395, 305]); // the arrowhead
    assert.equal((await p.saved()).items[1].y0, 310);
  });

  test("a selection box over part of a shape picks it", async () => {
    const p = await openPage({ saved: box });
    p.tool("select");
    p.stroke([190, 190], [250, 250]);
    p.key("Delete", { mod: false });
    assert.deepEqual(firsts(await p.saved()), ["arrow", "ellipse"]);
  });

  test("the eraser removes a shape it touches; Cmd+Z brings it back", async () => {
    const p = await openPage({ saved: box });
    p.tool("eraser");
    p.stroke([350, 290], [350, 310]);
    assert.deepEqual(firsts(await p.saved()), ["rect", "ellipse"]);
    p.key("z");
    assert.deepEqual(firsts(await p.saved()), ["rect", "arrow", "ellipse"]);
  });

  test("a shape in the saved file with a bad number is dropped", async () => {
    const p = await openPage({
      saved: {
        v: 2,
        name: "",
        items: [
          { k: "rect", c: "ink", w: 5, x0: 1, y0: 1, x1: "2", y1: 2 },
          { k: "star", c: "ink", w: 5, x0: 1, y0: 1, x1: 2, y1: 2 },
          box.items[0],
        ],
      },
    });
    p.stroke([9, 9]);
    assert.deepEqual(firsts(await p.saved()), ["rect", [9, 9]]);
  });
});

describe("easel page: the same easel in several windows", () => {
  const line = {
    c: "ink",
    w: 5,
    p: [
      [1, 1],
      [9, 9],
    ],
  };

  test("a copy on screen picks up what another window's copy saved", async () => {
    const p = await openPage({ saved: { v: 2, name: "", items: [] } });
    p.stroke([10, 10], [20, 20]);
    await p.saved();
    p.elsewhere({ v: 2, name: "From window 2", items: [line, line] });
    await p.second();
    assert.equal(p.els.name.value, "From window 2");
    p.key("z"); // its undo steps were about the old drawing
    assert.equal((await p.saved()).items.length, 2);
    assert.equal(p.els.undo.disabled, true);
  });

  test("its own saves aren't taken for someone else's", async () => {
    const p = await openPage();
    p.stroke([10, 10], [20, 20]);
    await p.saved();
    const reads = p.io.reads;
    await p.second();
    assert.equal(p.io.reads, reads);
    p.key("z");
    assert.equal((await p.saved()).items.length, 0, "undo still works");
  });

  test("not while you're in the middle of something: typing a text box, or a change not yet saved", async () => {
    const p = await openPage();
    p.tool("text");
    p.shiftClick([50, 50]);
    p.type("hi");
    p.elsewhere({ v: 2, name: "", items: [line] });
    await p.second();
    assert.equal(p.focused?.id, "editor");
    p.editorKey("Escape");
    assert.deepEqual(firsts(await p.saved()), ["hi"], "yours is saved over it");
  });

  test("a copy that isn't on screen doesn't check", async () => {
    const p = await openPage();
    p.document.visibilityState = "hidden";
    p.elsewhere({ v: 2, name: "x", items: [line] });
    const reads = p.io.reads;
    await p.second();
    assert.equal(p.io.reads, reads);
  });
});

describe("easel page: size buttons", () => {
  // Owner, 2026-11-19: with text, the sizes show "A"s, not dots
  const sizes = (p) => p.render() && p.document.documentElement.dataset.sizes;
  test("dots for lines and shapes, A's for the text tool, a text box being typed, or selected text", async () => {
    const p = await openPage({
      saved: {
        v: 2,
        name: "",
        items: [
          {
            c: "ink",
            w: 5,
            p: [
              [0, 0],
              [50, 0],
            ],
          },
          { k: "text", c: "ink", f: 24, x: 100, y: 100, v: "hello" },
        ],
      },
    });
    assert.equal(sizes(p), "line");
    p.tool("text");
    assert.equal(sizes(p), "text");
    p.tool("select");
    p.stroke([110, 110]); // the text
    assert.equal(sizes(p), "text");
    p.key("a"); // text and a line
    assert.equal(sizes(p), "line");
    p.dblclick([110, 110]);
    assert.equal(sizes(p), "text");
    p.editorKey("Escape");
    p.tool("rect");
    assert.equal(sizes(p), "line");
  });

  test("each size button has a dot and an A; the page CSS shows one", async () => {
    const html = pageFile("easel.html"),
      css = pageFile("easel.css");
    assert.equal(
      (html.match(/<span class="dot"><\/span> ?<span class="a">A<\/span>/g) || []).length,
      3,
    );
    assert.match(css, /:root\[data-sizes="text"\] \[data-size\] \.dot \{ display: none; \}/);
    assert.match(css, /:root\[data-sizes="text"\] \[data-size\] \.a \{ display: block; \}/);
  });
});

describe("easel page: its files", () => {
  test("the page has no inline styles or scripts (its CSP allows chrome: files only)", () => {
    const html = pageFile("easel.html");
    assert.match(
      html,
      /default-src 'none'; script-src chrome:; style-src chrome:; img-src chrome:/,
    );
    assert.doesNotMatch(html, /style=|<style|<script>|<svg/);
    assert.match(html, /<script type="module" src="main.mjs"><\/script>/);
  });

  test("every file the page refers to is there", () => {
    const html = pageFile("easel.html"),
      css = pageFile("easel.css");
    const refs = [
      ...[...html.matchAll(/(?:href|src)="([^"]+)"/g)].map((m) => m[1]),
      ...[...css.matchAll(/url\(([^)]+)\)/g)].map((m) => m[1]),
    ];
    assert.ok(refs.length >= 13, refs.join(" "));
    for (const ref of refs) assert.ok(pageFile(ref), ref);
  });

  test("a tool's icon rule matches only its button, not :root[data-tool] (the current tool)", () => {
    const css = pageFile("easel.css");
    const rules = [...css.matchAll(/(\S*)\[data-tool="\w+"\] \.icon \{/g)];
    assert.equal(rules.length, 7);
    for (const [rule, scope] of rules) assert.equal(scope, "button", rule);
  });

  test("every tool, color and size button has its icon or swatch in the CSS", () => {
    const html = pageFile("easel.html"),
      css = pageFile("easel.css");
    for (const [, t] of html.matchAll(/data-tool="(\w+)"/g))
      assert.ok(css.includes(`[data-tool="${t}"] .icon { mask-image: url(icons/${t}.svg); }`), t);
    for (const [, c] of html.matchAll(/data-color="(#\w+)"/g))
      assert.ok(css.includes(`[data-color="${c}"] { --c: ${c}; }`), c);
    for (const [, n] of html.matchAll(/data-size="(\d+)"/g))
      assert.ok(css.includes(`[data-size="${n}"] .dot`), n);
  });
});
