// The hidden sidebar, like Arc: in compact mode the window buttons and Zen's top
// buttons stay in the pop-out sidebar, which runs the window's full height, and
// a sidebar button starts the toolbar. style.css also has the Essentials tiles.
// macOS-style buttons on a left sidebar only.

import { afterSidebarLayout, windowButtons } from "../../zen/vertical-tabs.mjs";

const TOGGLE = "almost-arc-sidebar-toggle";

/** Arc keeps a sidebar button at the start of the toolbar (style.css shows it only in compact mode). */
function addToggle(doc) {
  const navbar = doc.getElementById("nav-bar");
  if (!navbar || doc.getElementById(TOGGLE)) return;
  const button = doc.createXULElement("toolbarbutton");
  button.id = TOGGLE;
  button.className = "toolbarbutton-1 chromeclass-toolbar-additional";
  button.setAttribute("command", "cmd_toggleCompactModeIgnoreHover");
  button.setAttribute("tooltiptext", "Toggle sidebar");
  navbar.prepend(button);
}

/** Moves the buttons into the pop-out sidebar, when in compact mode with a top toolbar. */
export function relocate(win) {
  const doc = win.document;
  const root = doc.documentElement;
  if (root.getAttribute("zen-compact-mode") !== "true") {
    root.removeAttribute("arc-compact-sidebar");
    return;
  }
  if (root.getAttribute("zen-single-toolbar") === "true") return;
  if (root.getAttribute("zen-right-side") === "true") return;
  const { buttons, windowsStyle } = windowButtons(win);
  const titlebar = doc.getElementById("titlebar");
  const topButtons = doc.getElementById("zen-sidebar-top-buttons");
  if (!titlebar || !topButtons || !buttons || windowsStyle) return;

  if (titlebar.firstElementChild !== topButtons) titlebar.prepend(topButtons);
  if (topButtons.firstElementChild !== buttons) topButtons.prepend(buttons);
  root.setAttribute("arc-compact-sidebar", "true");
  addToggle(doc);
}

export default {
  name: "sidebar",

  async start(win) {
    await afterSidebarLayout(win, () => relocate(win));
  },
};
