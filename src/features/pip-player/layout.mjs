// Arc's Picture-in-Picture controls: "Back to Tab", the site's domain,
// "Minimize" (closes the PiP, the video keeps playing) and "Close" across the
// top; a big play/pause with 15 s skips in the middle; a slim progress bar at
// the bottom. Firefox's volume controls stay, bottom right.

import { definePrefs, getPref } from "../../core/prefs.mjs";
import { ownerOf } from "../../zen/pip.mjs";

const PREF = "almost-arc.pip-layout";
const SEEK_SECS = 15; // the skip icons say 15 too (icons/skip-*.svg)

const XHTML = "http://www.w3.org/1999/xhtml";
export const CSS_URL = new URL("./layout.css", import.meta.url);
export const icon = (name) => new URL(`./icons/${name}.svg`, import.meta.url).href;

/** "1:02:03" → 3723. */
export const toSeconds = (text) =>
  text
    .trim()
    .split(":")
    .reduce((total, part) => total * 60 + Number(part), 0);

export default {
  name: "PiP layout",

  start(win) {
    definePrefs({ [PREF]: true });
    if (!getPref(PREF, true)) return;
    const doc = win.document;
    const byId = (id) => doc.getElementById(id);
    const controls = byId("controls");
    const unpip = byId("unpip");
    const close = byId("close");
    const center = doc.querySelector(".center-controls");
    // Firefox's layout stays if the player isn't what we expect
    if (!controls || !unpip || !close || !byId("scrubber") || !center) return;

    // The player's CSP blocks <style>; a sheet loaded through windowUtils is
    // allowed, and so are the mod's chrome:// files (CSP default-src chrome:)
    win.windowUtils.loadSheetUsingURIString(CSS_URL.href, win.windowUtils.AUTHOR_SHEET);

    const make = (tag, id, className) => {
      const el = doc.createElementNS(XHTML, tag);
      el.id = id;
      if (className) el.className = className;
      return el;
    };
    const setIcon = (button, name) => {
      const img = doc.createElementNS(XHTML, "img");
      img.className = "arc-icon";
      img.alt = "";
      img.src = icon(name);
      button.append(img);
    };

    // Top bar: Back to Tab · domain · Minimize · Close
    const top = make("div", "arc-pip-top");
    const host = make("div", "arc-pip-host", "control-item");
    const minimize = make("button", "arc-pip-min", "control-item control-button arc-pill");
    minimize.type = "button";
    unpip.classList.add("arc-pill");
    close.classList.add("arc-pill");
    setIcon(unpip, "back-to-tab");
    setIcon(minimize, "minimize");
    setIcon(close, "close");
    top.append(unpip, host, minimize, close);
    controls.prepend(top);
    const showHost = () => {
      host.textContent = ownerOf(win)?.currentURI?.host ?? "";
    };
    showHost();

    // Center: skips around play/pause
    controls.append(center);
    const back = make("button", "arc-seek-back", "control-item control-button arc-seek");
    const forward = make("button", "arc-seek-fwd", "control-item control-button arc-seek");
    back.type = forward.type = "button";
    setIcon(back, "skip-back");
    setIcon(forward, "skip-forward");
    center.prepend(back);
    center.append(forward);

    function seek(seconds) {
      const scrubber = byId("scrubber");
      const [now, length] = (byId("timestamp")?.textContent ?? "").split("/").map(toSeconds);
      if (!(length > 0) || Number.isNaN(now)) {
        // no timestamp: Firefox's own 5 s skip
        byId(seconds < 0 ? "seekBackward" : "seekForward").click();
        return;
      }
      scrubber.value = Math.min(1, Math.max(0, (now + seconds) / length));
      scrubber.dispatchEvent(new win.Event("input", { bubbles: true }));
      scrubber.dispatchEvent(new win.Event("change", { bubbles: true }));
    }
    const onClick = (button, fn) =>
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        fn();
      });
    // Minimize is Firefox's Shift+Close: the PiP closes, the video plays on in its tab
    onClick(minimize, () =>
      close.dispatchEvent(
        new win.MouseEvent("click", { bubbles: true, button: 0, shiftKey: true }),
      ),
    );
    onClick(back, () => seek(-SEEK_SECS));
    onClick(forward, () => seek(SEEK_SECS));
    controls.addEventListener("mouseenter", showHost);
  },
};
