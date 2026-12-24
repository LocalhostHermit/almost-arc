// The new-release notice: which version is offered on which channel, how often
// it asks GitHub, and the Update button.

import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { install, fakeWindow } from "./fakes/firefox.mjs";
import notices, { check } from "../src/features/notices/index.mjs";
import { newer, newestOf } from "../src/features/notices/versions.mjs";

const INSTALL_FILE = "/profile/chrome/almost-arc-install.json";
const now = () => Math.floor(Date.now() / 1000);
const settle = async () => {
  for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r));
};

let fakes;
beforeEach(() => {
  fakes = install();
});

/**
 * A window after its first check. opts:
 *   install   almost-arc-install.json, or null (Sine: no file)
 *   release   tag of the latest Release
 *   tags      all tags
 *   prefs     user pref values
 *   offline   fetch fails
 *   commands  which almost-arc paths exist (default: /usr/local/bin/almost-arc)
 *   exitCode  what the update exits with (default 0); "throw": it can't start
 */
async function run(opts = {}) {
  const o = {
    install: { version: "1.1.8", method: "cli", channel: "release", dir: "/x" },
    release: "v1.1.8",
    tags: ["v1.1.8", "v1.1.7"],
    prefs: {},
    commands: ["/usr/local/bin/almost-arc"],
    ...opts,
  };
  const prefs = fakes.Services.prefs;
  for (const [name, value] of Object.entries(o.prefs)) {
    if (typeof value === "boolean") prefs.setBoolPref(name, value);
    else if (typeof value === "number") prefs.setIntPref(name, value);
    else prefs.setStringPref(name, value);
  }
  if (o.install) fakes.IOUtils.files.set(INSTALL_FILE, JSON.stringify(o.install));
  for (const command of o.commands) fakes.IOUtils.files.set(command, "");

  const ran = [];
  const restarted = [];
  const copied = [];
  Object.assign(fakes.Services, {
    dirsvc: { get: () => ({ path: "/Users/me" }) },
    appinfo: { invalidateCachesOnRestart: () => restarted.push("invalidateCaches") },
    startup: { quit: (flags) => restarted.push(`quit:${flags}`) },
  });
  globalThis.Ci = {
    nsIFile: {},
    nsIClipboardHelper: {},
    nsIAppStartup: { eAttemptQuit: 2, eRestart: 16 },
  };
  globalThis.Cc = {
    "@mozilla.org/widget/clipboardhelper;1": {
      getService: () => ({ copyString: (text) => copied.push(text) }),
    },
  };
  globalThis.ChromeUtils = {
    importESModule: () => ({
      Subprocess: {
        async call(options) {
          ran.push(options);
          if (o.exitCode === "throw") throw new Error("can't start");
          let sent = false;
          return {
            stdout: { readString: async () => (sent ? "" : ((sent = true), "update output\n")) },
            wait: async () => ({ exitCode: o.exitCode ?? 0 }),
            kill() {},
          };
        },
      },
    }),
  };

  const win = fakeWindow();
  const timers = [];
  win.setTimeout = (fn) => timers.push(fn);
  win.clearTimeout = () => {};
  const fetched = [];
  win.fetch = async (url) => {
    fetched.push(url);
    if (o.offline) throw new Error("offline");
    const body = url.includes("/releases/latest")
      ? { tag_name: o.release }
      : url.includes("/tags")
        ? o.tags.map((name) => ({ name }))
        : null;
    return { ok: Boolean(body), json: async () => body };
  };
  const opened = [];
  win.openTrustedLinkIn = (url) => opened.push(url);
  const shown = []; // in the bar now
  const all = []; // every notice shown
  win.gNotificationBox = {
    PRIORITY_INFO_MEDIUM: 2,
    PRIORITY_WARNING_MEDIUM: 5,
    getNotificationWithValue: (id) => shown.find((n) => n.id === id) ?? null,
    removeNotification: (n) => shown.splice(shown.indexOf(n), 1),
    appendNotification: async (id, { label, priority }, buttons) => {
      const entry = { id, label, priority, buttons };
      all.push(entry);
      shown.push(entry);
    },
  };

  notices.start(win);
  for (const fn of timers.splice(0)) fn();
  await settle();

  const current = () => shown.at(-1);
  return {
    all,
    fetched,
    ran,
    restarted,
    copied,
    opened,
    current,
    labels: () => current().buttons.map((b) => b.label),
    prefs,
    async click(label) {
      const button = current()?.buttons.find((b) => b.label === label);
      assert.ok(button, `no "${label}" button on: ${current()?.label}`);
      const kept = button.callback();
      await settle();
      return kept;
    },
  };
}

describe("versions", () => {
  test("a Release comes after its betas, and before the next version's", () => {
    assert.ok(newer("1.2.10-beta.2", "1.2.10-beta.1"));
    assert.ok(newer("1.2.10-beta.10", "1.2.10-beta.3"));
    assert.ok(newer("1.2.10", "1.2.10-beta.4"));
    assert.ok(newer("1.2.11-beta.1", "1.2.10"));
    assert.ok(newer("1.1.10", "1.1.9"));
    assert.ok(!newer("1.1.9", "1.1.9"));
  });
  test("only X.Y.Z and X.Y.Z-beta.N count", () => {
    assert.equal(
      newestOf(["v1.1.9", "v1.1.10", "v1.2.0-rc", "latest", "v1.2.8-linux.6"]),
      "1.1.10",
    );
    assert.equal(newestOf([]), "");
  });
});

describe("release channel (Homebrew, the .pkg, curl, git)", () => {
  test("newer Release: shows the notice", async () => {
    const r = await run({ install: { version: "1.1.7", method: "cli", channel: "release" } });
    assert.equal(r.all.length, 1);
    assert.equal(r.current().label, "Almost Arc 1.1.8 is out (you have 1.1.7).");
    assert.deepEqual(r.labels(), ["Update", "What's new", "Skip this version"]);
  });
  test("ignores newer betas (tags without a Release)", async () => {
    const r = await run({ tags: ["v1.1.9", "v1.1.8"] });
    assert.equal(r.all.length, 0);
    assert.ok(r.fetched.every((url) => url.includes("/releases/latest")));
  });
  test("up to date, or on a beta newer than the Release: no notice", async () => {
    assert.equal((await run()).all.length, 0);
    fakes = install();
    const r = await run({ install: { version: "1.1.9", method: "cli" } });
    assert.equal(r.all.length, 0);
  });
  test("on a beta, the Release it leads to is newer", async () => {
    const r = await run({
      install: { version: "1.2.10-beta.4", method: "cli" },
      release: "v1.2.10",
    });
    assert.match(r.current().label, /1\.2\.10 is out/);
  });
  test("installs from before 1.1.9 (no channel) count as release", async () => {
    const r = await run({ install: { version: "1.1.7", method: "cli" }, tags: ["v1.2.0"] });
    assert.match(r.current().label, /1\.1\.8 is out/);
  });
  test("What's new opens the release page and keeps the notice", async () => {
    const r = await run({ install: { version: "1.1.7", method: "cli" } });
    assert.equal(await r.click("What's new"), true);
    assert.deepEqual(r.opened, [
      "https://github.com/localhosthermit/Almost-Arc/releases/tag/v1.1.8",
    ]);
  });
});

describe("beta channel (installed with --beta)", () => {
  const beta = (version) => ({ version, method: "cli", channel: "beta" });
  test("newest beta tag wins, and Update runs almost-arc update --beta", async () => {
    const r = await run({
      install: beta("1.2.10-beta.1"),
      tags: ["v1.2.9", "v1.2.10-beta.2", "v1.2.10-beta.10", "v1.2.10-beta.3", "v1.2.8-linux.6"],
    });
    assert.equal(r.current().label, "Almost Arc 1.2.10-beta.10 is out (you have 1.2.10-beta.1).");
    assert.ok(r.fetched.every((url) => url.includes("/tags")));
    await r.click("Update");
    assert.deepEqual(r.ran[0].arguments, ["update", "--beta"]);
  });
  test("Linux builds are never offered", async () => {
    const r = await run({ install: beta("1.2.8"), tags: ["v1.2.8-linux.6", "v1.2.8"] });
    assert.equal(r.all.length, 0);
  });
  test("keeps its own cache, separate from the release channel", async () => {
    const r = await run({
      install: beta("1.1.8"),
      tags: ["v1.1.9"],
      prefs: { "almost-arc.update-last-check": now(), "almost-arc.update-latest": "1.1.8" },
    });
    assert.equal(r.fetched.length, 1);
    assert.equal(r.prefs.user.get("almost-arc.update-latest-beta"), "1.1.9");
    assert.equal(r.prefs.user.get("almost-arc.update-latest"), "1.1.8");
  });
});

describe("when it asks GitHub", () => {
  test("within a day, for the same installed version: uses the saved answer", async () => {
    const r = await run({
      install: { version: "1.1.7", method: "cli" },
      prefs: {
        "almost-arc.update-last-check": now() - 3600,
        "almost-arc.update-latest": "1.1.8",
        "almost-arc.update-last-check-version": "1.1.7",
      },
    });
    assert.equal(r.fetched.length, 0);
    assert.equal(r.all.length, 1);
  });
  test("after a day: asks again", async () => {
    const r = await run({ prefs: { "almost-arc.update-last-check": now() - 90000 } });
    assert.equal(r.fetched.length, 1);
  });
  test("after an update: asks again, even within the day", async () => {
    const r = await run({
      install: { version: "1.2.10-beta.4", method: "cli", channel: "beta" },
      tags: ["v1.2.10-beta.4", "v1.2.9"],
      prefs: {
        "almost-arc.update-last-check-beta": now() - 600,
        "almost-arc.update-latest-beta": "1.2.10",
        "almost-arc.update-last-check-beta-version": "1.2.9",
      },
    });
    assert.equal(r.fetched.length, 1);
    assert.equal(r.all.length, 0, "1.2.10 isn't out");
    assert.equal(r.prefs.user.get("almost-arc.update-latest-beta"), "1.2.10-beta.4");
  });
  test("Sine install (no install file): never asks", async () => {
    assert.equal((await run({ install: null })).fetched.length, 0);
  });
  test("turned off: never asks", async () => {
    const r = await run({
      install: { version: "1.1.7", method: "cli" },
      prefs: { "almost-arc.update-notice": false },
    });
    assert.equal(r.fetched.length, 0);
    assert.equal(r.all.length, 0);
  });
  test("offline: no notice, no error", async () => {
    const r = await run({ install: { version: "1.1.7", method: "cli" }, offline: true });
    assert.equal(r.all.length, 0);
  });
});

describe("when it shows", () => {
  test("Skip this version: not shown for that version", async () => {
    const r = await run({
      install: { version: "1.1.7", method: "cli" },
      prefs: { "almost-arc.update-skip": "1.1.8" },
    });
    assert.equal(r.all.length, 0);
  });
  test("Skip this version remembers it", async () => {
    const r = await run({ install: { version: "1.1.7", method: "cli" } });
    await r.click("Skip this version");
    assert.equal(r.prefs.user.get("almost-arc.update-skip"), "1.1.8");
  });
  test("one window per session", async () => {
    const r = await run({ install: { version: "1.1.7", method: "cli" } });
    assert.equal(r.all.length, 1);
    const second = [];
    await check({
      fetch: async () => {
        throw new Error("offline");
      },
      gNotificationBox: {
        getNotificationWithValue: () => null,
        appendNotification: async (id) => second.push(id),
      },
    });
    assert.deepEqual(second, []);
  });
});

describe("Update button", () => {
  const older = { install: { version: "1.1.7", method: "cli", channel: "release" } };

  test("runs almost-arc update in the background, Zen open allowed, no password prompts", async () => {
    const r = await run(older);
    assert.equal(await r.click("Update"), true, "keeps the notice while it works");
    assert.equal(r.ran.length, 1);
    assert.equal(r.ran[0].command, "/usr/local/bin/almost-arc");
    assert.deepEqual(r.ran[0].arguments, ["update"]);
    assert.equal(r.ran[0].environment.ALMOST_ARC_FROM_ZEN, "1");
    assert.match(r.ran[0].environment.PATH, /\/opt\/homebrew\/bin/);
    assert.equal(fakes.IOUtils.files.get("/profile/almost-arc-update.log"), "update output\n");
  });
  test("shows progress, then offers Restart Zen, which clears the startup cache", async () => {
    const r = await run(older);
    await r.click("Update");
    assert.ok(r.all.some((n) => n.label === "Updating Almost Arc to 1.1.8…"));
    assert.equal(r.current().label, "Almost Arc 1.1.8 is installed. Restart Zen to use it.");
    assert.deepEqual(r.labels(), ["Restart Zen", "What's new"]);
    await r.click("Restart Zen");
    assert.deepEqual(r.restarted, ["invalidateCaches", "quit:18"]);
  });
  test("Homebrew's almost-arc comes first", async () => {
    const r = await run({
      ...older,
      commands: ["/opt/homebrew/bin/almost-arc", "/usr/local/bin/almost-arc"],
    });
    await r.click("Update");
    assert.equal(r.ran[0].command, "/opt/homebrew/bin/almost-arc");
  });
  test("curl install without the /usr/local/bin link: ~/.almost-arc/bin", async () => {
    const r = await run({ ...older, commands: ["/Users/me/.almost-arc/bin/almost-arc"] });
    await r.click("Update");
    assert.equal(r.ran[0].command, "/Users/me/.almost-arc/bin/almost-arc");
  });
  test("git install: git pull and ./install.sh in its folder", async () => {
    const r = await run({
      install: { version: "1.1.7", method: "git", dir: "/Users/me/Almost-Arc" },
    });
    await r.click("Update");
    assert.equal(r.ran[0].command, "/bin/bash");
    assert.match(r.ran[0].arguments[1], /git pull --ff-only && \.\/install\.sh/);
    assert.equal(r.ran[0].arguments[3], "/Users/me/Almost-Arc");
  });
  test("fails: the Terminal command, with Copy command", async () => {
    const r = await run({ ...older, exitCode: 1 });
    await r.click("Update");
    assert.match(r.current().label, /^Couldn't update Almost Arc \(exit code 1;/);
    assert.match(r.current().label, /run in Terminal: almost-arc update$/);
    assert.deepEqual(r.labels(), ["Copy command", "What's new"]);
    await r.click("Copy command");
    assert.deepEqual(r.copied, ["almost-arc update"]);
    assert.equal(r.restarted.length, 0);
  });
  test("can't start: same fallback", async () => {
    const r = await run({ ...older, exitCode: "throw" });
    await r.click("Update");
    assert.match(r.current().label, /^Couldn't update Almost Arc \(can't start\)/);
  });
  test("no almost-arc command: fallback, nothing run", async () => {
    const r = await run({ ...older, commands: [] });
    await r.click("Update");
    assert.equal(r.ran.length, 0);
    assert.match(r.current().label, /the almost-arc command wasn't found/);
  });
  test("clicking Update twice runs it once; one notice in the bar at a time", async () => {
    const r = await run(older);
    const update = r.current().buttons[0];
    update.callback();
    update.callback();
    await settle();
    assert.equal(r.ran.length, 1);
    assert.equal(r.all.filter((n) => n === r.current()).length, 1);
  });
});
