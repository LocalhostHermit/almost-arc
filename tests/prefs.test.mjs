// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { install, fakeWindow } from "./fakes/firefox.mjs";
import { definePrefs, getPref, setPref, watchPrefs } from "../src/core/prefs.mjs";

let prefs;
beforeEach(() => ({ prefs } = install().Services));

test("defaults go on the default branch, and the user's value wins", () => {
  setPref("almost-arc.easel", false);
  definePrefs({ "almost-arc.easel": true, "almost-arc.white-text-bias": 10 });
  assert.equal(prefs.defaults.get("almost-arc.easel"), true);
  assert.equal(getPref("almost-arc.easel", true), false);
  assert.equal(getPref("almost-arc.white-text-bias", 0), 10);
});

test("defining the same defaults again (another window) changes nothing", () => {
  definePrefs({ "almost-arc.app-icon": "almost-arc" });
  definePrefs({ "almost-arc.app-icon": "almost-arc" });
  assert.equal(getPref("almost-arc.app-icon", ""), "almost-arc");
});

test("a default of another type than the pref already has is skipped, not thrown", () => {
  setPref("almost-arc.easel", "yes");
  assert.doesNotThrow(() => definePrefs({ "almost-arc.easel": true }));
  assert.equal(getPref("almost-arc.easel", true), "yes");
});

test("a default must be a boolean, number or string", () => {
  assert.throws(() => definePrefs({ "almost-arc.x": null }), /boolean, integer or string/);
});

test("getPref reads by the pref's own type, and falls back when it isn't set", () => {
  setPref("almost-arc.a", true);
  setPref("almost-arc.b", 3);
  setPref("almost-arc.c", "zen");
  assert.deepEqual(
    ["a", "b", "c", "missing"].map((n) => getPref(`almost-arc.${n}`, "fallback")),
    [true, 3, "zen", "fallback"],
  );
});

test("watchPrefs calls back on change and stops when the window closes", () => {
  const win = fakeWindow();
  const seen = [];
  watchPrefs(win, ["almost-arc.easel", "almost-arc.glance-bar"], (name) => seen.push(name));
  setPref("almost-arc.easel", false);
  setPref("almost-arc.glance-bar", false);
  assert.deepEqual(seen, ["almost-arc.easel", "almost-arc.glance-bar"]);
  win.dispatch("unload");
  setPref("almost-arc.easel", true);
  assert.equal(seen.length, 2);
  assert.equal(prefs.observerCount, 0);
});
