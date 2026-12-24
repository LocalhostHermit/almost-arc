// install.sh and uninstall.sh on a fake profile (Linux paths; macOS runs in the
// "macOS installer" workflow). Hard constraint 7: the scripts stay executable.

import { test, describe } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const ROOT = path.join(import.meta.dirname, "..");
const SCRIPTS = [
  "install.sh",
  "uninstall.sh",
  "get-zen.sh",
  "app-icon.sh",
  "site/install.sh",
  "pkg/build.sh",
  "pkg/scripts/preinstall",
  "pkg/scripts/postinstall",
];
const OLD_SCRIPTS = ["arcToolbarTint", "arcAutoPip", "arcEasel", "arcSettings", "zzArcDebug"];

/** A profile with 1.3.6 installed, another mod's script and the user's own CSS. */
function oldProfile() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "almost-arc-"));
  const chrome = path.join(dir, "profile", "chrome");
  fs.mkdirSync(path.join(chrome, "JS"), { recursive: true });
  fs.mkdirSync(path.join(dir, "app"));
  for (const name of OLD_SCRIPTS) fs.writeFileSync(path.join(chrome, "JS", `${name}.uc.js`), "");
  fs.writeFileSync(path.join(chrome, "JS", "other.uc.js"), "");
  fs.writeFileSync(path.join(chrome, "almost-arc.css"), "");
  fs.writeFileSync(
    path.join(chrome, "userChrome.css"),
    '@import url("almost-arc.css");\n/* mine */\n',
  );
  const env = {
    ...process.env,
    ZEN_PROFILE: path.join(dir, "profile"),
    ZEN_APP: path.join(dir, "app"),
  };
  const run = (script) => execFileSync(path.join(ROOT, script), { env, encoding: "utf8" });
  const has = (p) => fs.existsSync(path.join(chrome, p));
  const read = (p) => fs.readFileSync(path.join(chrome, p), "utf8");
  return { dir, chrome, run, has, read };
}

describe("the installer scripts", () => {
  for (const script of SCRIPTS) {
    test(`${script} is executable and parses`, () => {
      assert.ok(fs.statSync(path.join(ROOT, script)).mode & 0o111, "chmod +x");
      execFileSync("bash", ["-n", path.join(ROOT, script)]);
    });
  }
});

describe("install.sh", { skip: process.platform !== "linux" && "Linux paths only" }, () => {
  test("installs the mod in chrome/JS/almost-arc/ with two loaders, over 1.3.6", () => {
    const p = oldProfile();
    try {
      p.run("install.sh");
      for (const f of [
        "JS/almost-arc.uc.mjs",
        "JS/almost-arc-pip.uc.mjs",
        "JS/almost-arc/almost-arc.uc.mjs",
        "JS/almost-arc/pip.uc.mjs",
        "JS/almost-arc/chrome.css",
        "JS/almost-arc/preferences.json",
        "JS/almost-arc/src/features/index.mjs",
        "almost-arc-install.json",
      ]) {
        assert.ok(p.has(f), f);
      }
      assert.match(
        p.read("JS/almost-arc.uc.mjs"),
        /@include +chrome:\/\/browser\/content\/browser\.xhtml/,
      );
      assert.match(
        p.read("JS/almost-arc.uc.mjs"),
        /^import "\.\/almost-arc\/almost-arc\.uc\.mjs";$/m,
      );
      assert.match(p.read("JS/almost-arc-pip.uc.mjs"), /pictureinpicture\/player\.xhtml/);
      for (const name of OLD_SCRIPTS) assert.ok(!p.has(`JS/${name}.uc.js`), `${name} removed`);
      assert.ok(!p.has("almost-arc.css"));
      assert.ok(p.has("JS/other.uc.js"), "another mod's script stays");
      assert.equal(
        p.read("userChrome.css"),
        '@import url("JS/almost-arc/chrome.css");\n/* mine */\n',
      );
    } finally {
      fs.rmSync(p.dir, { recursive: true, force: true });
    }
  });

  test("a second run changes nothing more; uninstall.sh removes it all, keeps the rest", () => {
    const p = oldProfile();
    try {
      p.run("install.sh");
      p.run("install.sh");
      assert.equal(
        p.read("userChrome.css"),
        '@import url("JS/almost-arc/chrome.css");\n/* mine */\n',
      );
      p.run("uninstall.sh");
      for (const f of [
        "JS/almost-arc",
        "JS/almost-arc.uc.mjs",
        "JS/almost-arc-pip.uc.mjs",
        "almost-arc-install.json",
      ]) {
        assert.ok(!p.has(f), f);
      }
      assert.ok(p.has("JS/other.uc.js"));
      assert.equal(p.read("userChrome.css"), "/* mine */\n");
    } finally {
      fs.rmSync(p.dir, { recursive: true, force: true });
    }
  });
});
