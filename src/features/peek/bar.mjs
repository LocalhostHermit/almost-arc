// The peek card's own toolbar: back, forward, reload on the left; copy link and
// the address in the middle, in the toolbar's sampled color.

import { splitUrl } from "../toolbar/url-pill.mjs";

const XHTML = "http://www.w3.org/1999/xhtml";
export const BAR = "arc-glance-bar";
const COPIED_MS = 1500;

/** The page's address as the URL pill shows it (Zen's trimming), split host and path. */
function addressOf(win, browser) {
  const uri = browser.currentURI;
  const spec = uri && uri.spec !== "about:blank" ? uri.displaySpec || uri.spec : "";
  if (!spec) return { host: "", path: "", full: "" };
  let text = spec;
  try {
    text = win.gURLBar?._trimValue?.(spec) ?? spec;
  } catch {
    // Zen's trimming failed: the whole URL
  }
  return { ...splitUrl(text), full: spec };
}

/**
 * The toolbar's own icons, so the peek's buttons look the same. Zen's copy-link
 * button is an <hbox> with an <image class="urlbar-icon">, not a toolbarbutton:
 * 1.3.2-beta.2 looked for .toolbarbutton-icon there and fell back to Firefox's
 * link icon (owner, 2026-11-29).
 */
function iconOf(win, selector, fallback) {
  const el = win.document.querySelector(selector);
  const image = el && win.getComputedStyle(el).listStyleImage;
  // not our "copied" checkmark, if the toolbar's copy button shows it right now
  if (image && image !== "none" && !image.includes("check.svg")) return image;
  return `url("${fallback}")`;
}

/** Builds the bar above the peek's page, once per card. */
export function buildBar(win, peek) {
  const doc = win.document;
  const existing = peek.card.querySelector(`:scope > .${BAR}`);
  if (existing) return existing;
  const make = (tag, className) => {
    const el = doc.createElementNS(XHTML, tag);
    el.className = className;
    return el;
  };
  // Commands act on the selected tab: the peek, while it's open
  const run = (id) => doc.getElementById(id)?.doCommand();
  const button = (kind, label, icon, onClick) => {
    const b = make("button", `arc-glance-btn arc-glance-${kind}`);
    b.setAttribute("aria-label", label);
    b.title = label;
    const image = make("span", "arc-glance-icon");
    image.style.setProperty("--arc-glance-icon", icon);
    b.append(image);
    b.addEventListener("click", (event) => {
      if (event.button !== 0) return;
      event.preventDefault();
      event.stopPropagation();
      onClick();
    });
    return b;
  };

  const nav = make("div", "arc-glance-nav");
  nav.append(
    button(
      "back",
      "Back",
      iconOf(win, "#back-button .toolbarbutton-icon", "chrome://browser/skin/back.svg"),
      () => run("Browser:Back"),
    ),
    button(
      "forward",
      "Forward",
      iconOf(win, "#forward-button .toolbarbutton-icon", "chrome://browser/skin/forward.svg"),
      () => run("Browser:Forward"),
    ),
    button(
      "reload",
      "Reload",
      iconOf(win, "#reload-button .toolbarbutton-icon", "chrome://global/skin/icons/reload.svg"),
      () => run("Browser:Reload"),
    ),
  );
  let copiedTimer = 0;
  const copy = button(
    "copy",
    "Copy link",
    iconOf(win, "#zen-copy-url-button image", "chrome://browser/skin/zen-icons/link.svg"),
    () => {
      run("cmd_zenCopyCurrentURL");
      copy.setAttribute("arc-copied", "true");
      win.clearTimeout(copiedTimer);
      copiedTimer = win.setTimeout(() => copy.removeAttribute("arc-copied"), COPIED_MS);
    },
  );
  const url = make("div", "arc-glance-url");
  url.setAttribute("role", "button");
  const text = make("span", "arc-url-text");
  text.append(make("span", "arc-host"), make("span", "arc-path"));
  url.append(text);
  // like the URL pill: Zen's floating address bar (Cmd+L)
  url.addEventListener("mousedown", (event) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    run("Browser:OpenLocation");
  });
  const address = make("div", "arc-glance-address");
  address.append(copy, url);
  const bar = make("div", BAR);
  bar.append(nav, address);
  peek.stack.before(bar);
  return bar;
}

/** The address, back and forward, and the toolbar's color (the tint samples the peek: it's selected). */
export function updateBar(win, peek, bar) {
  const address = addressOf(win, peek.browser);
  bar.querySelector(".arc-host").textContent = address.host;
  bar.querySelector(".arc-path").textContent = address.path;
  bar.querySelector(".arc-glance-url").title = address.full;
  bar.querySelector(".arc-glance-back").disabled = !peek.browser.canGoBack;
  bar.querySelector(".arc-glance-forward").disabled = !peek.browser.canGoForward;
  const toolbar = win.document.getElementById("zen-appcontent-navbar-wrapper");
  const background = toolbar?.style.getPropertyValue("--arc-bar-bg");
  if (background) bar.style.setProperty("--arc-bar-bg", background);
  else bar.style.removeProperty("--arc-bar-bg");
  const tone = toolbar?.getAttribute("arc-tone");
  if (tone) bar.setAttribute("arc-tone", tone);
  else bar.removeAttribute("arc-tone");
}
