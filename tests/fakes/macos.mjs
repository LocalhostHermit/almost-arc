// A Zen window on macOS for auto-PiP: the front app and on-screen windows
// through a fake js-ctypes, Firefox's PiP module and player windows, focus.
// Ported from 1.3.6's tests/harness.mjs. Only what the feature touches is
// faked; anything else throws, so reaching for something new fails loudly.

import { install } from "./firefox.mjs";
import autoPip from "../../src/features/auto-pip/index.mjs";
import { PIP_URL } from "../../src/zen/pip.mjs";

export const ZEN_PID = 4242;
const LOG = "/profile/almost-arc-pip-debug.log";

// Apps macOS knows about. type: NSRunningApplication.activationPolicy
// (Foreground = regular, UIElement = accessory, BackgroundOnly = prohibited).
export const APPS = {
  zen: { pid: ZEN_PID, type: "Foreground", bundle: "app.zen-browser.zen" },
  safari: { pid: 501, type: "Foreground", bundle: "com.apple.Safari" },
  finder: { pid: 502, type: "Foreground", bundle: "com.apple.finder" },
  slack: { pid: 503, type: "Foreground", bundle: "com.tinyspeck.slackmacgap" },
  controlCenter: { pid: 601, type: "UIElement", bundle: "com.apple.controlcenter" },
  notifications: { pid: 602, type: "UIElement", bundle: "com.apple.notificationcenterui" },
  spotlight: { pid: 603, type: "UIElement", bundle: "com.apple.Spotlight" },
  screenshot: { pid: 604, type: "Foreground", bundle: "com.apple.screencaptureui" },
  dock: { pid: 605, type: "UIElement", bundle: "com.apple.dock" },
  stageManager: { pid: 606, type: "UIElement", bundle: "com.apple.WindowManager" },
  emojiPicker: { pid: 607, type: "Foreground", bundle: "com.apple.CharacterPaletteIM" },
  loginWindow: { pid: 608, type: "Foreground", bundle: "com.apple.loginwindow" },
  helper: { pid: 609, type: "BackgroundOnly", bundle: "com.example.helper" },
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/**
 * Starts auto-PiP in a fake Zen window.
 * opts:
 *   platform     "macosx" (default) | "linux"
 *   prefs        user values, e.g. { "almost-arc.pip-on-blur": false }; pip-debug is on unless set
 *   front        app key or list of keys: what successive front-app lookups see (the last repeats)
 *   frontFails   the front-app lookup finds no app
 *   allForeground   every app reports a regular activation policy (tests the system UI list alone)
 *   tab          { soundplaying, muted, pictureinpicture, autoPipped }
 *   win          { windowState, isFullyOccluded, fullscreen, screenX, screenY, outerWidth, outerHeight }
 *   activeWindow "other" (default: another app has focus) | "zenWindow" | "pip"
 *   windows      on-screen windows: [{ app, x, y, w, h }], a list of those for successive
 *                looks (the last repeats), or "fail". Default: Zen isn't on screen.
 *   openOnToggle an AutoToggle opens a PiP window for the tab (default true)
 *   oldPlayer    PiP windows lack closeFromForeground() (older Firefox)
 */
export async function loadAutoPip(opts = {}) {
  const o = {
    platform: "macosx",
    prefs: {},
    front: "safari",
    tab: {},
    win: {},
    activeWindow: "other",
    windows: null,
    openOnToggle: true,
    ...opts,
  };
  const fakes = install();
  const prefs = fakes.Services.prefs;
  for (const [k, v] of Object.entries({ "almost-arc.pip-debug": true, ...o.prefs })) {
    prefs.setBoolPref(k, v);
  }
  const fronts = [].concat(o.front);
  let lastFront = fronts[0];
  // fresh per test: the debug timeline wraps its receiveMessage
  const LauncherParent = class {
    receiveMessage(message) {
      return `handled ${message.name}`;
    }
  };
  const calls = { front: 0, windows: 0, released: 0, subprocess: [] };
  const toggles = [];

  // ---- macOS through a fake js-ctypes ----
  function frontApp() {
    calls.front++;
    if (o.frontFails) return null;
    const key = fronts.length > 1 ? fronts.shift() : fronts[0];
    lastFront = key;
    return APPS[key];
  }
  function cgWindowList() {
    calls.windows++;
    if (o.windows === "fail") throw new Error("CGWindowListCopyWindowInfo failed");
    const zenRect = { x: win.screenX, y: win.screenY, w: win.outerWidth, h: win.outerHeight };
    let list = o.windows ?? [{ app: lastFront, ...zenRect }]; // Zen not on this desktop
    if (Array.isArray(list[0])) list = o.windows.length > 1 ? o.windows.shift() : o.windows[0];
    return list.map((w) => ({
      pid: APPS[w.app].pid,
      layer: w.layer ?? 0,
      alpha: 1,
      b: { X: w.x, Y: w.y, Width: w.w, Height: w.h },
    }));
  }
  // CF objects are plain JS values; pointers are { isNull, v }
  const ptr = (v) => ({ v, isNull: () => v == null });
  const KEYS = {
    kCGWindowOwnerPID: "pid",
    kCGWindowLayer: "layer",
    kCGWindowAlpha: "alpha",
    kCGWindowBounds: "b",
  };
  const scalar =
    () =>
    (v = 0) => {
      const c = { value: v, address: () => c };
      return c;
    };
  const NATIVE = {
    CGWindowListCopyWindowInfo: (options) => {
      calls.cgOptions = options;
      return ptr(cgWindowList());
    },
    CGRectMakeWithDictionaryRepresentation: (d, out) => {
      Object.assign(out, { x: d.v.X, y: d.v.Y, w: d.v.Width, h: d.v.Height });
      return true;
    },
    CFArrayGetCount: (a) => a.v.length,
    CFArrayGetValueAtIndex: (a, i) => ptr(a.v[i]),
    CFDictionaryGetValue: (d, k) => ptr(d.v[k]),
    CFNumberGetValue: (n, _type, out) => {
      out.value = n.v;
      return true;
    },
    CFRelease: () => calls.released++,
    objc_getClass: (name) => ptr(name === "NSWorkspace" ? { cls: name } : null),
    sel_registerName: (name) => name,
  };
  // objc_msgSend is declared once per return type: each selector must use the right one
  const SELECTORS = {
    sharedWorkspace: "void*",
    frontmostApplication: "void*",
    bundleIdentifier: "void*",
    processIdentifier: "int32",
    activationPolicy: "long",
    UTF8String: "char*",
  };
  const msgSend = (ret) => (self, sel) => {
    const want = SELECTORS[sel];
    if (!want) throw new Error(`unexpected selector ${sel}`);
    const got = ret === ctypes.int32_t ? "int32" : ret === ctypes.char.ptr ? "char*" : ret;
    if (got !== want) throw new Error(`${sel} sent with return type ${got}, needs ${want}`);
    const v = self.v;
    switch (sel) {
      case "sharedWorkspace":
        return ptr(v.cls ? { ws: true } : null);
      case "frontmostApplication":
        return ptr(frontApp());
      case "processIdentifier":
        return v.pid;
      case "activationPolicy":
        return { Foreground: 0, UIElement: 1, BackgroundOnly: 2 }[
          o.allForeground ? "Foreground" : v.type
        ];
      case "bundleIdentifier":
        return ptr(v.bundle ? { str: v.bundle } : null);
      case "UTF8String":
        return { isNull: () => false, readString: () => v.str };
    }
  };
  const ctypes = {
    default_abi: "abi",
    voidptr_t: "void*",
    uint32_t: "u32",
    int32_t: scalar(),
    long: "long",
    bool: "bool",
    void_t: "void",
    char: { ptr: "char-ptr" },
    double: scalar(),
    cast: (x) => x,
    StructType: function () {
      const T = function () {
        const r = { x: 0, y: 0, w: 0, h: 0, address: () => r };
        return r;
      };
      T.ptr = "ptr";
      return T;
    },
    open: () => ({
      declare(name, _abi, ret) {
        if (name === "objc_msgSend") return msgSend(ret);
        if (name in KEYS) return KEYS[name];
        if (!(name in NATIVE)) throw new Error(`unexpected symbol ${name}`);
        return NATIVE[name];
      },
    }),
  };
  // Nothing may start a process on an app switch; any attempt is recorded and fails
  const Subprocess = {
    async call({ command }) {
      calls.subprocess.push(command);
      throw new Error(`unexpected command ${command}`);
    },
  };

  // ---- the tab, its video, PiP players ----
  const autoPipped = new WeakMap();
  const winToBrowser = new WeakMap();
  const pipList = [];
  // Firefox's record of tabs with a PiP open. Only Firefox's close paths clear
  // it; the player's window.close() does not.
  const firefoxPipTabs = new Map();
  const makePip = (owner) => {
    const w = {
      document: { documentURI: PIP_URL },
      closed: false,
      close() {
        this.closed = true;
        pipList.splice(pipList.indexOf(this), 1);
      },
    };
    if (!o.oldPlayer) {
      // player.js: closeSinglePipWindow({ reason: "Foregrounded" })
      w.closeFromForeground = () => {
        if (owner) {
          const n = (firefoxPipTabs.get(owner) || 1) - 1;
          if (n > 0) firefoxPipTabs.set(owner, n);
          else firefoxPipTabs.delete(owner);
        }
        w.close();
      };
    }
    pipList.push(w);
    if (owner) {
      winToBrowser.set(w, owner);
      firefoxPipTabs.set(owner, (firefoxPipTabs.get(owner) || 0) + 1);
    }
    return w;
  };
  const tabAttrs = new Set();
  if (o.tab.soundplaying !== false) tabAttrs.add("soundplaying");
  if (o.tab.pictureinpicture) tabAttrs.add("pictureinpicture");
  const browser = {
    audioMuted: Boolean(o.tab.muted),
    browsingContext: {
      currentWindowGlobal: {
        getActor: (name) => ({
          sendAsyncMessage(message) {
            toggles.push(`${name}:${message}`);
            if (o.openOnToggle) makePip(browser);
          },
        }),
      },
    },
  };
  if (o.tab.autoPipped) autoPipped.set(browser, {});
  const tab = { hasAttribute: (a) => tabAttrs.has(a) };

  const listeners = {};
  const win = {
    STATE_MINIMIZED: 2,
    STATE_NORMAL: 3,
    windowState: o.win.windowState ?? 3,
    isFullyOccluded: Boolean(o.win.isFullyOccluded),
    screenX: o.win.screenX ?? 0,
    screenY: o.win.screenY ?? 25,
    outerWidth: o.win.outerWidth ?? 1512,
    outerHeight: o.win.outerHeight ?? 920,
    AppConstants: { platform: o.platform },
    document: { fullscreenElement: o.win.fullscreen ? {} : null },
    gBrowser: { selectedBrowser: browser, selectedTab: tab },
    addEventListener: (type, fn) => (listeners[type] ||= []).push(fn),
    setTimeout: (...args) => setTimeout(...args),
    clearTimeout: (id) => clearTimeout(id),
  };
  const otherZenWindow = { document: { documentURI: "chrome://browser/content/browser.xhtml" } };
  Object.assign(fakes.Services, {
    appinfo: { processID: ZEN_PID },
    wm: {
      *getEnumerator() {
        yield win;
        yield* [...pipList];
      },
    },
    focus: {
      get activeWindow() {
        if (o.activeWindow === "zenWindow") return otherZenWindow;
        if (o.activeWindow === "pip") return pipList[0] ?? makePip(null);
        return null;
      },
    },
    ww: { registerNotification() {}, unregisterNotification() {} },
  });
  globalThis.ChromeUtils = {
    importESModule(url) {
      if (url.endsWith("Subprocess.sys.mjs")) return { Subprocess };
      if (url.endsWith("ctypes.sys.mjs")) return { ctypes };
      if (url.endsWith("PictureInPicture.sys.mjs")) {
        return {
          PictureInPicture: {
            weakAutoPipBrowserToParent: autoPipped,
            weakWinToBrowser: winToBrowser,
          },
          PictureInPictureLauncherParent: LauncherParent,
        };
      }
      throw new Error(`unexpected module ${url}`);
    },
  };

  autoPip.start(win);
  await settle();

  const fire = (type) => Promise.all((listeners[type] ?? []).map((fn) => fn({ type })));
  const logs = () =>
    (fakes.IOUtils.files.get(LOG) ?? "")
      .split("\n")
      .filter(Boolean)
      .map((line) => line.replace(/^\S+\s+/, ""));
  return {
    toggles,
    calls,
    prefs,
    pipList,
    browser,
    get logs() {
      return logs();
    },
    lastLog: () => logs().at(-1) ?? "",
    /** macOS reports Zen fully covered (true) or not. */
    cover(on = true) {
      win.isFullyOccluded = on;
      fire("occlusionstatechange");
    },
    /** Zen minimized to the Dock (true) or restored. */
    minimize(on = true) {
      win.windowState = on ? win.STATE_MINIMIZED : win.STATE_NORMAL;
      fire("sizemodechange");
    },
    /** Firefox's PiP launcher actor class (the debug timeline wraps its receiveMessage). */
    LauncherParent,
    /** A message from this window's page to Firefox's PiP launcher. */
    pipMessage(name, data = {}) {
      const actor = Object.create(LauncherParent.prototype);
      actor.browsingContext = { top: { embedderElement: { documentGlobal: win } } };
      return actor.receiveMessage({ name, data });
    },
    /** Firefox still thinks this tab has a PiP open (tab switching won't auto-PiP it). */
    get tabStuckInPip() {
      return firefoxPipTabs.has(browser) && !pipList.some((w) => winToBrowser.get(w) === browser);
    },
    /** Another app or desktop took focus; resolves when the feature has decided. */
    async deactivate() {
      await fire("deactivate");
      await settle();
    },
    /** Deactivate, and come back before the front-app lookup finishes. */
    async deactivateThenReturnQuickly() {
      const pending = fire("deactivate");
      fire("activate");
      await pending;
      await settle();
    },
    /** Zen came back to the front. */
    activate: () => fire("activate"),
    /** A PiP window that was already open (another video, or opened by hand). */
    existingPip: (owner = browser) => makePip(owner),
    get hasListeners() {
      return Boolean(listeners.activate || listeners.deactivate);
    },
  };
}
