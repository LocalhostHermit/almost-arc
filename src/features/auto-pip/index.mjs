// Auto Picture-in-Picture, like Arc: when another app comes to the front (an
// app switch, or a switch to another desktop) while a video plays, the video
// pops into PiP; back in Zen, that PiP closes. macOS only.
//
// Hard constraint 3: it never fires for Control Center, Notification Center,
// Spotlight, screenshots, the Dock or other system UI (macos.mjs SYSTEM_UI),
// only when a real Foreground app comes to the front and Zen has left the
// screen. It doesn't go by focus or by Zen being covered alone (too sensitive,
// and they don't fire on desktop switches).
//
// Also, almost-arc.pip-when-covered: Zen fully covered or minimized for 0.4 s
// pops it out, replacing Firefox's enable-when-occluded. macOS reports a window
// covered for a moment during app switches, and opening the PiP makes it report
// Zen uncovered, so Firefox's version flashed a PiP open and shut.

import { definePrefs, getPref, setPref } from "../../core/prefs.mjs";
import { debugLog } from "../../core/log.mjs";
import {
  autoPipped,
  closePip,
  isPipWindow,
  ownerOf,
  pipWindows,
  requestAutoPip,
} from "../../zen/pip.mjs";
import { frontApp, overlap, screenWindows } from "./macos.mjs";
import { logTimeline } from "./timeline.mjs";

const ON_SWITCH = "almost-arc.pip-on-blur";
const ON_COVER = "almost-arc.pip-when-covered";
const FIREFOX_OCCLUDED = "media.videocontrols.picture-in-picture.enable-when-occluded.enabled";
const RETRY_MS = 40; // macOS hadn't switched the front app yet: look again,
const RETRIES = 4; //   up to 4 more times (Zen hears of the switch through its event loop)
const SPACE_MS = 600; // a desktop switch animates; look again after it
const COVER_MS = 400; // how long Zen must stay covered or minimized
const VISIBLE_SHARE = 0.5; // this much of Zen's window still on screen: still on this desktop

export default {
  name: "auto PiP",

  start(win) {
    definePrefs({ [ON_SWITCH]: true, [ON_COVER]: true });
    const log = debugLog("pip");
    if (win.AppConstants.platform !== "macosx") return;

    // Firefox's own would fire too (and flash, see above)
    if (getPref(FIREFOX_OCCLUDED, false)) setPref(FIREFOX_OCCLUDED, false);
    const onSwitch = getPref(ON_SWITCH, true);
    const onCover = getPref(ON_COVER, true);
    if (!onSwitch && !onCover) return;

    const myPid = Services.appinfo.processID;
    const wait = (ms) => new Promise((resolve) => win.setTimeout(resolve, ms));
    let token = 0; // bumped on every switch; an older check that sees it changed stops
    let ours = null; // what we opened: { browser, before: Set<pip window> }

    const hidden = () => win.windowState === win.STATE_MINIMIZED || Boolean(win.isFullyOccluded);

    /** Why not to pop out now, or null. */
    function skipReason({ whileHidden = false } = {}) {
      const { selectedBrowser: browser, selectedTab: tab } = win.gBrowser;
      if (!browser || browser.audioMuted) return "muted/no browser";
      if (!tab.hasAttribute("soundplaying")) return "no sound playing";
      if (tab.hasAttribute("pictureinpicture")) return "already in PiP";
      if (autoPipped(browser)) return "already auto-PiP'd";
      if (win.document.fullscreenElement) return "video fullscreen";
      // minimized or covered: the cover check handles it, so it doesn't toggle twice
      if (!whileHidden && hidden()) return "hidden (the covered check handles it)";
      return null;
    }

    function popOut(why) {
      const browser = win.gBrowser.selectedBrowser;
      ours = { browser, before: new Set(pipWindows()) };
      try {
        requestAutoPip(browser);
        log(`PiP requested (${why})`);
      } catch (err) {
        log(`PiP request failed: ${err}`);
      }
    }

    /**
     * Whether this window is still on the current desktop: another monitor, side
     * by side, or a window over part of Zen. Covering all of it is the cover
     * check's job.
     */
    function stillVisible() {
      const me = { x: win.screenX, y: win.screenY, w: win.outerWidth, h: win.outerHeight };
      return screenWindows().some(
        (w) => w.pid === myPid && overlap(w.rect, me) > VISIBLE_SHARE * me.w * me.h,
      );
    }

    async function onDeactivate() {
      if (!onSwitch) return;
      const mine = ++token;
      const stale = () => mine !== token;

      // Focus went to another Zen window or the PiP player: still Zen
      const active = Services.focus.activeWindow;
      if (active && active !== win) {
        log(`skip: focus still in Zen (${isPipWindow(active) ? "PiP window" : "Zen window"})`);
        return;
      }
      const skip = skipReason();
      if (skip) return log(`skip: ${skip}`);

      // Let events already queued run first: coming straight back cancels it
      await wait(0);
      if (stale()) return;
      let front;
      try {
        front = frontApp(myPid);
        // macOS may not have switched the front app yet
        for (let i = 0; front.zen && i < RETRIES; i++) {
          await wait(RETRY_MS);
          if (stale()) return;
          front = frontApp(myPid);
        }
      } catch (err) {
        return log(`front-app check failed: ${err}`);
      }
      if (stale()) return;
      log(`front app: ${front.name}`);
      if (front.zen) return log("skip: Zen is still the front app");
      if (!front.real) return log("skip: front app is system UI / a background helper");

      // Still on this desktop: no PiP. Looked at twice, since a desktop switch
      // is still animating at first.
      try {
        if (stillVisible()) {
          await wait(SPACE_MS);
          if (stale()) return;
          if (stillVisible()) {
            return log("skip: Zen's window is still visible (still on this desktop)");
          }
        }
      } catch (err) {
        log(`window check failed, popping out anyway: ${err}`);
      }
      if (stale()) return;
      const again = skipReason();
      if (again) return log(`skip: ${again}`);
      popOut(`front app: ${front.name}`);
    }

    // Covered or minimized: PiP only if it stays that way for COVER_MS
    let coverTimer = 0;
    function onCoverChange() {
      win.clearTimeout(coverTimer);
      if (!onCover || !hidden()) return;
      coverTimer = win.setTimeout(() => {
        if (!hidden()) return log("skip: covered only for a moment");
        if (Services.focus.activeWindow === win) return log("skip (covered): Zen has focus");
        const skip = skipReason({ whileHidden: true });
        if (skip) return log(`skip (covered): ${skip}`);
        popOut(win.windowState === win.STATE_MINIMIZED ? "Zen minimized" : "Zen fully covered");
      }, COVER_MS);
    }

    // Back in Zen: close the player we opened (that tab's, and new since)
    function onActivate() {
      token++;
      win.clearTimeout(coverTimer);
      if (!ours) return;
      const { browser, before } = ours;
      ours = null;
      let closed = 0;
      for (const w of pipWindows()) {
        const owner = ownerOf(w);
        if ((owner ? owner === browser : true) && !before.has(w)) {
          closePip(w);
          closed++;
        }
      }
      log(
        closed
          ? `back in Zen: closed ${closed} auto-PiP window(s)`
          : "back in Zen: no auto-PiP window to close",
      );
    }

    win.addEventListener("deactivate", onDeactivate);
    win.addEventListener("activate", onActivate);
    win.addEventListener("occlusionstatechange", onCoverChange);
    win.addEventListener("sizemodechange", onCoverChange);
    log(`loaded (pid ${myPid})`);
    if (log.enabled) logTimeline(win, log);
  },
};
