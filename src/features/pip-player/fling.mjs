// Fling the Picture-in-Picture player to a corner, like Arc. A two-finger swipe
// over it, or letting go of a drag while moving fast, sends it to the screen
// corner in that direction. Let go slowly and it stays where you put it;
// dropped partly off the screen, it slides back to the nearest edge. One swipe
// is one move. Mouse wheels that scroll by lines don't move it.

import { definePrefs, getPref } from "../../core/prefs.mjs";
import { debugLog } from "../../core/log.mjs";

const PREF = "almost-arc.pip-flick";
const TRIGGER = 40; // swipe distance (px of scroll) before it moves
const AXIS = 0.4; // how diagonal a swipe must be to pick both a side and top or bottom (0-1)
const MARGIN = 16; // gap from the screen edge (px)
const GLIDE_MS = 400;
const SWIPE_END_MS = 120; // this long without scroll events ends a swipe
const FLING = 0.5; // px/ms the pointer moves as you let go of a drag: a fling
const RECENT_MS = 100; // the time before letting go that counts for that speed
const DRAG_MIN = 3; // px the pointer moves before a press becomes a drag (else a click)
const PIXELS = 0; // WheelEvent.DOM_DELTA_PIXEL: a trackpad or Magic Mouse; a wheel scrolls by lines

// Keeping the size after letting go. With the cursor at a screen edge, macOS's
// window tiling can shrink the window to a sliver while it slides back
// (owner's log, 1.2.7). macOS animates it over ~300 ms and undoes a resize made
// during it (1.2.8 log: 3 tries used up in 50 ms), so: wait until the size has
// stopped changing, then restore once.
const KEEP_MS = 3000; // how long after letting go to guard the size
const STILL_MS = 200; // restore once the size has stopped changing this long
const SLIVER = 100; // px: macOS's squash leaves a side this small (33 × 58); a size you set is kept
const MAX_FIXES = 3;

// Controls keep their clicks; anywhere else on the video drags the window
const INTERACTIVE = "button, input, select, textarea, a, label, [role], #scrubber, .control-item";

// We move the window ourselves instead of letting macOS drag it: during a native
// drag Zen hears nothing (no speed, no release), and macOS tiles a window dragged
// against a screen edge, which squashes it. -moz-window-dragging is chrome-only:
// Firefox drops it from a data: author sheet (1.2.5-1.2.7) and from inline
// styles (1.2.8). A user sheet may use it, and its !important beats player.css.
const NO_NATIVE_DRAG =
  "#controls, #controls-bottom-gradient, body { -moz-window-dragging: no-drag !important; }";

/** Starts fast, settles gently. */
const ease = (t) => 1 - (1 - t) ** 3;

export default {
  name: "PiP fling",

  start(win) {
    definePrefs({ [PREF]: true });
    if (!getPref(PREF, true)) return;
    const log = debugLog("pip");
    const now = () => win.performance.now();
    let glideFrame = 0;
    let drag = null; // { id, px, py, wx, wy, w, h, moved, samples: [[time, x, y]] }
    let keep = null; // { w, h, until, fixes, timer }

    function slideTo(x, y) {
      log(`[fling] slide to ${x},${y} from ${win.screenX},${win.screenY}`);
      win.cancelAnimationFrame(glideFrame);
      const from = [win.screenX, win.screenY];
      const start = now();
      const step = (time) => {
        const t = Math.min(1, (time - start) / GLIDE_MS);
        const e = ease(t);
        win.moveTo(
          Math.round(from[0] + (x - from[0]) * e),
          Math.round(from[1] + (y - from[1]) * e),
        );
        glideFrame = t < 1 ? win.requestAnimationFrame(step) : 0;
      };
      glideFrame = win.requestAnimationFrame(step);
    }
    const stopGlide = () => {
      win.cancelAnimationFrame(glideFrame);
      glideFrame = 0;
    };

    /** To the corner in that direction; an axis the move didn't pick keeps its current side. */
    function glide(dirX, dirY) {
      const s = win.screen;
      const w = win.outerWidth;
      const h = win.outerHeight;
      const left = s.availLeft + MARGIN;
      const right = s.availLeft + s.availWidth - w - MARGIN;
      const top = s.availTop + MARGIN;
      const bottom = s.availTop + s.availHeight - h - MARGIN;
      const onLeft = win.screenX + w / 2 < s.availLeft + s.availWidth / 2;
      const onTop = win.screenY + h / 2 < s.availTop + s.availHeight / 2;
      slideTo(
        dirX < 0 ? left : dirX > 0 ? right : onLeft ? left : right,
        dirY < 0 ? top : dirY > 0 ? bottom : onTop ? top : bottom,
      );
    }

    /** Where it should be to be fully on screen (no monitor past the edge). */
    function onScreen(w = win.outerWidth, h = win.outerHeight) {
      const s = win.screen;
      const clamp = (v, min, max) => (v < min ? min + MARGIN : v > max ? max - MARGIN : v);
      return [
        clamp(win.screenX, s.availLeft, s.availLeft + s.availWidth - w),
        clamp(win.screenY, s.availTop, s.availTop + s.availHeight - h),
      ];
    }
    function slideOnScreen() {
      const [x, y] = onScreen();
      if (x !== win.screenX || y !== win.screenY) slideTo(x, y);
    }

    function guardSize() {
      if (!keep || drag || now() > keep.until) return;
      if (win.outerWidth === keep.w && win.outerHeight === keep.h) return;
      stopGlide(); // a slide can't win against macOS's resize
      win.cancelAnimationFrame(keep.timer);
      const k = keep;
      const changed = now();
      const tick = (time) => {
        if (keep !== k || drag) return;
        if (time - changed < STILL_MS) {
          k.timer = win.requestAnimationFrame(tick);
          return;
        }
        k.timer = 0;
        if (win.outerWidth === k.w && win.outerHeight === k.h) return;
        // resized by you, not macOS's squash: kept, and the guard stops
        if (Math.min(win.outerWidth, win.outerHeight) >= SLIVER) {
          log(`[fling] size: now ${win.outerWidth}x${win.outerHeight}, kept (not a squash)`);
          keep = null;
          slideOnScreen(); // finish what the resize interrupted
          return;
        }
        if (k.fixes++ >= MAX_FIXES) {
          log("[fling] size: gave up restoring");
          keep = null;
          return;
        }
        log(
          `[fling] size: ${win.outerWidth}x${win.outerHeight} after letting go, restoring ${k.w}x${k.h}`,
        );
        win.resizeTo(k.w, k.h);
        win.moveTo(...onScreen(k.w, k.h));
      };
      k.timer = win.requestAnimationFrame(tick);
    }

    // ---- trackpad swipes ----
    let swipe = "idle"; // "idle" | "swipe" | "done" (the rest of a swipe, and its momentum)
    let sumX = 0;
    let sumY = 0;
    let lastSize = 0;
    let swipeEnd = 0;
    function onWheel(event) {
      // to tell mice from trackpads
      log(`[fling] wheel mode=${event.deltaMode} dx=${event.deltaX} dy=${event.deltaY}`);
      if (event.deltaMode !== PIXELS) return; // a mouse wheel: not a swipe
      event.preventDefault();
      event.stopPropagation();
      const dx = -event.deltaX; // the way the fingers moved
      const dy = -event.deltaY;
      const size = Math.hypot(dx, dy);
      // a fresh swipe while the last one's momentum still fades
      if (swipe === "done" && size > 4 && size > 2 * lastSize) swipe = "idle";
      lastSize = size;
      win.clearTimeout(swipeEnd);
      swipeEnd = win.setTimeout(() => (swipe = "idle"), SWIPE_END_MS);
      if (swipe === "done") return;
      if (swipe === "idle") {
        swipe = "swipe";
        sumX = sumY = 0;
      }
      sumX += dx;
      sumY += dy;
      const distance = Math.hypot(sumX, sumY);
      if (distance < TRIGGER) return;
      swipe = "done";
      glide(
        Math.abs(sumX) >= AXIS * distance ? Math.sign(sumX) : 0,
        Math.abs(sumY) >= AXIS * distance ? Math.sign(sumY) : 0,
      );
    }

    // ---- click and drag ----
    const root = win.document.documentElement;
    function onDown(event) {
      if (event.button !== 0 || drag || event.target?.closest?.(INTERACTIVE)) return;
      drag = {
        id: event.pointerId,
        px: event.screenX,
        py: event.screenY,
        wx: win.screenX,
        wy: win.screenY,
        w: win.outerWidth,
        h: win.outerHeight,
        moved: false,
        samples: [[now(), event.screenX, event.screenY]],
      };
      if (keep) win.cancelAnimationFrame(keep.timer);
      keep = null;
      try {
        root.setPointerCapture(event.pointerId);
      } catch {
        // the pointer is already gone
      }
    }
    function onMove(event) {
      if (!drag || event.pointerId !== drag.id) return;
      const dx = event.screenX - drag.px;
      const dy = event.screenY - drag.py;
      if (!drag.moved) {
        if (Math.hypot(dx, dy) < DRAG_MIN) return;
        drag.moved = true;
        stopGlide(); // grabbed mid-glide
        drag.wx = win.screenX;
        drag.wy = win.screenY;
      }
      const time = now();
      drag.samples.push([time, event.screenX, event.screenY]);
      while (drag.samples.length > 2 && drag.samples[1][0] < time - 2 * RECENT_MS)
        drag.samples.shift();
      win.moveTo(Math.round(drag.wx + dx), Math.round(drag.wy + dy));
    }
    function onUp(event) {
      if (!drag || event.pointerId !== drag.id) return;
      const d = drag;
      drag = null;
      try {
        root.releasePointerCapture(event.pointerId);
      } catch {
        // already released
      }
      if (!d.moved) return; // a click
      // Cancelled (the system took the pointer): stop following, move nothing.
      // It only slides back when you let go of the button.
      if (event.type !== "pointerup") return log(`[fling] drag: ${event.type}, stopped following`);
      // how fast the pointer moved over the last RECENT_MS (0 if held still)
      const time = now();
      const ref = d.samples.find(([t]) => t >= time - RECENT_MS);
      let vx = 0;
      let vy = 0;
      if (ref) {
        const dt = Math.max(time - ref[0], 16);
        vx = (event.screenX - ref[1]) / dt;
        vy = (event.screenY - ref[2]) / dt;
      }
      const speed = Math.hypot(vx, vy);
      log(
        `[fling] let go: ${speed.toFixed(2)} px/ms, window ${win.screenX},${win.screenY} ${win.outerWidth}x${win.outerHeight}`,
      );
      keep = { w: d.w, h: d.h, until: time + KEEP_MS, fixes: 0, timer: 0 };
      if (event.metaKey) return; // Firefox's own Cmd+drag corner snap
      if (speed >= FLING) {
        glide(
          Math.abs(vx) >= AXIS * speed ? Math.sign(vx) : 0,
          Math.abs(vy) >= AXIS * speed ? Math.sign(vy) : 0,
        );
      } else {
        slideOnScreen();
      }
    }

    try {
      win.windowUtils.loadSheetUsingURIString(
        `data:text/css;charset=utf-8,${encodeURIComponent(NO_NATIVE_DRAG)}`,
        win.windowUtils.USER_SHEET,
      );
    } catch (err) {
      log(`[fling] no native drag: sheet failed: ${err}`);
    }
    win.addEventListener("wheel", onWheel, { capture: true, passive: false });
    win.addEventListener("pointerdown", onDown, true);
    win.addEventListener("pointermove", onMove, true);
    win.addEventListener("pointerup", onUp, true);
    win.addEventListener("pointercancel", onUp, true);
    win.addEventListener("resize", guardSize);
  },
};
