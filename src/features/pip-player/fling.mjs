// Fling the PiP player to a corner, like Arc: a two-finger swipe, or letting go
// of a fast drag. A slow drop stays put; one partly off screen slides back.

import { definePrefs, getPref } from "../../core/prefs.mjs";
import { debugLog } from "../../core/log.mjs";

const PREF = "almost-arc.pip-flick";
const TRIGGER = 40; // swipe distance before it moves (px)
const AXIS = 0.4; // diagonal enough to pick both axes (0-1)
const MARGIN = 16; // gap from the screen edge (px)
const GLIDE_MS = 400;
const SWIPE_END_MS = 120; // a pause this long ends a swipe
const FLING = 0.5; // release speed that counts as a fling (px/ms)
const RECENT_MS = 100; // how far back that speed is measured
const DRAG_MIN = 3; // movement before a press becomes a drag (px)
const PIXELS = 0; // DOM_DELTA_PIXEL: trackpads; mouse wheels scroll by lines

// After a drop at a screen edge, macOS tiling can squash the window to a sliver
// (1.2.7 log) and undoes resizes during its ~300 ms animation (1.2.8 log), so
// the size is restored once it has settled.
const KEEP_MS = 3000; // guard the size this long after a drop
const STILL_MS = 200; // settled after this long
const SLIVER = 100; // a side under this is the squash (33 × 58); bigger is yours (px)
const MAX_FIXES = 3;

// Controls keep their clicks; anything else drags
const INTERACTIVE = "button, input, select, textarea, a, label, [role], #scrubber, .control-item";

// We drag the window ourselves: a native drag gives Zen no speed or release,
// and macOS tiles it at screen edges. -moz-window-dragging only works from a
// user sheet (author sheets and inline styles drop it).
const NO_NATIVE_DRAG =
  "#controls, #controls-bottom-gradient, body { -moz-window-dragging: no-drag !important; }";

/** Ease-out. */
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

    /** To the corner in that direction; an unpicked axis keeps its side. */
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

    /** The nearest position fully on screen. */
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
      stopGlide(); // macOS's resize wins over a slide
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
        // a size you chose: keep it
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
    let swipe = "idle"; // "idle" | "swipe" | "done" (ignore the rest and its momentum)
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
      // a new swipe during the last one's momentum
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
      // cancelled by the system: stop, move nothing
      if (event.type !== "pointerup") return log(`[fling] drag: ${event.type}, stopped following`);
      // speed over the last RECENT_MS (0 if held still)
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
