// ==UserScript==
// @name           Almost Arc: Picture-in-Picture
// @description    Starts Almost Arc's features in each Picture-in-Picture window.
// @include        chrome://global/content/pictureinpicture/player.xhtml
// ==/UserScript==

// Sine and fx-autoconfig import this module once per Picture-in-Picture window.
import { startWindow } from "./src/core/window.mjs";
import { pipFeatures } from "./src/features/index.mjs";

startWindow(window, pipFeatures);
