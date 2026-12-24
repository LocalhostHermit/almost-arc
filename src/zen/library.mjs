// Zen's Library (spaces, routing, downloads ...), the panel a trackpad swipe
// past the first space opens. Loaded once per window; null if this Zen has none.

const loaded = new WeakMap();

/** Zen's ZenLibrary for this window, or null. */
export function zenLibrary(win) {
  if (!loaded.has(win)) {
    let library = null;
    try {
      // "current": the window's own copy (ChromeUtils, called from the window)
      library =
        ChromeUtils.importESModule("moz-src:///zen/library/ZenLibrary.mjs", { global: "current" })
          .ZenLibrary ?? null;
    } catch {
      // this Zen has no Library
    }
    loaded.set(win, library);
  }
  return loaded.get(win);
}
