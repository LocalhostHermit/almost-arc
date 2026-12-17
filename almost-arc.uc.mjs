// ==UserScript==
// @name           Almost Arc
// @description    Starts Almost Arc's features in each browser window.
// @include        chrome://browser/content/browser.xhtml
// ==/UserScript==

// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Sine and fx-autoconfig import this module once per browser window.
import { startFeatures } from "./src/core/features.mjs";
import { windowFeatures } from "./src/features/index.mjs";

startFeatures(window, windowFeatures);
