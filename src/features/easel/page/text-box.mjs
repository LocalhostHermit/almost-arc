// Text boxes: while you type, a textarea sits over the canvas; otherwise the
// canvas draws the text.

import { FONT, LINE, lines } from "./items.mjs";

export function textBox(e) {
  const { editor } = e;

  e.placeEditor = () => {
    const s = e.editing.item;
    editor.style.left = `${s.x + e.view.x}px`;
    editor.style.top = `${s.y + e.view.y}px`;
    editor.style.font = `${s.f}px/${LINE} ${FONT}`;
    editor.style.color = e.inkColor(s.c);
    editor.style.width = `${Math.ceil(e.textWidth(s) + s.f)}px`;
    editor.style.height = `${Math.ceil(lines(s).length * s.f * LINE)}px`;
  };

  e.startEdit = (item, isNew) => {
    e.finishEdit();
    e.selected = new Set();
    e.editing = { item, isNew, before: { v: item.v, c: item.c, f: item.f } };
    editor.value = item.v;
    editor.hidden = false;
    e.placeEditor();
    editor.focus();
    e.win.setTimeout(() => {
      if (e.editing?.item === item) editor.focus();
    }, 0);
    e.draw();
  };

  e.finishEdit = () => {
    if (!e.editing) return;
    const { item, isNew, before } = e.editing;
    e.editing = null;
    editor.hidden = true;
    item.v = item.v.replace(/\s+$/, "");
    const empty = !item.v.trim();
    if (isNew) {
      if (!empty) {
        e.doc.items.push(item);
        e.done({ t: "add", s: item });
      }
    } else if (empty) {
      Object.assign(item, before); // so undo brings the text back
      e.removeItems([item]);
    } else {
      const after = { v: item.v, c: item.c, f: item.f };
      if (JSON.stringify(after) !== JSON.stringify(before))
        e.done({ t: "set", changes: [[item, before, after]] });
    }
    e.draw();
  };

  editor.addEventListener("input", () => {
    if (!e.editing) return;
    e.editing.item.v = editor.value.slice(0, 5000);
    e.placeEditor();
  });
  editor.addEventListener("keydown", (ev) => {
    if (ev.key === "Escape" || (ev.key === "Enter" && (ev.metaKey || ev.ctrlKey))) {
      ev.preventDefault();
      e.finishEdit();
    }
  });
  editor.addEventListener("blur", () => e.finishEdit());
}
