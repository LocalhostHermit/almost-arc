// Color math for the toolbar tint: no browser objects, so it's all testable.

/** @typedef {{ r: number, g: number, b: number } | { transparent: true }} BarColor */

/** Zen's own background for pages with nothing painted near the top. */
export const PAGE_BACKGROUND = {
  dark: { r: 32, g: 32, b: 32 },
  light: { r: 255, g: 255, b: 255 },
};

/** Same translucent tint Zen uses for transparent pages (the new tab): glass over the gradient. */
export const GLASS = "light-dark(rgba(255, 255, 255, 0.6), rgba(255, 255, 255, 0.1))";

/**
 * The most common color among the opaque pixels of an RGBA block (colors
 * quantized to 5 bits per channel, then averaged), if most of the block is opaque.
 *
 * @param {Uint8ClampedArray | number[]} data
 * @returns {{ r: number, g: number, b: number } | null}
 */
export function paintedColor(data) {
  const counts = new Map();
  let opaque = 0;
  let total = 0;
  for (let i = 0; i < data.length; i += 4) {
    total++;
    if (data[i + 3] < 128) continue;
    opaque++;
    const key = ((data[i] >> 3) << 10) | ((data[i + 1] >> 3) << 5) | (data[i + 2] >> 3);
    const entry = counts.get(key);
    if (entry) {
      entry.n++;
      entry.r += data[i];
      entry.g += data[i + 1];
      entry.b += data[i + 2];
    } else {
      counts.set(key, { n: 1, r: data[i], g: data[i + 1], b: data[i + 2] });
    }
  }
  if (opaque <= total / 2) return null;
  let best = null;
  for (const entry of counts.values()) if (!best || entry.n > best.n) best = entry;
  return {
    r: Math.round(best.r / best.n),
    g: Math.round(best.g / best.n),
    b: Math.round(best.b / best.n),
  };
}

/** "light" or "dark": which text and icons read on this color (relative luminance). */
export function toneOf({ r, g, b }) {
  const linear = (v) => {
    v /= 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  const luminance = 0.2126 * linear(r) + 0.7152 * linear(g) + 0.0722 * linear(b);
  return luminance > 0.4 ? "light" : "dark";
}

/**
 * What the toolbar shows for a color: its --arc-bar-bg and [arc-tone], or null
 * for the CSS default (no color known).
 *
 * @param {BarColor | null} color
 * @returns {{ background: string, tone: "light" | "dark" | "theme" } | null}
 */
export function barStyle(color) {
  if (!color) return null;
  if (color.transparent) return { background: GLASS, tone: "theme" };
  const { r, g, b } = color;
  return { background: `rgb(${r} ${g} ${b})`, tone: toneOf(color) };
}
