// The easel page, chrome://almostarc-easel/content/easel.html#<id>: the drawing
// tab. It only draws on a canvas: no web content, and no HTML from the saved
// file. startEasel gets the page's window; tests hand it a fake one.
//
// `e`, the easel, holds the page's state and is shared by the modules below.

import { COLORS, FONT, SIZES, clean, geometry, isText, lines } from "./items.mjs";
import { easelFile } from "./file.mjs";
import { applyStep } from "./history.mjs";
import { painter } from "./render.mjs";
import { textBox } from "./text-box.mjs";
import { pointer } from "./pointer.mjs";
import { toolbar } from "./toolbar.mjs";
import { keys } from "./keys.mjs";

const VALID_ID = /^[a-z0-9]{8,32}$/;
const SAVE_MS = 400;

export function startEasel(win) {
  const { document } = win;
  const $ = (id) => document.getElementById(id);

  const id = win.location.hash.slice(1);
  if (!VALID_ID.test(id)) {
    $("broken").hidden = false;
    $("bar").hidden = true;
    return;
  }
  const canvas = $("ink");
  const e = {
    win,
    document,
    $,
    canvas,
    ctx: canvas.getContext("2d"),
    nameEl: $("name"),
    editor: $("editor"),
    doc: { v: 2, name: "", items: [] },
    loaded: false,
    tool: "pen",
    color: COLORS[0],
    size: SIZES[1],
    view: { x: 0, y: 0 }, // how far you've scrolled the drawing
    current: null, // the line or shape being drawn
    erasing: null, // [[index, item]] removed by this eraser drag
    selected: new Set(), // select tool
    drag: null, // select tool: {kind: "move", last, dx, dy} or {kind: "box", from, to, base}
    editing: null, // the text box being typed in: {item, isNew, before}
    undoStack: [],
    redoStack: [],
  };
  const file = easelFile(win, id);

  // ---- measuring and colors ----
  e.cssVar = (name, fallback) =>
    win.getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;
  e.inkColor = (c) => (c === "ink" ? e.cssVar("--ink", "#1d1c1a") : c);
  e.textWidth = (s) => {
    e.ctx.font = `${s.f}px ${FONT}`;
    return Math.max(s.f * 0.3, ...lines(s).map((l) => e.ctx.measureText(l).width));
  };
  Object.assign(e, geometry(e.textWidth));
  e.topAt = (x, y) => {
    for (let i = e.doc.items.length - 1; i >= 0; i--)
      if (e.hit(e.doc.items[i], x, y, 6)) return e.doc.items[i];
    return null;
  };

  // ---- drawing ----
  const paint = painter(e);
  let frame = 0;
  e.draw = () => {
    // the size buttons show text sizes (A) for the text tool, a text box or selected text
    const textSizes =
      e.tool === "text" || !!e.editing || (e.selected.size > 0 && [...e.selected].every(isText));
    document.documentElement.dataset.sizes = textSizes ? "text" : "line";
    if (frame) return;
    frame = win.requestAnimationFrame(() => {
      frame = 0;
      paint();
    });
  };
  function resize() {
    const dpr = win.devicePixelRatio || 1;
    canvas.width = Math.round(win.innerWidth * dpr);
    canvas.height = Math.round(win.innerHeight * dpr);
    if (e.editing) e.placeEditor();
    e.draw();
  }

  // ---- saving ----
  let saveTimer = null;
  let stamp = null; // the file's lastModified when this page last read or wrote it
  let writing = false;
  e.save = () => {
    if (!e.loaded) return;
    win.clearTimeout(saveTimer);
    saveTimer = win.setTimeout(writeNow, SAVE_MS);
  };
  async function writeNow() {
    saveTimer = null;
    writing = true;
    try {
      await file.write(e.doc);
      stamp = await file.stamp();
    } catch (err) {
      win.console.error("[easel] save failed", err);
    } finally {
      writing = false;
    }
  }
  function show(doc) {
    e.doc = doc;
    e.nameEl.value = doc.name;
    showName();
    e.updateButtons();
    e.draw();
  }
  async function load() {
    stamp = await file.stamp();
    const data = await file.load();
    if (data) e.doc = clean(data);
    e.loaded = true;
    show(e.doc);
  }
  // With several Zen windows, each shows its own copy of this page (the window side, index.mjs):
  // a copy that's on screen picks up what another one saved, unless you're mid-change.
  let refreshing = false;
  const busy = () =>
    !e.loaded ||
    writing ||
    saveTimer ||
    e.editing ||
    e.current ||
    e.drag ||
    e.erasing ||
    document.activeElement === e.nameEl;
  async function refresh() {
    if (refreshing || busy()) return;
    refreshing = true;
    try {
      const now = await file.stamp();
      if (now === null || now === stamp) return;
      const data = await file.read();
      if (data === null || busy()) return; // mid-write elsewhere: next time
      stamp = now;
      e.undoStack.length = 0; // the steps were about the old drawing
      e.redoStack.length = 0;
      e.selected = new Set();
      show(clean(data));
    } finally {
      refreshing = false;
    }
  }

  // ---- history ----
  e.done = (step) => {
    e.undoStack.push(step);
    e.redoStack.length = 0;
    e.updateButtons();
    e.save();
  };
  function history(from, to, back) {
    e.finishEdit();
    const step = from.pop();
    if (!step) return;
    applyStep(e.doc, step, back);
    to.push(step);
    e.selected = new Set([...e.selected].filter((s) => e.doc.items.includes(s)));
    e.updateButtons();
    e.save();
    e.draw();
  }
  e.undo = () => history(e.undoStack, e.redoStack, true);
  e.redo = () => history(e.redoStack, e.undoStack, false);
  e.updateButtons = () => {
    $("undo").disabled = !e.undoStack.length;
    $("redo").disabled = !e.redoStack.length;
    $("clear").disabled = !e.doc.items.length;
  };
  // removes items as one step (eraser drag, Delete), keeping where each was
  e.removeItems = (list) => {
    const items = list
      .map((s) => [e.doc.items.indexOf(s), s])
      .filter(([i]) => i >= 0)
      .sort((a, b) => a[0] - b[0]);
    if (!items.length) return;
    for (const [, s] of items) e.doc.items.splice(e.doc.items.indexOf(s), 1);
    e.done({ t: "erase", items });
  };

  // ---- name ----
  function showName() {
    document.title = e.doc.name.trim() || "Untitled Easel";
  }
  e.nameEl.addEventListener("input", () => {
    e.doc.name = e.nameEl.value.slice(0, 200);
    showName();
    e.save();
  });
  e.nameEl.addEventListener("keydown", (ev) => {
    if (ev.key === "Enter" || ev.key === "Escape") e.nameEl.blur();
  });

  textBox(e);
  pointer(e);
  toolbar(e);
  keys(e);

  win.addEventListener("resize", resize);
  win.addEventListener("focus", refresh);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") refresh();
  });
  win.setInterval(() => {
    if (document.visibilityState === "visible") refresh();
  }, 1000);
  win.matchMedia?.("(prefers-color-scheme: dark)").addEventListener?.("change", e.draw);
  // a last save when the tab closes or reloads
  win.addEventListener("pagehide", () => {
    e.finishEdit();
    if (saveTimer) {
      win.clearTimeout(saveTimer);
      writeNow();
    }
  });

  e.setTool("pen");
  e.press("colors", "data-color", e.color);
  e.press("sizes", "data-size", e.size);
  e.updateButtons();
  resize();
  load();
}
