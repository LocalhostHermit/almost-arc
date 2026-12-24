// The top toolbar, like Arc's: tinted to the page, a static URL pill in the
// middle, the copy and site buttons moved out of the URL bar, and (if on) only
// the domain in the URL. style.css makes it the top of the page card. Each part
// starts on its own, so one that fails leaves the others working.

import { startFeatures } from "../../core/features.mjs";
import tint from "./tint.mjs";
import urlPill from "./url-pill.mjs";
import urlButtons from "./url-buttons.mjs";
import domainOnly from "./domain-only.mjs";

export default {
  name: "toolbar",

  async start(win) {
    await startFeatures(win, [tint, urlPill, urlButtons, domainOnly]);
  },
};
