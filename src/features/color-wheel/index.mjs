// Zen's space theme picker, mapped like Arc's (wheel.mjs), and white text on
// lighter theme colors (white-text.mjs). The white text works with the Arc
// wheel off too.

import { waitFor } from "../../core/window.mjs";
import { definePrefs, getPref, watchPrefs } from "../../core/prefs.mjs";
import { PRESETS, THEME_PANEL, repaintActiveSpace } from "../../zen/spaces.mjs";
import { WHITE_BIAS, keepWhiteText } from "./white-text.mjs";
import { arcWheel } from "./wheel.mjs";

const PREF = "almost-arc.arc-color-wheel";

/** A preset swatch's exact color (data-color, "r, g, b"), or null. */
function swatchColor(swatch) {
  const rgb = String(swatch?.getAttribute?.("data-color") ?? "")
    .split(",")
    .map(Number);
  return rgb.length === 3 && rgb.every((v) => Number.isFinite(v) && v >= 0 && v <= 255)
    ? rgb
    : null;
}

export default {
  name: "color wheel",

  async start(win) {
    definePrefs({ [PREF]: true, [WHITE_BIAS]: 10 });
    const isPanel = (event) => event.target?.id === THEME_PANEL;

    // White text: on every repaint, so the window is painted again with it now,
    // and when the setting changes. The picker may be made after we start; it
    // gets wrapped when it opens.
    win.addEventListener(
      "popupshowing",
      (event) => isPanel(event) && keepWhiteText(win.gZenThemePicker),
      true,
    );
    watchPrefs(win, [WHITE_BIAS], () => repaintActiveSpace(win));

    if (getPref(PREF, true)) {
      const wheel = arcWheel(win);
      win.addEventListener(
        "click",
        (event) => {
          if (event.target?.closest?.(`#${PRESETS}`))
            wheel.presetClicked(swatchColor(event.target));
        },
        true,
      );
      win.addEventListener(
        "popupshowing",
        (event) => {
          if (!isPanel(event)) return;
          wheel.reset();
          wheel.install(win.gZenThemePicker);
        },
        true,
      );
    }

    const picker = await waitFor(win, () => win.gZenThemePicker, {
      every: 500,
      timeout: 10000,
      what: "Zen's theme picker",
    });
    if (keepWhiteText(picker)) repaintActiveSpace(win);
  },
};
