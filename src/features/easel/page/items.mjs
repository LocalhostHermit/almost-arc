// What a drawing is made of, and the geometry on it. No page or canvas here:
// a text box's width comes from the caller, which measures it on the canvas.
//
// Items, bottom to top: lines {c, w, p: [[x, y]…]}, text boxes
// {k: "text", c, f, x, y, v}, shapes {k: "rect" | "ellipse" | "arrow", c, w, x0, y0, x1, y1}.

export const COLORS = ["ink", "#e5484d", "#f76b15", "#ffc53d", "#30a46c", "#0090ff", "#8e4ec6"];
export const SIZES = [2, 5, 10];
export const TEXT_SIZES = { 2: 16, 5: 24, 10: 40 }; // font size (px) for each size button
export const LINE = 1.25; // text line height
export const FONT = '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif';
export const SHAPES = ["rect", "ellipse", "arrow"];

export const isText = (s) => s.k === "text";
export const isShape = (s) => SHAPES.includes(s.k);
export const lines = (s) => s.v.split("\n");

const num = (v) => typeof v === "number" && Number.isFinite(v);
const clamp = (v, lo, hi) => Math.min(Math.max(v, lo), hi);

/** A saved file's contents, keeping only well-formed items. */
export function clean(data) {
  const out = { v: 2, name: "", items: [] };
  if (typeof data?.name === "string") out.name = data.name.slice(0, 200);
  // v1 files (lines only) called the list "strokes"
  const list = Array.isArray(data?.items)
    ? data.items
    : Array.isArray(data?.strokes)
      ? data.strokes
      : [];
  for (const s of list) {
    if (!COLORS.includes(s?.c)) continue;
    if (SHAPES.includes(s.k)) {
      if (!num(s.w) || ![s.x0, s.y0, s.x1, s.y1].every(num)) continue;
      out.items.push({
        k: s.k,
        c: s.c,
        w: clamp(s.w, 1, 40),
        x0: s.x0,
        y0: s.y0,
        x1: s.x1,
        y1: s.y1,
      });
      continue;
    }
    if (s.k === "text") {
      if (typeof s.v !== "string" || !s.v.trim() || !num(s.x) || !num(s.y) || !num(s.f)) continue;
      out.items.push({
        k: "text",
        c: s.c,
        f: clamp(s.f, 8, 120),
        x: s.x,
        y: s.y,
        v: s.v.slice(0, 5000),
      });
      continue;
    }
    if (!num(s.w) || !Array.isArray(s.p)) continue;
    const p = s.p
      .filter((q) => Array.isArray(q) && num(q[0]) && num(q[1]))
      .map((q) => [q[0], q[1]]);
    if (p.length) out.items.push({ c: s.c, w: clamp(s.w, 1, 40), p });
  }
  return out;
}

// the arrowhead: two short lines back from the tip
const headLen = (s) => Math.max(10, s.w * 3);
export function headLines(s) {
  const a = Math.atan2(s.y1 - s.y0, s.x1 - s.x0),
    L = headLen(s),
    tip = [s.x1, s.y1];
  return [-0.5, 0.5].map((d) => [tip, [s.x1 - L * Math.cos(a + d), s.y1 - L * Math.sin(a + d)]]);
}

function distToSegment(px, py, a, b) {
  const dx = b[0] - a[0],
    dy = b[1] - a[1];
  const len = dx * dx + dy * dy;
  const t = len ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / len)) : 0;
  return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy));
}

export function shift(s, dx, dy) {
  if (isShape(s)) {
    s.x0 += dx;
    s.x1 += dx;
    s.y0 += dy;
    s.y1 += dy;
  } else if (isText(s)) {
    s.x += dx;
    s.y += dy;
  } else
    for (const q of s.p) {
      q[0] += dx;
      q[1] += dy;
    }
}

export function rect(a, b) {
  return {
    x0: Math.min(a[0], b[0]),
    y0: Math.min(a[1], b[1]),
    x1: Math.max(a[0], b[0]),
    y1: Math.max(a[1], b[1]),
  };
}

/** Shift: a square, a circle, or an arrow at a multiple of 45 degrees. */
export function shapeTo(s, [x, y], constrain) {
  const dx = x - s.x0,
    dy = y - s.y0;
  if (constrain && s.k === "arrow") {
    const a = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4),
      len = Math.hypot(dx, dy);
    x = s.x0 + len * Math.cos(a);
    y = s.y0 + len * Math.sin(a);
  } else if (constrain) {
    const m = Math.max(Math.abs(dx), Math.abs(dy));
    x = s.x0 + (dx < 0 ? -m : m);
    y = s.y0 + (dy < 0 ? -m : m);
  }
  s.x1 = Math.round(x * 10) / 10;
  s.y1 = Math.round(y * 10) / 10;
}

/** Bounding boxes and hit tests; textWidth(s) measures a text box. */
export function geometry(textWidth) {
  function bbox(s) {
    if (isShape(s)) {
      const r = s.w / 2 + (s.k === "arrow" ? headLen(s) : 0);
      return {
        x0: Math.min(s.x0, s.x1) - r,
        y0: Math.min(s.y0, s.y1) - r,
        x1: Math.max(s.x0, s.x1) + r,
        y1: Math.max(s.y0, s.y1) + r,
      };
    }
    if (isText(s))
      return { x0: s.x, y0: s.y, x1: s.x + textWidth(s), y1: s.y + lines(s).length * s.f * LINE };
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (const [x, y] of s.p) {
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
    const r = s.w / 2;
    return { x0: x0 - r, y0: y0 - r, x1: x1 + r, y1: y1 + r };
  }

  function hit(s, x, y, r) {
    if (isShape(s)) {
      // on the outline (or the arrow), not inside
      const R = r + s.w / 2;
      const x0 = Math.min(s.x0, s.x1),
        x1 = Math.max(s.x0, s.x1),
        y0 = Math.min(s.y0, s.y1),
        y1 = Math.max(s.y0, s.y1);
      if (s.k === "arrow") {
        return [
          [
            [s.x0, s.y0],
            [s.x1, s.y1],
          ],
          ...headLines(s),
        ].some(([a, b]) => distToSegment(x, y, a, b) <= R);
      }
      const rx = (x1 - x0) / 2,
        ry = (y1 - y0) / 2;
      if (s.k === "ellipse" && rx > 1 && ry > 1) {
        const d = Math.hypot((x - x0 - rx) / rx, (y - y0 - ry) / ry);
        return Math.abs(d - 1) * Math.min(rx, ry) <= R;
      }
      const c = [
        [x0, y0],
        [x1, y0],
        [x1, y1],
        [x0, y1],
      ];
      return c.some((a, i) => distToSegment(x, y, a, c[(i + 1) % 4]) <= R);
    }
    if (isText(s)) {
      const b = bbox(s);
      return x >= b.x0 - r && x <= b.x1 + r && y >= b.y0 - r && y <= b.y1 + r;
    }
    const p = s.p;
    for (let j = 0; j < p.length; j++) {
      if (distToSegment(x, y, p[j], p[Math.min(j + 1, p.length - 1)]) <= r + s.w / 2) return true;
    }
    return false;
  }

  /** Whether the select tool's box r touches s. */
  function inBox(s, r) {
    if (isText(s) || isShape(s)) {
      const b = bbox(s);
      return b.x0 <= r.x1 && b.x1 >= r.x0 && b.y0 <= r.y1 && b.y1 >= r.y0;
    }
    return s.p.some(([x, y]) => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1);
  }

  return { bbox, hit, inBox };
}
