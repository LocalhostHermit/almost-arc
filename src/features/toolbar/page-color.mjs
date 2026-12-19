// Reading a page's color from a snapshot of it.

import { PAGE_BACKGROUND, paintedColor } from "./color.mjs";

const EDGE_PX = 4; // how much of the page's top edge to read (CSS px)
const EDGE_SCALE = 0.5;
const VIEW_SCALE = 0.06; // the low-res whole-page snapshot (tiny = cheap)
const BAND = 2; // rows per band when walking down that snapshot
const MAX_DEPTH = 0.35; // how far down to walk, as a share of its height

/** Pages Zen renders with a see-through background (the new tab ...). */
export function isTransparentPage(win, browser) {
  if (browser.getAttribute("transparent") === "true") return true;
  const spec = browser.currentURI?.spec ?? "";
  return (
    ["about:blank", "about:newtab", "about:home"].includes(spec) ||
    Boolean(win.isBlankPageURL?.(spec))
  );
}

/**
 * A snapshot of part of the page as RGBA pixels.
 *
 * @returns {Promise<{ width: number, height: number, rows: (y: number, h: number) => Uint8ClampedArray }>}
 */
export async function snapshot(win, windowGlobal, rect, scale) {
  const bitmap = await windowGlobal.drawSnapshot(rect, scale, "rgba(0,0,0,0)");
  try {
    const canvas = new win.OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext("2d", { willReadFrequently: true });
    context.drawImage(bitmap, 0, 0);
    return {
      width: canvas.width,
      height: canvas.height,
      rows: (y, h) => context.getImageData(0, y, canvas.width, h).data,
    };
  } finally {
    bitmap.close?.();
  }
}

/**
 * The page's color, like Arc: its top edge (the page or header background,
 * before search boxes and buttons start). If that's see-through, the first
 * mostly painted band further down (some sites paint their header inside a
 * transparent top). If nothing is painted, the browser's own page background.
 *
 * @param {() => boolean} stillWanted  false: give up (the user switched tabs)
 * @returns {Promise<import("./color.mjs").BarColor | null>} null if given up
 */
export async function pageColor(win, browser, windowGlobal, stillWanted, take = snapshot) {
  if (isTransparentPage(win, browser)) return { transparent: true };

  const width = Math.max(1, browser.clientWidth || 1000);
  const edge = await take(win, windowGlobal, new win.DOMRect(0, 0, width, EDGE_PX), EDGE_SCALE);
  if (!stillWanted()) return null;
  const top = paintedColor(edge.rows(0, edge.height));
  if (top) return top;

  const view = await take(win, windowGlobal, null, VIEW_SCALE);
  if (!stillWanted()) return null;
  const depth = Math.max(BAND, Math.floor(view.height * MAX_DEPTH));
  for (let y = 0; y < depth; y += BAND) {
    const color = paintedColor(view.rows(y, Math.min(BAND, view.height - y)));
    if (color) return color;
  }
  const dark = win.matchMedia("(prefers-color-scheme: dark)").matches;
  return dark ? PAGE_BACKGROUND.dark : PAGE_BACKGROUND.light;
}
