// Arc's color map for the space theme picker, measured from a recording of
// Arc's picker (owner, 2026-11-29: 9 presets, the dot dragged all over after
// each). In HSL:
// - the angle is the hue;
// - the saturation is the preset's own, the same all over (navy 0.16, purple
//   0.21, white 0.33, blue 0.59, red, orange and yellow 0.7 to 0.9);
// - the lightness goes up evenly with the distance from the center, t (0 the
//   center, 1 the edge of the circle the dots move in), and is the preset's own
//   at half the radius, where Arc puts the preset's dot: about 0.26 darker at
//   the center and 0.26 lighter at the edge.
// The anchor is { s, l }: the saturation, and the lightness at t = 0.5.

const SPREAD = 0.52;
const L_MIN = 0.04;
const L_MAX = 0.97;
const GREY_SATURATION = 0.08; // below this a color has no hue to place it by
const NEAR = 24; // summed RGB difference two colors may have and count as the same

/** A space with no dots yet: full colors. */
export const DEFAULT_ANCHOR = { s: 0.9, l: 0.5 };

const clamp01 = (v) => Math.min(1, Math.max(0, v));

/** h in degrees, s and l in 0..1 → [r, g, b]. */
export function hslToRgb(h, s, l) {
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1));
  return [f(0), f(8), f(4)].map((v) => Math.round(Math.min(255, Math.max(0, v * 255))));
}

/** [r, g, b] → h in degrees, s and l in 0..1. */
export function rgbToHsl([r, g, b]) {
  r /= 255;
  g /= 255;
  b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: h * 60, s: Math.min(1, s), l };
}

/**
 * A dot's position (its left and top in the wheel, as Zen stores it) → hue and
 * distance, with Zen's geometry: the circle the dots move in is centered in the
 * wheel, with a radius of half its width.
 */
export function polar(x, y, w, h) {
  const dx = x - w / 2;
  const dy = y - h / 2;
  let hue = (Math.atan2(dy, dx) * 180) / Math.PI;
  if (hue < 0) hue += 360;
  return { hue, t: Math.min(Math.hypot(dx, dy) / (w / 2), 1) };
}

export const near = (a, b) => a.reduce((sum, v, i) => sum + Math.abs(v - b[i]), 0) <= NEAR;

/** The anchor that puts this color at distance t (0.5 for a preset you just picked). */
export function anchorFor(rgb, t = 0.5) {
  const { s, l } = rgbToHsl(rgb);
  return { s, l: clamp01(l - SPREAD * (t - 0.5)) };
}

/** The color at hue and distance t on the map around `anchor`. */
export function colorAt(anchor, hue, t) {
  const l = Math.min(L_MAX, Math.max(L_MIN, anchor.l + SPREAD * (t - 0.5)));
  return hslToRgb(hue, anchor.s, l);
}

/**
 * Where a color sits on the map: at its own hue's angle (a grey has none, so it
 * keeps `angle`), at the distance whose lightness matches (the edge for anything
 * lighter, the center for anything darker).
 */
export function spotFor(anchor, angle, rgb, w, h) {
  const { h: hue, s, l } = rgbToHsl(rgb);
  const t = clamp01(0.5 + (l - anchor.l) / SPREAD);
  const a = ((s >= GREY_SATURATION ? hue : angle) * Math.PI) / 180;
  return { x: w / 2 + t * (w / 2) * Math.cos(a), y: h / 2 + t * (w / 2) * Math.sin(a) };
}
