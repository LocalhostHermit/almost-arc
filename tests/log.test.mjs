// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { install } from "./fakes/firefox.mjs";
import { debugLog } from "../src/core/log.mjs";
import { setPref } from "../src/core/prefs.mjs";

let fakes;
beforeEach(() => (fakes = install()));
const settle = () => new Promise((resolve) => setImmediate(resolve));

test("off by default: registers the pref and writes nothing", async () => {
  const log = debugLog("undo");
  log("closed a tab");
  await settle();
  assert.equal(log.enabled, false);
  assert.equal(fakes.Services.prefs.defaults.get("almost-arc.undo-debug"), false);
  assert.equal(fakes.IOUtils.files.size, 0);
});

test("on: timestamped lines appended to the profile's log file", async () => {
  setPref("almost-arc.pip-debug", true);
  const log = debugLog("pip");
  log("one");
  log("two");
  await settle();
  const text = fakes.IOUtils.files.get("/profile/almost-arc-pip-debug.log");
  assert.match(text, /^\d\d:\d\d:\d\d\.\d{3} {2}one\n\d\d:\d\d:\d\d\.\d{3} {2}two\n$/);
});
