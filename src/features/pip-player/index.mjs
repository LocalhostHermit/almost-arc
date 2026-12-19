// The Picture-in-Picture player, like Arc's: its controls (layout.mjs) and
// flinging it to a corner (fling.mjs). Each starts on its own.

import { startFeatures } from "../../core/features.mjs";
import layout from "./layout.mjs";
import fling from "./fling.mjs";

export default {
  name: "PiP player",

  async start(win) {
    await startFeatures(win, [layout, fling]);
  },
};
