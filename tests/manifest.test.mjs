// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// The files Sine and install.sh load are where theme.json and chrome.css say.

import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(join(root, path), "utf8");
const theme = JSON.parse(read("theme.json"));

test("theme.json names files that exist", () => {
  for (const path of [theme.style.chrome, theme.preferences, theme.readme]) {
    assert.ok(existsSync(join(root, path)), path);
  }
  for (const [path, script] of Object.entries(theme.scripts)) {
    assert.ok(existsSync(join(root, path)), path);
    assert.ok(script.include.length > 0, `${path} has no include`);
  }
});

test("each script's @include header matches theme.json (fx-autoconfig reads the header)", () => {
  for (const [path, script] of Object.entries(theme.scripts)) {
    const header = [...read(path).matchAll(/^\/\/ @include\s+(\S+)/gm)].map((m) => m[1]);
    assert.deepEqual(header, script.include, path);
  }
});

test("chrome.css imports only files that exist, before any other rule", () => {
  const css = read("chrome.css").replace(/\/\*[\s\S]*?\*\//g, "");
  const imports = [...css.matchAll(/@import\s+url\("([^"]+)"\)\s*;/g)].map((m) => m[1]);
  for (const path of imports) assert.ok(existsSync(join(root, path)), path);
  const rest = css.replace(/@import\s+url\("[^"]+"\)\s*;/g, "").trim();
  assert.equal(rest, "", "chrome.css holds only @import rules");
});

test("preferences.json is a list", () => {
  assert.ok(Array.isArray(JSON.parse(read("preferences.json"))));
});

test("every feature in src/features/index.mjs has a name and a start()", async () => {
  const { windowFeatures, pipFeatures } = await import("../src/features/index.mjs");
  for (const feature of [...windowFeatures, ...pipFeatures]) {
    assert.equal(typeof feature.name, "string");
    assert.equal(typeof feature.start, "function", feature.name);
  }
});
