// The toolbar: tools, colors, sizes, undo, redo and clear. A color or size
// picked with something selected (or a text box open) restyles it.

import { TEXT_SIZES, isText } from "./items.mjs";

export function toolbar(e) {
  const { $ } = e;

  e.press = (group, attr, value) => {
    for (const b of $(group).querySelectorAll(`[${attr}]`)) {
      b.setAttribute("aria-pressed", String(b.getAttribute(attr) === String(value)));
    }
  };

  e.setTool = (t) => {
    if (t !== e.tool) e.finishEdit();
    e.tool = t;
    if (t !== "select") e.selected = new Set();
    e.document.documentElement.dataset.tool = t;
    e.press("tools", "data-tool", t);
    e.draw();
  };

  function restyle(change) {
    if (e.editing) {
      Object.assign(e.editing.item, change(e.editing.item));
      e.placeEditor();
      e.editor.focus();
      return true;
    }
    if (!e.selected.size) return false;
    const changes = [...e.selected]
      .map((s) => {
        const after = change(s);
        const before = Object.fromEntries(Object.keys(after).map((k) => [k, s[k]]));
        return [s, before, after];
      })
      .filter(([, b, a]) => JSON.stringify(b) !== JSON.stringify(a));
    if (changes.length) {
      for (const [s, , a] of changes) Object.assign(s, a);
      e.done({ t: "set", changes });
      e.draw();
    }
    return true;
  }

  // clicking the toolbar doesn't take the focus from a text box you're typing in
  $("bar").addEventListener("mousedown", (ev) => ev.preventDefault());
  $("tools").addEventListener("click", (ev) => {
    const b = ev.target.closest?.("[data-tool]");
    if (b) e.setTool(b.getAttribute("data-tool"));
  });
  $("colors").addEventListener("click", (ev) => {
    const b = ev.target.closest?.("[data-color]");
    if (!b) return;
    e.color = b.getAttribute("data-color");
    e.press("colors", "data-color", e.color);
    const color = e.color;
    if (!restyle(() => ({ c: color })) && (e.tool === "eraser" || e.tool === "select"))
      e.setTool("pen");
  });
  $("sizes").addEventListener("click", (ev) => {
    const b = ev.target.closest?.("[data-size]");
    if (!b) return;
    e.size = Number(b.getAttribute("data-size"));
    e.press("sizes", "data-size", e.size);
    const size = e.size;
    restyle((s) => (isText(s) ? { f: TEXT_SIZES[size] } : { w: size }));
  });
  $("undo").addEventListener("click", () => e.undo());
  $("redo").addEventListener("click", () => e.redo());
  $("clear").addEventListener("click", () => {
    e.finishEdit();
    if (!e.doc.items.length) return;
    const items = e.doc.items.slice();
    e.doc.items = [];
    e.selected = new Set();
    e.done({ t: "clear", items });
    e.draw();
  });
}
