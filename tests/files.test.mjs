// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

import { beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { install } from "./fakes/firefox.mjs";
import { jsonFile } from "../src/core/files.mjs";

let io;
beforeEach(() => ({ IOUtils: io } = install()));

test("reads what it wrote, in the profile folder; no file reads as null", async () => {
  const file = jsonFile("almost-arc-easels", "abc.json");
  assert.equal(file.path, "/profile/almost-arc-easels/abc.json");
  assert.equal(await file.read(), null);
  assert.equal(await file.write({ v: 2 }), true);
  assert.deepEqual(await file.read(), { v: 2 });
  assert.ok(io.dirs.has("/profile/almost-arc-easels"));
});

test("writes go through a temporary file and never interleave", async () => {
  const file = jsonFile("almost-arc-themes.json");
  const writes = [file.write({ n: 1 }), file.write({ n: 2 }), file.write({ n: 3 })];
  assert.deepEqual(await Promise.all(writes), [true, true, true]);
  assert.deepEqual(await file.read(), { n: 3 });
  assert.deepEqual(
    io.writes.map((w) => w.tmpPath),
    Array(3).fill(`${file.path}.tmp`),
  );
});

test("an unreadable file is moved aside, then writing starts fresh", async (t) => {
  t.mock.method(Date, "now", () => 1234);
  const file = jsonFile("almost-arc-themes.json");
  io.files.set(file.path, "{ not json");
  assert.equal(await file.read(), null);
  assert.equal(io.files.get(`${file.path}.broken-1234`), "{ not json");
  assert.equal(await file.write({ v: 1, themes: [] }), true);
});

test("an unreadable file that can't be moved aside is never written over", async () => {
  const file = jsonFile("almost-arc-themes.json");
  io.files.set(file.path, "{ not json");
  io.failMove.add(file.path);
  assert.equal(await file.read(), null);
  assert.equal(await file.write({ v: 1, themes: [] }), false);
  assert.equal(io.files.get(file.path), "{ not json");
});

test("a failed write doesn't block the next one", async (t) => {
  const file = jsonFile("x.json");
  const real = io.writeJSON;
  t.mock.method(io, "writeJSON", async () => {
    throw new Error("disk full");
  });
  await assert.rejects(file.write({ a: 1 }), /disk full/);
  io.writeJSON = real;
  assert.equal(await file.write({ a: 2 }), true);
});
