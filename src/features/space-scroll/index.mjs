// Mouse-wheel space switching, like Arc. Zen's (a mouse's horizontal wheel over
// the sidebar, or the vertical one with Zen's modifier key) loops past the first
// space to the last, while a trackpad swipe there opens Zen's Library. This does
// all mouse-wheel switching itself: the other direction from Zen's (owner,
// 2026-11-27), a little less sensitive, no loop. Past the space next to the
// Library it opens the Library; back the other way (over the Library or the
// sidebar) closes it. Past the other end nothing happens. Trackpad swipes stay
// Zen's.

import { definePrefs, getPref } from "../../core/prefs.mjs";
import { spaceSwitcher } from "../../zen/spaces.mjs";
import { zenLibrary } from "../../zen/library.mjs";

const PREF = "almost-arc.space-scroll-edges";
// Zen: one switch per wheel event of 1+ lines, then 200 ms of nothing. Here
// (owner, 2026-11-27): 1.5 lines the same way, added up while the wheel keeps
// turning, and 300 ms between switches.
const THRESHOLD = 1.5;
const COOLDOWN_MS = 300;
const IDLE_MS = 400; // a pause this long starts the count again
const LINES = 1; // WheelEvent.DOM_DELTA_LINE: a mouse wheel (a trackpad scrolls in pixels)

/** The wheel's delta for space switching (0: not one), with Zen's checks. */
export function switchDelta(event, modifier) {
  if (event.deltaMode !== LINES) return 0;
  const vertical = event.deltaY && !event.deltaX;
  if (vertical) {
    const keys = {
      ctrl: event.ctrlKey,
      alt: event.altKey,
      shift: event.shiftKey,
      meta: event.metaKey,
    };
    if (modifier in keys && !keys[modifier]) return 0;
  }
  return (vertical ? event.deltaY : event.deltaX) || 0;
}

export default {
  name: "space scroll",

  start(win) {
    definePrefs({ [PREF]: true });
    let sum = 0;
    let sumAt = 0;
    let lastSwitch = -Infinity;

    function onWheel(event) {
      if (!getPref(PREF, true)) return; // off: Zen's own
      const spaces = spaceSwitcher(win);
      const target = event.composedTarget ?? event.target;
      if (!spaces || !target) return;
      // Over the sidebar, or over the open Library (outside the sidebar, so
      // Zen's own handler never sees it: scrolling back did nothing)
      const library = zenLibrary(win);
      const libraryOpen = Boolean(library?.isLibraryOpen);
      const overLibrary = libraryOpen && Boolean(target.closest?.("zen-library"));
      if (!win.gNavToolbox?.contains(target) && !overLibrary) return;
      const delta = switchDelta(event, spaces.modifier);
      if (!delta) return;

      // All ours: Zen's handler (capture, on the toolbox) never sees it
      event.preventDefault();
      event.stopPropagation();

      const now = Date.now();
      if (now - sumAt > IDLE_MS || Math.sign(delta) !== Math.sign(sum)) sum = 0;
      sum += delta;
      sumAt = now;
      if (Math.abs(sum) < THRESHOLD || now - lastSwitch < COOLDOWN_MS) return;
      // Zen's direction, reversed (Zen's natural scroll setting still flips it)
      const offset = (sum > 0 ? -1 : 1) * (spaces.naturalScroll ? -1 : 1);
      sum = 0;
      lastSwitch = now;
      if (spaces.busy) return;
      const at = spaces.position();
      if (!at) return;

      const towardsLibrary = library?.libraryOnRight ? offset > 0 : offset < 0;
      try {
        if (libraryOpen) {
          if (!towardsLibrary) library.close();
          return;
        }
        const to = at.index + offset;
        if (to >= 0 && to < at.count) return spaces.step(offset);
        // past the Library's end; past the other end (or no Library) stay put
        if (
          towardsLibrary &&
          library?.readySwipeOpenLibrary?.() &&
          !library.isLibrarySlightlyOpen
        ) {
          library.toggle();
        }
      } catch (err) {
        console.error("[Almost Arc] space scroll:", err);
      }
    }

    win.addEventListener("wheel", onWheel, { capture: true, passive: false });
  },
};
