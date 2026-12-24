// Domain-only: just the domain in the URL bar while you're not typing.

import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { install, fakeWindow } from "./fakes/firefox.mjs";
import domainOnlyPart, { domainOnly } from "../src/features/toolbar/domain-only.mjs";

let fakes;
beforeEach(() => {
  fakes = install();
});

/** A window whose URL bar has Zen's trimming (drops "https://"). */
function zenWindow() {
  const win = fakeWindow();
  const attributes = new Set();
  win.gURLBar = {
    focused: false,
    redrawn: 0,
    _zenTrimURL: (url) => url.replace(/^https:\/\//, ""),
    setURI() {
      this.redrawn++;
    },
    hasAttribute: (name) => attributes.has(name),
    attributes,
  };
  return win;
}

describe("domain-only", () => {
  test("the domain, without www.", () => {
    assert.equal(domainOnly("https://www.github.com/zen-browser?tab=1"), "github.com");
    assert.equal(domainOnly("http://localhost:8080/a"), "localhost:8080");
  });
  test("other schemes are left to Zen", () => {
    for (const url of ["about:config", "file:///Users/me/a.html", "moz-extension://x/"]) {
      assert.equal(domainOnly(url), null);
    }
  });

  test("off by default: Zen's trimming stays", async () => {
    const win = zenWindow();
    const zenTrim = win.gURLBar._zenTrimURL;
    await domainOnlyPart.start(win);
    assert.equal(win.gURLBar._zenTrimURL, zenTrim);
    assert.equal(fakes.Services.prefs.getBoolPref("almost-arc.domain-only"), false);
  });

  test("on: only the domain while not typing; the full URL while typing", async () => {
    fakes.Services.prefs.setBoolPref("almost-arc.domain-only", true);
    const win = zenWindow();
    await domainOnlyPart.start(win);
    const trim = win.gURLBar._zenTrimURL;
    assert.equal(win.gURLBar.redrawn, 1);
    assert.equal(trim("https://www.github.com/zen"), "github.com");
    assert.equal(trim("about:config"), "about:config", "Zen's own trimming for the rest");
    win.gURLBar.focused = true;
    assert.equal(trim("https://www.github.com/zen"), "https://www.github.com/zen");
    win.gURLBar.focused = false;
    win.gURLBar.attributes.add("breakout-extend");
    assert.equal(trim("https://www.github.com/zen"), "https://www.github.com/zen");
  });
});
