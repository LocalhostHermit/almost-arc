// Undo steps: {t: "add", s}, {t: "erase", items: [[index, item]]}, {t: "clear", items},
// {t: "move", list, dx, dy}, {t: "set", changes: [[item, before, after]]}.

import { shift } from "./items.mjs";

/** Does a step on the drawing, or with back, undoes it. */
export function applyStep(doc, step, back) {
  if (step.t === "add") {
    if (back) doc.items.splice(doc.items.lastIndexOf(step.s), 1);
    else doc.items.push(step.s);
  } else if (step.t === "erase") {
    if (back)
      for (const [i, s] of [...step.items].sort((a, b) => a[0] - b[0])) doc.items.splice(i, 0, s);
    else for (const [, s] of step.items) doc.items.splice(doc.items.indexOf(s), 1);
  } else if (step.t === "clear") {
    doc.items = back ? step.items.slice() : [];
  } else if (step.t === "move") {
    for (const s of step.list) shift(s, back ? -step.dx : step.dx, back ? -step.dy : step.dy);
  } else if (step.t === "set") {
    for (const [s, before, after] of step.changes) Object.assign(s, back ? before : after);
  }
}
