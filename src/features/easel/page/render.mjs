// Painting the canvas: the items, the one being drawn, the selection and the
// select tool's box.

import { FONT, LINE, headLines, isShape, isText, lines, rect } from "./items.mjs";

/** Returns paint(), which paints the whole canvas as the easel is now. */
export function painter(e) {
  const { ctx, canvas } = e;

  function strokePath(s) {
    const { view } = e;
    const p = s.p;
    ctx.beginPath();
    ctx.lineWidth = s.w;
    ctx.strokeStyle = ctx.fillStyle = e.inkColor(s.c);
    if (p.length === 1) {
      ctx.arc(p[0][0] + view.x, p[0][1] + view.y, s.w / 2, 0, Math.PI * 2);
      ctx.fill();
      return;
    }
    ctx.moveTo(p[0][0] + view.x, p[0][1] + view.y);
    for (let i = 1; i < p.length - 1; i++) {
      // smooth: curve through the midpoints
      const mx = (p[i][0] + p[i + 1][0]) / 2,
        my = (p[i][1] + p[i + 1][1]) / 2;
      ctx.quadraticCurveTo(p[i][0] + view.x, p[i][1] + view.y, mx + view.x, my + view.y);
    }
    const last = p[p.length - 1];
    ctx.lineTo(last[0] + view.x, last[1] + view.y);
    ctx.stroke();
  }

  function drawShape(s) {
    const { view } = e;
    ctx.beginPath();
    ctx.lineWidth = s.w;
    ctx.strokeStyle = e.inkColor(s.c);
    const x0 = Math.min(s.x0, s.x1) + view.x,
      y0 = Math.min(s.y0, s.y1) + view.y;
    const w = Math.abs(s.x1 - s.x0),
      h = Math.abs(s.y1 - s.y0);
    if (s.k === "rect") {
      if (ctx.roundRect) ctx.roundRect(x0, y0, w, h, Math.min(6, w / 2, h / 2));
      else ctx.rect(x0, y0, w, h);
    } else if (s.k === "ellipse") {
      ctx.ellipse(x0 + w / 2, y0 + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    } else {
      ctx.moveTo(s.x0 + view.x, s.y0 + view.y);
      ctx.lineTo(s.x1 + view.x, s.y1 + view.y);
      for (const [a, b] of headLines(s)) {
        ctx.moveTo(a[0] + view.x, a[1] + view.y);
        ctx.lineTo(b[0] + view.x, b[1] + view.y);
      }
    }
    ctx.stroke();
  }

  function drawText(s) {
    const { view } = e;
    ctx.font = `${s.f}px ${FONT}`;
    ctx.fillStyle = e.inkColor(s.c);
    ctx.textBaseline = "top";
    const pad = (s.f * LINE - s.f) / 2; // the same line box as the text field
    lines(s).forEach((l, i) => ctx.fillText(l, s.x + view.x, s.y + view.y + i * s.f * LINE + pad));
  }

  const paintItem = (s) => (isText(s) ? drawText(s) : isShape(s) ? drawShape(s) : strokePath(s));

  return function paint() {
    const { view } = e;
    const dpr = e.win.devicePixelRatio || 1;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, canvas.width / dpr, canvas.height / dpr);
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const s of e.doc.items) {
      if (e.editing?.item === s) continue; // the text field shows it
      paintItem(s);
    }
    if (e.current) paintItem(e.current);
    // selection
    const accent = e.cssVar("--select", "#0090ff");
    ctx.lineWidth = 1;
    ctx.strokeStyle = accent;
    ctx.setLineDash?.([4, 3]);
    for (const s of e.selected) {
      const b = e.bbox(s);
      ctx.strokeRect(b.x0 - 4 + view.x, b.y0 - 4 + view.y, b.x1 - b.x0 + 8, b.y1 - b.y0 + 8);
    }
    ctx.setLineDash?.([]);
    if (e.drag?.kind === "box") {
      const r = rect(e.drag.from, e.drag.to);
      ctx.globalAlpha = 0.08;
      ctx.fillStyle = accent;
      ctx.fillRect(r.x0 + view.x, r.y0 + view.y, r.x1 - r.x0, r.y1 - r.y0);
      ctx.globalAlpha = 1;
      ctx.strokeRect(r.x0 + view.x, r.y0 + view.y, r.x1 - r.x0, r.y1 - r.y0);
    }
  };
}
