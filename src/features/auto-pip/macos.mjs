// What macOS says about apps and windows, asked inside Zen through js-ctypes.
// No process is started: until 1.2.9 each app switch ran `lsappinfo` or
// `osascript`, and about 0.6 s later macOS sometimes made Zen active again, so
// Zen jumped in front of the app you'd picked (owner's logs, 2026-11-15).

const POLICY = ["Foreground", "UIElement", "BackgroundOnly"]; // NSApplicationActivationPolicy 0, 1, 2

/**
 * macOS system UI that can take the front for a moment without being a real
 * app switch (hard constraint 3): it never pops a video out.
 */
export const SYSTEM_UI = new Set([
  "com.apple.controlcenter",
  "com.apple.notificationcenterui",
  "com.apple.Spotlight",
  "com.apple.screencaptureui",
  "com.apple.screenshot.launcher",
  "com.apple.systemuiserver",
  "com.apple.dock", // Mission Control, Launchpad, the app switcher
  "com.apple.WindowManager", // Stage Manager
  "com.apple.loginwindow",
  "com.apple.SecurityAgent",
  "com.apple.UserNotificationCenter",
  "com.apple.TextInputMenuAgent",
  "com.apple.TextInputSwitcher",
  "com.apple.CharacterPaletteIM", // emoji picker
  "com.apple.PIPAgent",
]);

const ctypesModule = () =>
  ChromeUtils.importESModule("resource://gre/modules/ctypes.sys.mjs").ctypes;

// Declared once (Firefox caches the module, so the same ctypes comes back)
let objc = null;
function openObjC() {
  const ctypes = ctypesModule();
  if (objc?.ctypes === ctypes) return objc;
  ctypes.open("/System/Library/Frameworks/AppKit.framework/AppKit"); // NSWorkspace (Zen has it loaded)
  const lib = ctypes.open("/usr/lib/libobjc.A.dylib");
  const P = ctypes.voidptr_t;
  const ABI = ctypes.default_abi;
  // objc_msgSend is declared with each method's exact signature (arm64)
  const send = (ret) => lib.declare("objc_msgSend", ABI, ret, P, P);
  objc = {
    ctypes,
    cls: lib.declare("objc_getClass", ABI, P, ctypes.char.ptr),
    sel: lib.declare("sel_registerName", ABI, P, ctypes.char.ptr),
    id: send(P),
    pid: send(ctypes.int32_t),
    long: send(ctypes.long),
    str: send(ctypes.char.ptr),
  };
  return objc;
}

/**
 * The front app (NSWorkspace.frontmostApplication).
 *
 * @param {number} myPid  Zen's process id
 * @returns {{ zen: boolean, real: boolean, name: string }}  zen: Zen is still
 *   in front; real: a normal app, not system UI or a background helper
 */
export function frontApp(myPid) {
  const o = openObjC();
  const workspace = o.id(o.cls("NSWorkspace"), o.sel("sharedWorkspace"));
  const app =
    !workspace || workspace.isNull() ? null : o.id(workspace, o.sel("frontmostApplication"));
  if (!app || app.isNull()) throw new Error("no front app");
  const pid = Number(o.pid(app, o.sel("processIdentifier")));
  const policy = POLICY[Number(String(o.long(app, o.sel("activationPolicy"))))] ?? "?"; // a 64-bit ctypes value
  const id = o.id(app, o.sel("bundleIdentifier"));
  const text = !id || id.isNull() ? null : o.str(id, o.sel("UTF8String"));
  const bundle = !text || text.isNull() ? "" : text.readString();
  const zen = pid === myPid;
  return {
    zen,
    real: !zen && policy === "Foreground" && !SYSTEM_UI.has(bundle),
    name: `${bundle || `pid ${pid}`} (${policy})`,
  };
}

let cg = null;
function openCG() {
  const ctypes = ctypesModule();
  if (cg?.ctypes === ctypes) return cg;
  const CF = ctypes.open("/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation");
  const CGL = ctypes.open("/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics");
  const P = ctypes.voidptr_t;
  const ABI = ctypes.default_abi;
  const CGRect = new ctypes.StructType("CGRect", [
    { x: ctypes.double },
    { y: ctypes.double },
    { w: ctypes.double },
    { h: ctypes.double },
  ]);
  cg = {
    ctypes,
    CGRect,
    list: CGL.declare("CGWindowListCopyWindowInfo", ABI, P, ctypes.uint32_t, ctypes.uint32_t),
    rect: CGL.declare("CGRectMakeWithDictionaryRepresentation", ABI, ctypes.bool, P, CGRect.ptr),
    count: CF.declare("CFArrayGetCount", ABI, ctypes.int32_t, P), // CFIndex; counts fit in 32 bits
    at: CF.declare("CFArrayGetValueAtIndex", ABI, P, P, ctypes.long),
    get: CF.declare("CFDictionaryGetValue", ABI, P, P, P),
    num: CF.declare("CFNumberGetValue", ABI, ctypes.bool, P, ctypes.long, P),
    release: CF.declare("CFRelease", ABI, ctypes.void_t, P),
    key: {
      pid: CGL.declare("kCGWindowOwnerPID", P),
      layer: CGL.declare("kCGWindowLayer", P),
      alpha: CGL.declare("kCGWindowAlpha", P),
      bounds: CGL.declare("kCGWindowBounds", P),
    },
  };
  return cg;
}

const ON_SCREEN_ONLY = 1; // kCGWindowListOptionOnScreenOnly
const NO_DESKTOP = 16; // kCGWindowListExcludeDesktopElements
const SINT32 = 3; // kCFNumberSInt32Type
const DOUBLE = 13; // kCFNumberDoubleType

/**
 * Normal app windows on screen, front to back (CoreGraphics; positions need no
 * permission, only titles would).
 *
 * @returns {{ pid: number, rect: { x: number, y: number, w: number, h: number } }[]}
 */
export function screenWindows() {
  const c = openCG();
  const { ctypes } = c;
  const number = (dict, key, double) => {
    const value = dict && c.get(dict, key);
    if (!value || value.isNull()) return undefined;
    const out = double ? ctypes.double(0) : ctypes.int32_t(0);
    const ok = c.num(value, double ? DOUBLE : SINT32, ctypes.cast(out.address(), ctypes.voidptr_t));
    return ok ? out.value : undefined;
  };
  const list = c.list(ON_SCREEN_ONLY | NO_DESKTOP, 0);
  if (!list || list.isNull()) throw new Error("CGWindowListCopyWindowInfo returned nothing");
  const windows = [];
  try {
    for (let i = 0, n = c.count(list); i < n; i++) {
      const dict = c.at(list, i);
      const bounds = c.get(dict, c.key.bounds);
      const r = new c.CGRect();
      if (!bounds || bounds.isNull() || !c.rect(bounds, r.address())) continue;
      const layer = number(dict, c.key.layer);
      const alpha = number(dict, c.key.alpha, true);
      if (layer !== 0 || alpha === 0) continue; // menus, the Dock, invisible windows
      windows.push({ pid: number(dict, c.key.pid), rect: { x: r.x, y: r.y, w: r.w, h: r.h } });
    }
  } finally {
    c.release(list);
  }
  return windows;
}

/** The area two rectangles share. */
export function overlap(a, b) {
  const w = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
  return Math.max(0, w) * Math.max(0, h);
}
