// Zen's theme picker, mapped like Arc's (map.mjs). Zen's own turns every hue
// white at the edge (or grey, for a dot from a preset). Preset swatches still
// give their exact color. The wheel is left as Zen draws it (owner, 2026-11-17:
// a painted one looked bad).

import { DEFAULT_ANCHOR, anchorFor, colorAt, near, polar, spotFor } from "./map.mjs";

const WHEEL = ".zen-theme-picker-gradient";
const ZEN_WHEEL_SIZE = 364; // Zen's size for it, before it's laid out

/** The picker's hooks into Zen, and the state they share, for one window. */
export function arcWheel(win) {
  let anchor = DEFAULT_ANCHOR;
  // A preset swatch keeps its exact color: Zen applies it synchronously in its
  // click handler, so this flag (set before, cleared after the click) covers it.
  let applyingPreset = false;
  let presetColor = null;
  // A preset's dots, moved to Arc's spot for their color: where they'll be →
  // where Zen put them (whose color the preset keeps). Only while it applies.
  const presetSpots = new Map();
  const spotKey = (x, y) => `${x}|${y}`;
  const installed = new WeakSet();

  const wheelSize = (picker) => {
    const wheel = picker.panel?.querySelector?.(WHEEL);
    if (!wheel) return {};
    const rect = win.windowUtils.getBoundsWithoutFlushing(wheel);
    return { w: rect.width, h: rect.height };
  };

  function install(picker) {
    const zenColor = picker?.getColorFromPosition;
    if (typeof zenColor !== "function" || installed.has(picker)) return; // Zen changed: leave it alone
    installed.add(picker);

    picker.getColorFromPosition = function (x, y, type) {
      // Zen's own first: it also keeps its lightness bookkeeping up to date
      const zen = zenColor.call(this, ...(presetSpots.get(spotKey(x, y)) ?? [x, y]), type);
      if (applyingPreset) return zen;
      try {
        const { w, h } = wheelSize(this);
        if (!w || !h) return zen;
        const { hue, t } = polar(x, y, w, h);
        return colorAt(anchor, hue, t);
      } catch {
        return zen;
      }
    };

    // A preset keeps its exact colors; the map is redrawn around its first one
    // (the anchor), and the dots go where the map has their colors: the first at
    // half the radius on its hue, like Arc, so moving a dot afterwards doesn't
    // jump to another color (owner, 2026-11-19).
    const zenPlace = picker.handleColorPositions;
    if (typeof zenPlace === "function") {
      picker.handleColorPositions = function (positions, ...rest) {
        if (!applyingPreset || !Array.isArray(positions)) {
          return zenPlace.call(this, positions, ...rest);
        }
        let moved = positions;
        try {
          const { w, h } = wheelSize(this);
          if (w && h) {
            const colorOf = (dot) =>
              (dot.ID === 0 && presetColor) ||
              zenColor.call(this, dot.position.x, dot.position.y, dot.type);
            const first =
              positions.find((dot) => dot?.position && dot.ID === 0) ??
              positions.find((dot) => dot?.position);
            if (first) anchor = anchorFor(colorOf(first));
            moved = positions.map((dot) => {
              if (!dot?.position) return dot;
              const { x, y } = dot.position;
              const spot = spotFor(anchor, polar(x, y, w, h).hue, colorOf(dot), w, h);
              presetSpots.set(spotKey(spot.x, spot.y), [x, y]);
              return { ...dot, position: spot };
            });
          }
        } catch {
          moved = positions;
          presetSpots.clear();
        }
        try {
          return zenPlace.call(this, moved, ...rest);
        } finally {
          presetSpots.clear();
        }
      };
    }

    // A space's saved dots, drawn again when the picker opens (the first one
    // first). The map is anchored on the first dot's color where it is, so a dot
    // you dragged stays put with its color (Zen saves colors and spots, not the
    // map). A dot whose spot has another color on that map (a preset from
    // before) goes to its color's spot.
    const zenDot = picker.createDot;
    if (typeof zenDot === "function") {
      picker.createDot = function (color, ...rest) {
        try {
          const rgb = color?.c;
          const pos = color?.position;
          if (
            !color.isCustom &&
            Array.isArray(rgb) &&
            Number.isFinite(pos?.x) &&
            Number.isFinite(pos?.y)
          ) {
            let { w, h } = wheelSize(this);
            if (!w || !h) w = h = ZEN_WHEEL_SIZE;
            const { hue, t } = polar(pos.x, pos.y, w, h);
            if (color.isPrimary || !this.dots?.length) anchor = anchorFor(rgb, t);
            if (!near(colorAt(anchor, hue, t), rgb)) {
              color = { ...color, position: spotFor(anchor, hue, rgb, w, h) };
            }
          }
        } catch {
          // Zen's own placement
        }
        return zenDot.call(this, color, ...rest);
      };
    }
  }

  return {
    install,
    /** A new picker: the default map until the space's first dot (or a preset) sets it. */
    reset: () => (anchor = DEFAULT_ANCHOR),
    /** A preset swatch was clicked; `color` is its exact first color, if known. */
    presetClicked(color) {
      applyingPreset = true;
      presetColor = color;
      win.setTimeout(() => {
        applyingPreset = false;
        presetColor = null;
      }, 0);
    },
  };
}
