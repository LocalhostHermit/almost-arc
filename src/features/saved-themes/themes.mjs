// Saved themes as data: checking them, comparing them, naming them, and the
// swatch that shows one. No browser objects, so it's all testable.
//
// The file: { v: 1, themes: [{ id, name, theme }] }. A theme is Zen's space
// theme: { type: "gradient", gradientColors: [{ c, isCustom, algorithm,
// isPrimary, lightness, position, type }], opacity, texture, textureType }
// (ZenGradientGenerator.mjs getTheme / updateCurrentWorkspace, Zen 1.24.3b).
// Files are input (another computer's export, a hand-edited file): only those
// fields are kept, with the types Zen gives them.

export const MAX_THEMES = 40;
export const MAX_NAME = 40;
const MAX_COLORS = 8;
const MAX_FIELD = 40;
const SAME = 0.002; // opacity and grain closer than this look the same
const CSS_COLOR = /^(#[0-9a-f]{3,8}|(rgba?|hsla?)\([0-9.,%\s/-]{1,60}\))$/i;
const ID = /^[a-z0-9]{8,32}$/;

const num = (v, fallback) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
const str = (v) => (typeof v === "string" && v.length <= MAX_FIELD ? v : undefined);
const clamp01 = (v) => Math.min(1, Math.max(0, v));

function cleanColor(dot) {
  if (!dot || typeof dot !== "object") return null;
  let c;
  if (
    Array.isArray(dot.c) &&
    dot.c.length >= 3 &&
    dot.c.slice(0, 3).every((n) => typeof n === "number" && Number.isFinite(n))
  ) {
    c = dot.c.slice(0, 3).map((n) => Math.round(Math.min(255, Math.max(0, n))));
  } else if (dot.isCustom && typeof dot.c === "string" && CSS_COLOR.test(dot.c.trim())) {
    c = dot.c.trim();
  } else {
    return null;
  }
  const out = { c, isCustom: typeof c === "string", isPrimary: dot.isPrimary === true };
  if (str(dot.algorithm) !== undefined) out.algorithm = dot.algorithm;
  if (
    (typeof dot.lightness === "number" || typeof dot.lightness === "string") &&
    Number.isFinite(Number(dot.lightness))
  ) {
    out.lightness = dot.lightness;
  }
  const p = dot.position;
  if (p && Number.isFinite(p.x) && Number.isFinite(p.y)) out.position = { x: p.x, y: p.y };
  if (str(dot.type) !== undefined) out.type = dot.type;
  return out;
}

/** Zen's theme with only the fields it has, checked; null if it isn't one. */
export function cleanTheme(theme) {
  if (!theme || typeof theme !== "object") return null;
  const colors = Array.isArray(theme.gradientColors)
    ? theme.gradientColors.slice(0, MAX_COLORS).map(cleanColor).filter(Boolean)
    : [];
  return {
    type: "gradient",
    gradientColors: colors,
    opacity: clamp01(num(theme.opacity, 0.5)),
    texture: clamp01(num(theme.texture, 0)),
    ...(str(theme.textureType) !== undefined ? { textureType: theme.textureType } : {}),
  };
}

/** A name without control characters, trimmed to MAX_NAME. */
export const cleanName = (name) =>
  typeof name === "string"
    ? name
        // eslint-disable-next-line no-control-regex
        .replace(/[\u0000-\u001f\u007f]/g, "")
        .trim()
        .slice(0, MAX_NAME)
    : "";

export function newId() {
  let id = "";
  for (let i = 0; i < 16; i++) id += Math.floor(Math.random() * 16).toString(16);
  return id;
}

/** A file's data, checked: at most MAX_THEMES themes, unique ids, fresh ones where missing. */
export function cleanFile(data) {
  const themes = [];
  const ids = new Set();
  for (const saved of Array.isArray(data?.themes) ? data.themes : []) {
    const theme = cleanTheme(saved?.theme);
    const id = typeof saved?.id === "string" && ID.test(saved.id) ? saved.id : newId();
    if (!theme || ids.has(id)) continue;
    ids.add(id);
    themes.push({ id, name: cleanName(saved.name) || "Theme", theme });
    if (themes.length >= MAX_THEMES) break;
  }
  return { v: 1, themes };
}

/**
 * Two themes are the same if they look the same: colors, opacity, grain. Dot
 * positions and lightness don't count (Zen and the color wheel move dots around
 * when the picker opens, without changing their colors).
 */
export function looksSame(a, b) {
  a = cleanTheme(a);
  b = cleanTheme(b);
  if (!a || !b) return false;
  const colors = (t) =>
    t.gradientColors
      .map((dot) =>
        Array.isArray(dot.c) ? dot.c.join(",") : dot.c.toLowerCase().replace(/\s/g, ""),
      )
      .join("|");
  return (
    colors(a) === colors(b) &&
    Math.abs(a.opacity - b.opacity) < SAME &&
    Math.abs(a.texture - b.texture) < SAME &&
    (a.textureType ?? "") === (b.textureType ?? "")
  );
}

/** "Theme n" with the first n not taken. */
export function nextName(themes) {
  const used = new Set(themes.map((saved) => saved.name));
  for (let n = themes.length + 1; ; n++) if (!used.has(`Theme ${n}`)) return `Theme ${n}`;
}

/** A swatch's background: the theme's colors, laid out like Zen's 3-dot presets; "" for none. */
export function preview(theme) {
  const colors = (cleanTheme(theme)?.gradientColors ?? []).map((dot) =>
    Array.isArray(dot.c) ? `rgb(${dot.c.join(", ")})` : dot.c,
  );
  if (!colors.length) return "";
  if (colors.length === 1) return colors[0];
  if (colors.length === 2) return `linear-gradient(135deg, ${colors[0]}, ${colors[1]})`;
  return (
    `radial-gradient(circle at 0% 0%, ${colors[0]}, transparent 100%), ` +
    `radial-gradient(circle at 100% 0%, ${colors[1]}, transparent 100%), ` +
    `linear-gradient(to top, ${colors[2]} 0%, ${colors[2]} 100%)`
  );
}
