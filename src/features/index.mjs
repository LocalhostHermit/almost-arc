// Every feature, in start order. A feature is a module whose default export is
// { name, start(win) }; see src/core/features.mjs.

import notices from "./notices/index.mjs";
import settings from "./settings/index.mjs";

/** Features for each browser window (almost-arc.uc.mjs). */
export const windowFeatures = [settings, notices];

/** Features for each Picture-in-Picture window (pip.uc.mjs). */
export const pipFeatures = [];
