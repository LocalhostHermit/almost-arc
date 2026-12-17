// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { test } from "node:test";
import assert from "node:assert/strict";
import { startFeatures } from "../src/core/features.mjs";

const quietLog = () => {
  const errors = [];
  return { errors, error: (...args) => errors.push(args) };
};

test("starts every feature with the window", async () => {
  const win = {};
  const seen = [];
  const started = await startFeatures(win, [
    { name: "a", start: (w) => seen.push(["a", w]) },
    { name: "b", start: async (w) => seen.push(["b", w]) },
  ]);
  assert.deepEqual(started, ["a", "b"]);
  assert.deepEqual(seen, [
    ["a", win],
    ["b", win],
  ]);
});

test("a feature that throws or rejects is logged and skipped; the others start", async () => {
  const log = quietLog();
  const started = await startFeatures(
    {},
    [
      {
        name: "throws",
        start: () => {
          throw new Error("boom");
        },
      },
      {
        name: "rejects",
        start: async () => {
          throw new Error("later");
        },
      },
      { name: "fine", start: () => {} },
    ],
    log,
  );
  assert.deepEqual(started, ["fine"]);
  assert.equal(log.errors.length, 2);
  assert.match(log.errors[0][0], /throws didn't start/);
});

test("a feature waiting for Zen doesn't hold up the others", async () => {
  const order = [];
  let release;
  const waiting = new Promise((resolve) => (release = resolve));
  const done = startFeatures({}, [
    {
      name: "slow",
      start: async () => {
        await waiting;
        order.push("slow");
      },
    },
    { name: "quick", start: () => order.push("quick") },
  ]);
  await Promise.resolve();
  assert.deepEqual(order, ["quick"]);
  release();
  assert.deepEqual(await done, ["slow", "quick"]);
});
