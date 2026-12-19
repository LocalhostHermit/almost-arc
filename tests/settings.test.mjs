// The Almost Arc tab in Zen's settings: built from preferences.json, kept in
// step with the prefs, and the macOS app-icon choice.

import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { install, fakeWindow } from "./fakes/firefox.mjs";
import { fakeDocument } from "./fakes/dom.mjs";
import settings, { SETTINGS_URL, CSS_URL } from "../src/features/settings/index.mjs";
import { buildPane } from "../src/features/settings/pane.mjs";
import { appIconGroup, ICON_PREF } from "../src/features/settings/app-icon.mjs";
import { PANE } from "../src/features/settings/group.mjs";

const LIST_URL = new URL("../preferences.json", import.meta.url);
const LIST = JSON.parse(readFileSync(LIST_URL, "utf8"));
const CSS = readFileSync(CSS_URL, "utf8");
const FILES = { list: LIST, css: CSS };

let fakes;
let ran; // Subprocess.call options
let exitCode;
beforeEach(() => {
  fakes = install();
  ran = [];
  exitCode = 0;
  Object.assign(fakes.Services, {
    appinfo: { OS: "Darwin" },
    dirsvc: { get: () => ({ path: "/Applications/Zen.app/Contents/Resources" }) },
  });
  globalThis.Ci = { nsIFile: {} };
  globalThis.ChromeUtils = {
    importESModule: () => ({
      Subprocess: {
        async call(options) {
          ran.push(options);
          let sent = false;
          return {
            stdout: {
              readString: async () => (sent ? "" : ((sent = true), "Error: couldn't write\n")),
            },
            wait: async () => ({ exitCode }),
          };
        },
      },
    }),
  };
});

/** An about:preferences page with Zen's nav (Mods last) and main pane. */
function preferencesPage(uri = "about:preferences") {
  const view = fakeWindow();
  view.modules = [];
  view.register_module = (name, module) => view.modules.push({ name, module });
  const doc = fakeDocument({ uri, ids: ["categories", "mainPrefPane"], view });
  const mods = doc.createElement("moz-page-nav-button");
  mods.id = "category-zen-marketplace";
  doc.getElementById("categories").appendChild(mods);
  return doc;
}

const checkbox = (doc, pref) =>
  doc.all("checkbox").find((el) => el.getAttribute("tooltiptext") === pref);

test("the list is read from the preferences.json next to theme.json", () => {
  assert.equal(fileURLToPath(SETTINGS_URL), fileURLToPath(LIST_URL));
});

test("preferences.json holds only what the tab can show", () => {
  for (const item of LIST) {
    assert.ok(["separator", "checkbox", "dropdown"].includes(item.type), JSON.stringify(item));
    if (item.type === "separator") continue;
    assert.equal(typeof item.property, "string");
    if (item.type === "dropdown") assert.ok(item.options.length > 0, item.property);
    if (item.property.startsWith("almost-arc.")) {
      assert.equal(typeof item.defaultValue, "boolean", `${item.property} needs a defaultValue`);
    }
  }
});

test("the tab goes right after Zen's Mods, and its pane is registered", () => {
  const doc = preferencesPage();
  assert.equal(buildPane(doc, FILES, { mac: false }), true);
  const nav = doc.getElementById("categories");
  assert.deepEqual(
    nav.children.map((el) => el.id),
    ["category-zen-marketplace", "category-almost-arc"],
  );
  assert.equal(nav.children[1].getAttribute("view"), PANE);
  assert.deepEqual(
    doc.defaultView.modules.map((m) => m.name),
    [PANE],
  );
});

test("one group per separator, titled without the ** markup", () => {
  const doc = preferencesPage();
  buildPane(doc, FILES, { mac: false });
  const titles = doc.all("h2").map((h2) => h2.textContent);
  assert.deepEqual(
    titles,
    LIST.filter((item) => item.type === "separator").map((item) => item.label),
  );
  for (const el of doc.all("checkbox")) assert.ok(!el.getAttribute("label").includes("**"));
});

test("a checkbox shows the pref, its default when unset, and writes the pref", () => {
  fakes.Services.prefs.setBoolPref("almost-arc.tab-undo", false);
  const doc = preferencesPage();
  buildPane(doc, FILES, { mac: false });
  assert.equal(checkbox(doc, "almost-arc.tab-undo").checked, false);
  assert.equal(checkbox(doc, "almost-arc.easel").checked, true); // unset: defaultValue

  const easel = checkbox(doc, "almost-arc.easel");
  easel.checked = false;
  easel.dispatch("command");
  assert.equal(fakes.Services.prefs.user.get("almost-arc.easel"), false);
});

test("the page follows changes made elsewhere, until it closes", () => {
  const doc = preferencesPage();
  buildPane(doc, FILES, { mac: false });
  fakes.Services.prefs.setBoolPref("almost-arc.domain-only", true);
  assert.equal(checkbox(doc, "almost-arc.domain-only").checked, true);

  doc.defaultView.dispatch("unload");
  assert.equal(fakes.Services.prefs.observerCount, 0);
});

test("the dropdown shows and writes a string pref", () => {
  fakes.Services.prefs.setStringPref("zen.urlbar.behavior", "float");
  const doc = preferencesPage();
  buildPane(doc, FILES, { mac: false });
  const [list] = doc.all("menulist");
  assert.equal(list.value, "float");
  list.value = "normal";
  list.dispatch("command");
  assert.equal(fakes.Services.prefs.user.get("zen.urlbar.behavior"), "normal");
});

test("a page that already has the tab, or isn't ready, is left alone", () => {
  const doc = preferencesPage();
  assert.equal(buildPane(doc, FILES, { mac: false }), true);
  assert.equal(buildPane(doc, FILES, { mac: false }), false);
  assert.equal(doc.getElementById("categories").children.length, 2);
  assert.equal(buildPane(fakeDocument({ view: {} }), FILES, { mac: false }), false);
});

test("the App icon group shows only on macOS, first, styled by app-icon.css", () => {
  const off = preferencesPage();
  buildPane(off, FILES, { mac: false });
  assert.ok(!off.all("h2").some((h2) => h2.textContent === "App icon"));

  const on = preferencesPage();
  buildPane(on, FILES, { mac: true });
  assert.equal(on.all("h2")[0].textContent, "App icon");
  assert.equal(on.all("style")[0].textContent, CSS);
});

// ---- start(): reading the list and watching for about:preferences ----

function browserWindow() {
  const win = fakeWindow();
  const root = fakeDocument().createElement("windowroot");
  win.windowRoot = root;
  let resolve;
  const sent = new Promise((r) => (resolve = r));
  win.fetched = [];
  win.fetch = async (url) => {
    win.fetched.push(String(url));
    await sent;
    return { json: async () => LIST, text: async () => CSS };
  };
  win.sendList = () => resolve();
  return win;
}
const load = (win, doc) => win.windowRoot.dispatch("DOMContentLoaded", { target: doc });

test("start reads preferences.json and app-icon.css and adds the tab to each settings page", async () => {
  const win = browserWindow();
  const started = settings.start(win);
  win.sendList();
  await started;
  assert.deepEqual(win.fetched, [String(SETTINGS_URL), String(CSS_URL)]);

  const page = preferencesPage();
  load(win, page);
  assert.ok(page.getElementById("category-almost-arc"));

  const other = preferencesPage("about:newtab");
  load(win, other);
  assert.equal(other.getElementById("category-almost-arc"), null);
});

test("a settings page opened before the list is read still gets the tab", async () => {
  const win = browserWindow();
  const started = settings.start(win);
  const page = preferencesPage("about:settings");
  load(win, page);
  assert.equal(page.getElementById("category-almost-arc"), null);
  win.sendList();
  await started;
  await new Promise((r) => setImmediate(r));
  assert.ok(page.getElementById("category-almost-arc"));
});

test("start sets the app icon's default", async () => {
  const win = browserWindow();
  const started = settings.start(win);
  win.sendList();
  await started;
  assert.equal(fakes.Services.prefs.defaults.get(ICON_PREF), "almost-arc");
});

// ---- the app icon tiles ----

async function iconGroup({ installed = true } = {}) {
  if (installed) fakes.IOUtils.files.set("/profile/chrome/almost-arc-app/app-icon.sh", "");
  const doc = fakeDocument({ ids: ["mainPrefPane"] });
  const ready = appIconGroup(doc, doc.getElementById("mainPrefPane"), CSS);
  await ready;
  const tiles = doc.all("hbox").find((el) => el.className === "arc-icon-choices");
  const status = doc.all("description").at(-1);
  const tile = (value) => tiles.children.find((el) => el.dataset.value === value);
  const click = async (value) => {
    tiles.dispatch("click", { target: tile(value) });
    await new Promise((r) => setImmediate(r));
  };
  return { tiles, status, tile, click };
}

test("without an install, the tiles show the current icon but are off", async () => {
  const { tiles, status, tile, click } = await iconGroup({ installed: false });
  assert.ok(tiles.hasAttribute("disabled"));
  assert.ok(tile("zen").hasAttribute("selected"));
  assert.match(status.textContent, /^Available when Almost Arc is installed/);
  await click("almost-arc");
  assert.equal(ran.length, 0);
});

test("choosing an icon runs app-icon.sh on Zen's bundle and remembers the choice", async () => {
  const { tiles, status, tile, click } = await iconGroup();
  assert.ok(!tiles.hasAttribute("disabled"));
  await click("almost-arc");
  assert.deepEqual(ran[0].arguments, [
    "/profile/chrome/almost-arc-app/app-icon.sh",
    "almost-arc",
    "/Applications/Zen.app",
  ]);
  assert.equal(ran[0].environment.ALMOST_ARC_FROM_ZEN, "1");
  assert.equal(fakes.Services.prefs.user.get(ICON_PREF), "almost-arc");
  assert.ok(tile("almost-arc").hasAttribute("selected"));
  assert.match(status.textContent, /^Done\./);

  await click("almost-arc"); // already chosen: nothing to do
  assert.equal(ran.length, 1);
});

test("a failed change keeps the old choice and gives the Terminal command", async () => {
  exitCode = 1;
  const { status, tile, click } = await iconGroup();
  await click("almost-arc");
  assert.ok(tile("zen").hasAttribute("selected"));
  assert.equal(fakes.Services.prefs.user.has(ICON_PREF), false);
  assert.equal(
    status.textContent,
    "Couldn't change it: couldn't write To do it in Terminal: " +
      'sudo "/profile/chrome/almost-arc-app/app-icon.sh" almost-arc',
  );
});
