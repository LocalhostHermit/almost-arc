// White text and icons on lighter theme colors (owner, 2026-11-27: go a little
// further out on the wheel before they turn black). Zen picks white text when
// it would contrast more with the theme's main color than black text, with
// black's opacity lowered by zen.theme.dark-mode-bias (0.3, only where the
// window can be translucent, as on macOS): ZenGradientGenerator.mjs
// shouldBeDarkMode, Zen 1.24.3b. This lowers black's opacity by the
// almost-arc.white-text-bias percent more: 10 moves the switch about 3 to 8 %
// of the wheel's radius further out; 0 is Zen's own.

import { getPref } from "../../core/prefs.mjs";

export const WHITE_BIAS = "almost-arc.white-text-bias";
const MAX_BIAS = 50;
const TEXT_OPACITY = 0.9; // Zen's kTextOpacity
const NEEDED = [
  "shouldBeDarkMode",
  "titleColors",
  "blendColors",
  "contrastRatio",
  "compositeOverUnderlay",
];
const wrapped = new WeakSet();

/**
 * Wraps the picker's text color decision; false if already done, or if Zen's
 * picker no longer has the methods it needs (then Zen's stays).
 */
export function keepWhiteText(picker) {
  if (!picker || wrapped.has(picker)) return false;
  if (NEEDED.some((name) => typeof picker[name] !== "function")) return false;
  wrapped.add(picker);
  const zens = picker.shouldBeDarkMode;
  picker.shouldBeDarkMode = function (accent, ...rest) {
    const zen = zens.call(this, accent, ...rest);
    try {
      const extra = Math.min(MAX_BIAS, Math.max(0, getPref(WHITE_BIAS, 10))) / 100;
      if (zen || !extra || getPref("zen.theme.use-system-colors", false)) return zen;
      const translucent = Boolean(this.canBeTransparent);
      const bg = translucent ? accent : this.compositeOverUnderlay(accent);
      const titles = this.titleColors(accent);
      const bias = (translucent ? parseFloat(this.darkModeBias) || 0 : 0) + extra;
      const white = this.blendColors(titles.dark, bg, TEXT_OPACITY * 100);
      const black = this.blendColors(titles.light, bg, Math.max(0, TEXT_OPACITY - bias) * 100);
      return this.contrastRatio(bg, white) > this.contrastRatio(bg, black);
    } catch {
      return zen;
    }
  };
  return true;
}
