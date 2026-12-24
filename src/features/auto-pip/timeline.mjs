// almost-arc.pip-debug only: a timeline of everything around PiP. Who asks for
// a PiP (a page's own request, Firefox's auto-toggle, a click), and what this
// window was doing then, to find PiPs that open by themselves.

import { PIP_URL, isPipWindow, pipModule } from "../../zen/pip.mjs";

const PARENTS = [
  "PictureInPictureLauncherParent",
  "PictureInPictureParent",
  "PictureInPictureToggleParent",
];
const NOISY = /Timestamp|Scrubber|UpdateEligible|VolumeChange/;
const FIELDS = ["isPipApiRequest", "autoFocus", "playing", "isMuted"];
// The wrapped prototypes, so a second window doesn't wrap them again
const wrapped = new WeakSet();

export function logTimeline(win, log) {
  const state = () => {
    const { selectedTab: tab, selectedBrowser: browser } = win.gBrowser;
    const active = Services.focus.activeWindow;
    const focus =
      active === win
        ? "this window"
        : isPipWindow(active)
          ? "PiP"
          : active
            ? "other Zen window"
            : "another app";
    return (
      `[focus: ${focus}, covered: ${win.isFullyOccluded}, state: ${win.windowState}` +
      `, page active: ${browser?.docShellIsActive}, sound: ${tab?.hasAttribute("soundplaying")}]`
    );
  };
  for (const [type, label] of [
    ["activate", "activate"],
    ["deactivate", "deactivate"],
    ["occlusionstatechange", "covered changed"],
    ["sizemodechange", "size mode changed"],
  ]) {
    win.addEventListener(type, () => log(`event: ${label} ${state()}`));
  }

  // Firefox's PiP actors: each message from this window's pages
  try {
    const mod = pipModule();
    for (const name of PARENTS) {
      const proto = mod?.[name]?.prototype;
      if (!proto || wrapped.has(proto)) continue;
      wrapped.add(proto);
      const original = proto.receiveMessage;
      proto.receiveMessage = function (message, ...rest) {
        try {
          if (!NOISY.test(message.name)) {
            const data = message.data ?? {};
            const bits = FIELDS.filter((k) => k in data).map((k) => `${k}=${data[k]}`);
            const owner = this.browsingContext?.top?.embedderElement?.documentGlobal;
            if (owner === win || !owner) {
              log(`message: ${message.name} ${bits.join(" ")} ${owner === win ? state() : ""}`);
            }
          }
        } catch {
          // logging must never break PiP
        }
        return original.call(this, message, ...rest);
      };
    }
  } catch (err) {
    log(`PiP message logging failed: ${err}`);
  }

  const windows = {
    observe(subject, topic) {
      if (topic === "domwindowopened") {
        subject.addEventListener(
          "load",
          () => subject.document?.documentURI === PIP_URL && log(`PiP window opened ${state()}`),
          { once: true },
        );
      } else if (topic === "domwindowclosed" && isPipWindow(subject)) {
        log(`PiP window closed ${state()}`);
      }
    },
  };
  try {
    Services.ww.registerNotification(windows);
    win.addEventListener("unload", () => Services.ww.unregisterNotification(windows), {
      once: true,
    });
  } catch (err) {
    log(`PiP window logging failed: ${err}`);
  }
}
