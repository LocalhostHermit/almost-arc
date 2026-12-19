// Arc's Picture-in-Picture controls: "Back to Tab", the site's domain,
// "Minimize" (closes the PiP, the video keeps playing) and "Close" across the
// top; a big play/pause with 15 s skips in the middle; a slim progress bar at
// the bottom. Firefox's volume controls stay, bottom right.

import { definePrefs, getPref } from "../../core/prefs.mjs";
import { ownerOf } from "../../zen/pip.mjs";

const PREF = "almost-arc.pip-layout";
const SEEK_SECS = 15;
const SCRIM = 0.5; // how dark the video gets on hover (0-1)
const BAR_INSET = 12; // the progress bar's gap from the sides and bottom (px)
const BAR_H = 5; // the progress bar's thickness (px)

const XHTML = "http://www.w3.org/1999/xhtml";
const SVG = "http://www.w3.org/2000/svg";

const CSS = `
  /* hover scrim over the whole video */
  :root #controls-bottom-gradient {
    background: rgba(0,0,0,${Math.min(1, SCRIM / 0.8)}) !important;
    height: calc(100% + 2 * var(--resize-margin)) !important;
  }

  /* any button left loose in the controls (Zen's extras): ours live in the top bar and center */
  :root #controls > button { display: none !important; }

  /* top bar */
  #arc-pip-top {
    position: absolute; top: 6px; left: 6px; right: 6px;
    display: flex; align-items: center; gap: 8px; z-index: 2;
    pointer-events: none;
  }
  #arc-pip-top > * { pointer-events: auto; }
  #arc-pip-host {
    flex: 1; min-width: 0; text-align: center; pointer-events: none !important;
    color: #fff; font: 600 15px/1.2 -apple-system, system-ui, sans-serif;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
    text-shadow: 0 1px 3px rgba(0,0,0,.4);
  }
  :root #arc-pip-top .arc-pill {
    position: static !important; display: inline-flex !important; align-items: center; gap: 7px;
    width: auto !important; max-width: none !important; min-width: 0 !important; height: 30px !important;
    padding: 0 12px 0 11px !important; border-radius: 9px !important;
    background-color: rgba(255,255,255,.16) !important; background-image: none !important;
    backdrop-filter: blur(14px); transform: none !important;
    color: #fff; font: 600 13.5px/1 -apple-system, system-ui, sans-serif; white-space: nowrap;
  }
  :root #arc-pip-top .arc-pill:hover { background-color: rgba(255,255,255,.26) !important; }
  :root #arc-pip-top .arc-pill > svg { order: -1; width: 14px; height: 14px; flex: none; pointer-events: none; }
  :root #unpip.arc-pill::before { content: "Back to Tab"; }
  :root #arc-pip-min.arc-pill::before { content: "Minimize"; }
  :root #close.arc-pill::before { content: "Close"; }
  @media (width <= 420px) {
    :root #arc-pip-top .arc-pill { padding: 0 !important; width: 30px !important; justify-content: center; }
    :root #arc-pip-top .arc-pill::before { content: none !important; }
  }

  /* no tooltips on the top bar or center buttons */
  :root #arc-pip-top .control-item::after,
  :root .center-controls .control-item::after { content: none !important; display: none !important; }

  /* center: big play/pause with skip buttons */
  :root #controls > .center-controls {
    position: absolute; inset: 0; margin: auto; z-index: 1;
    display: flex !important; align-items: center; justify-content: center; gap: 22px;
    pointer-events: none;
  }
  :root .center-controls > * { pointer-events: auto; }
  :root #seekBackward, :root #seekForward { display: none !important; }
  :root .center-controls:has(#seekForward[hidden]) .arc-seek { display: none !important; }
  :root .center-controls .control-button { background-color: transparent !important; }
  :root #playpause {
    width: 64px !important; height: 64px !important; max-width: none !important;
    background-size: 70% !important;
  }
  :root .arc-seek {
    width: 46px !important; height: 46px !important; max-width: none !important;
    padding: 0 !important; display: grid !important; place-items: center;
  }
  :root .arc-seek > svg { width: 100%; height: 100%; pointer-events: none; }
  :root .arc-seek:hover, :root #playpause:hover { transform: scale(1.06); }

  /* what Arc doesn't have (volume stays) */
  :root #timestamp, :root .start-controls, :root #playbackRate,
  :root #closed-caption, :root #fullscreen { display: none !important; }

  /* progress bar: a long pill, inset from the edges */
  :root #controls-bottom {
    position: absolute !important;
    left: ${BAR_INSET}px !important; right: ${BAR_INSET}px !important;
    bottom: ${BAR_INSET}px !important; width: auto !important;
  }
  :root .controls-bottom-upper { width: 100% !important; margin: 0 !important; height: auto !important; }
  :root .scrubber-no-drag { display: block !important; margin: 0 !important; height: auto !important; }
  :root #scrubber {
    display: block; width: 100%; margin: 0; padding: 0 !important;
    height: ${BAR_H}px !important; border-radius: ${BAR_H}px !important;
    transition: height 120ms ease;
  }
  :root #scrubber:hover { height: ${BAR_H + 3}px !important; }
  :root #scrubber::-moz-range-track {
    background-color: rgba(255,255,255,.3) !important; height: 100% !important; border-radius: 99px !important;
  }
  :root #scrubber::-moz-range-progress {
    background-color: #fff !important; height: 100% !important; border-radius: 99px !important;
  }
  :root #scrubber::-moz-range-thumb { width: 0 !important; height: 0 !important; border: 0 !important; background: transparent !important; }

  /* volume: bottom right, just above the progress bar */
  :root .controls-bottom-lower {
    position: absolute !important; right: 0; bottom: ${BAR_H + 8}px; margin: 0 !important;
    display: block !important;
  }
  :root .end-controls { display: flex !important; align-items: center; gap: 6px; }
  :root #audio-scrubber { display: inline-block !important; width: 64px; }
`;

const STROKE =
  'fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"';
const ICONS = {
  unpip: `<path ${STROKE} d="M12.5 12.5 3.5 3.5M3.5 9.5v-6h6"/>`,
  minimize: `<path ${STROKE} d="M3 8h10"/>`,
  close: `<path ${STROKE} d="M3.5 3.5l9 9M12.5 3.5l-9 9"/>`,
};
const seekIcon = (forward) => `
  <g fill="none" stroke="#fff" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"${forward ? ' transform="translate(40 0) scale(-1 1)"' : ""}>
    <path d="M20 6A14 14 0 1 0 31 11.5"/><path d="M24.5 2 20 6l4.5 4"/>
  </g>
  <text x="20" y="25.5" text-anchor="middle" font-family="-apple-system,system-ui,sans-serif"
        font-size="12.5" font-weight="700" fill="#fff">${SEEK_SECS}</text>`;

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

    // The player's CSP blocks <style>; a sheet loaded through windowUtils is allowed
    win.windowUtils.loadSheetUsingURIString(
      `data:text/css;charset=utf-8,${encodeURIComponent(CSS)}`,
      win.windowUtils.AUTHOR_SHEET,
    );

    const make = (tag, id, className) => {
      const el = doc.createElementNS(XHTML, tag);
      el.id = id;
      if (className) el.className = className;
      return el;
    };
    const setIcon = (button, viewBox, markup) => {
      const svg = doc.createElementNS(SVG, "svg");
      svg.setAttribute("class", "arc-icon");
      svg.setAttribute("viewBox", viewBox);
      svg.innerHTML = markup; // SVG children; our own constant markup
      button.append(svg);
    };

    // Top bar: Back to Tab · domain · Minimize · Close
    const top = make("div", "arc-pip-top");
    const host = make("div", "arc-pip-host", "control-item");
    const minimize = make("button", "arc-pip-min", "control-item control-button arc-pill");
    minimize.type = "button";
    unpip.classList.add("arc-pill");
    close.classList.add("arc-pill");
    setIcon(unpip, "0 0 16 16", ICONS.unpip);
    setIcon(minimize, "0 0 16 16", ICONS.minimize);
    setIcon(close, "0 0 16 16", ICONS.close);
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
    setIcon(back, "0 0 40 40", seekIcon(false));
    setIcon(forward, "0 0 40 40", seekIcon(true));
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
