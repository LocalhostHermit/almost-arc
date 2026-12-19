// ==UserScript==
// @name           Almost Arc
// @description    Starts Almost Arc's features in each browser window.
// @include        chrome://browser/content/browser.xhtml
// ==/UserScript==

// Sine and fx-autoconfig import this module once per browser window.
import { startWindow } from "./src/core/window.mjs";
import { windowFeatures } from "./src/features/index.mjs";

startWindow(window, windowFeatures);
