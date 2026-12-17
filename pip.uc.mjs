// ==UserScript==
// @name           Almost Arc: Picture-in-Picture
// @description    Starts Almost Arc's features in each Picture-in-Picture window.
// @include        chrome://global/content/pictureinpicture/player.xhtml
// ==/UserScript==

// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// Sine and fx-autoconfig import this module once per Picture-in-Picture window.
import { startFeatures } from "./src/core/features.mjs";
import { pipFeatures } from "./src/features/index.mjs";

startFeatures(window, pipFeatures);
