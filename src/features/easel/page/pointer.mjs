// The pointer on the canvas: drawing, erasing, the select tool, placing text
// boxes, and two-finger scrolling.

import { LINE, SHAPES, TEXT_SIZES, isShape, isText, rect, shapeTo, shift } from "./items.mjs";

export function pointer(e) {
  const { canvas } = e;
  const at = (ev) => [
    Math.round((ev.clientX - e.view.x) * 10) / 10,
    Math.round((ev.clientY - e.view.y) * 10) / 10,
  ];

  // removes whole lines and text boxes it touches
  function eraseAt(x, y) {
    const items = e.doc.items;
    for (let i = items.length - 1; i >= 0; i--) {
      const s = items[i];
      if (!e.hit(s, x, y, 8)) continue;
      // index among the items as they were before this drag
      let original = i;
      for (const [k] of [...e.erasing].sort((a, b) => a[0] - b[0])) if (k <= original) original++;
      e.erasing.push([original, s]);
      items.splice(i, 1);
      e.draw();
    }
  }

  function placeText(q) {
    const wasEditing = !!e.editing;
    e.finishEdit();
    const t = e.topAt(...q);
    if (t && isText(t)) {
      e.startEdit(t, false);
      return;
    }
    if (wasEditing) return; // a click away from a text box just ends it
    const f = TEXT_SIZES[e.size];
    e.startEdit(
      {
        k: "text",
        c: e.color,
        f,
        x: q[0],
        y: Math.round((q[1] - (f * LINE) / 2) * 10) / 10,
        v: "",
      },
      true,
    );
  }

  function selectAt(q, shiftKey) {
    const t = e.topAt(...q);
    if (t && shiftKey) {
      if (e.selected.has(t)) e.selected.delete(t);
      else e.selected.add(t);
    } else if (t) {
      if (!e.selected.has(t)) e.selected = new Set([t]);
      e.drag = { kind: "move", last: q, dx: 0, dy: 0 };
    } else {
      const base = shiftKey ? new Set(e.selected) : new Set();
      e.drag = { kind: "box", from: q, to: q, base };
      e.selected = new Set(base);
    }
    e.draw();
  }

  // keep the text field focused when you click the canvas (the click itself ends the edit)
  canvas.addEventListener("mousedown", (ev) => ev.preventDefault());
  canvas.addEventListener("pointerdown", (ev) => {
    if (ev.button !== 0 || !e.loaded) return;
    const q = at(ev);
    if (e.tool === "text") return placeText(q);
    e.finishEdit();
    canvas.setPointerCapture?.(ev.pointerId);
    if (e.tool === "select") {
      selectAt(q, ev.shiftKey);
    } else if (e.tool === "eraser") {
      e.erasing = [];
      eraseAt(...q);
    } else if (SHAPES.includes(e.tool)) {
      e.current = { k: e.tool, c: e.color, w: e.size, x0: q[0], y0: q[1], x1: q[0], y1: q[1] };
    } else {
      e.current = { c: e.color, w: e.size, p: [q] };
      e.draw();
    }
  });

  canvas.addEventListener("pointermove", (ev) => {
    if (!e.current && !e.erasing && !e.drag) return;
    const events = ev.getCoalescedEvents?.() || [ev];
    for (const one of events.length ? events : [ev]) {
      const q = at(one);
      const { drag, current } = e;
      if (drag?.kind === "move") {
        const dx = q[0] - drag.last[0],
          dy = q[1] - drag.last[1];
        for (const s of e.selected) shift(s, dx, dy);
        drag.dx += dx;
        drag.dy += dy;
        drag.last = q;
      } else if (drag?.kind === "box") {
        drag.to = q;
        const r = rect(drag.from, q);
        e.selected = new Set([...drag.base, ...e.doc.items.filter((s) => e.inBox(s, r))]);
      } else if (e.erasing) {
        eraseAt(...q);
      } else if (current && isShape(current)) {
        shapeTo(current, q, one.shiftKey);
      } else if (current) {
        const last = current.p[current.p.length - 1];
        if (Math.hypot(q[0] - last[0], q[1] - last[1]) >= 1) current.p.push(q);
      }
    }
    e.draw();
  });

  function finish() {
    const { current } = e;
    if (
      current &&
      isShape(current) &&
      Math.abs(current.x1 - current.x0) < 3 &&
      Math.abs(current.y1 - current.y0) < 3
    ) {
      e.current = null; // a click, not a drag: no shape
    } else if (current) {
      e.current = null;
      e.doc.items.push(current);
      e.done({ t: "add", s: current });
    } else if (e.erasing) {
      const items = e.erasing;
      e.erasing = null;
      if (items.length) e.done({ t: "erase", items });
    } else if (e.drag) {
      const d = e.drag;
      e.drag = null;
      const dx = Math.round(d.dx * 10) / 10,
        dy = Math.round(d.dy * 10) / 10;
      if (d.kind === "move" && (dx || dy))
        e.done({ t: "move", list: [...e.selected], dx: d.dx, dy: d.dy });
    }
    e.draw();
  }
  canvas.addEventListener("pointerup", finish);
  canvas.addEventListener("pointercancel", finish);

  // double-click a text box with the select tool: edit it
  canvas.addEventListener("dblclick", (ev) => {
    if (e.tool !== "select") return;
    const t = e.topAt(...at(ev));
    if (t && isText(t)) e.startEdit(t, false);
  });

  // two-finger scroll moves the drawing
  canvas.addEventListener(
    "wheel",
    (ev) => {
      ev.preventDefault();
      const k = ev.deltaMode === 1 ? 16 : 1;
      e.view = { x: e.view.x - ev.deltaX * k, y: e.view.y - ev.deltaY * k };
      if (e.editing) e.placeEditor();
      e.draw();
    },
    { passive: false },
  );
}
