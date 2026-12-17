// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { install, fakeWindow } from "./fakes/firefox.mjs";
import { startWindow, waitFor } from "../src/core/window.mjs";
import { setPref } from "../src/core/prefs.mjs";

beforeEach(() => install());
const feature = { name: "toolbar", start: () => {} };

test("marks the scripts as running and starts the features", async () => {
  const win = fakeWindow();
  assert.deepEqual(await startWindow(win, [feature]), ["toolbar"]);
  assert.equal(win.attributes.get("almost-arc-js"), "true");
  assert.equal(win.attributes.has("almost-arc-off"), false);
});

test("Little Zen with almost-arc.little-zen off (default): nothing starts, styles off", async () => {
  const win = fakeWindow({ rootAttributes: { "zen-little-window": "true" } });
  assert.deepEqual(await startWindow(win, [feature]), []);
  assert.equal(win.attributes.get("almost-arc-js"), "true");
  assert.equal(win.attributes.get("almost-arc-off"), "true");
});

test("Little Zen with almost-arc.little-zen on: Almost Arc as usual", async () => {
  setPref("almost-arc.little-zen", true);
  const win = fakeWindow({ rootAttributes: { "zen-little-window": "true" } });
  assert.deepEqual(await startWindow(win, [feature]), ["toolbar"]);
  assert.equal(win.attributes.has("almost-arc-off"), false);
});

test("waitFor resolves at once when it's already there", async () => {
  assert.equal(await waitFor(fakeWindow(), () => "ready"), "ready");
});

test("waitFor checks again until it's there; a throwing check counts as not yet", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  const win = fakeWindow();
  let calls = 0;
  const waiting = waitFor(win, () => {
    calls += 1;
    if (calls < 3) throw new Error("gZenWorkspaces is undefined");
    return "workspaces";
  });
  t.mock.timers.tick(250);
  t.mock.timers.tick(250);
  assert.equal(await waiting, "workspaces");
  assert.equal(win.listenerCount("unload"), 0);
});

test("waitFor gives up after the timeout", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  const waiting = waitFor(fakeWindow(), () => null, { timeout: 1000, what: "the picker" });
  t.mock.timers.tick(1000);
  await assert.rejects(waiting, /waited 1000 ms for the picker/);
});

test("waitFor stops when the window closes", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval", "setTimeout"] });
  const win = fakeWindow();
  const waiting = waitFor(win, () => null, { what: "the toolbar" });
  win.dispatch("unload");
  await assert.rejects(waiting, /window closed while waiting for the toolbar/);
});
