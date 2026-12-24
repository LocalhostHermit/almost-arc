// Every feature, in start order. A feature is a module whose default export is
// { name, start(win) }; see src/core/features.mjs.

import autoPip from "./auto-pip/index.mjs";
import colorWheel from "./color-wheel/index.mjs";
import easel from "./easel/index.mjs";
import notices from "./notices/index.mjs";
import peek from "./peek/index.mjs";
import pipPlayer from "./pip-player/index.mjs";
import savedThemes from "./saved-themes/index.mjs";
import settings from "./settings/index.mjs";
import sidebar from "./sidebar/index.mjs";
import spaceScroll from "./space-scroll/index.mjs";
import tabUndo from "./tab-undo/index.mjs";
import toolbar from "./toolbar/index.mjs";

/** Features for each browser window (almost-arc.uc.mjs). */
export const windowFeatures = [
  settings,
  notices,
  toolbar,
  sidebar,
  tabUndo,
  colorWheel,
  savedThemes,
  spaceScroll,
  peek,
  autoPip,
  easel,
];

/** Features for each Picture-in-Picture window (pip.uc.mjs). */
export const pipFeatures = [pipPlayer];
