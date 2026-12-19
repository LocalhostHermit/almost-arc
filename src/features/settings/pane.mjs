// The settings pane, added the way Zen adds its own: a moz-page-nav-button with
// view="paneAlmostArc", register_module(), and groups with
// data-category="paneAlmostArc" in #mainPrefPane (gotoPref shows them).

import { getPref, setPref, watchPrefs } from "../../core/prefs.mjs";
import { appIconGroup, isMac } from "./app-icon.mjs";
import { PANE, addGroup } from "./group.mjs";

/** "turn **OFF** for ..." -> "turn OFF for ..." (labels are plain text here). */
export const plain = (text) => String(text).replace(/\*\*/g, "");

function readPref(item) {
  const fallback = item.defaultValue ?? (item.type === "checkbox" ? false : "");
  const value = getPref(item.property, fallback);
  return typeof value === typeof fallback ? value : fallback;
}

function writePref(item, value) {
  try {
    setPref(item.property, item.type === "checkbox" ? Boolean(value) : String(value));
  } catch (err) {
    console.error(`[Almost Arc] couldn't set ${item.property}:`, err);
  }
}

/** One setting's control, and a function that shows the pref's current value. */
function control(doc, item) {
  const label = plain(item.label);
  if (item.type === "checkbox") {
    const checkbox = doc.createXULElement("checkbox");
    checkbox.setAttribute("label", label);
    checkbox.setAttribute("tooltiptext", item.property);
    checkbox.addEventListener("command", () => writePref(item, checkbox.checked));
    const update = () => (checkbox.checked = readPref(item));
    update();
    return { element: checkbox, update };
  }
  if (item.type === "dropdown") {
    const box = doc.createXULElement("hbox");
    box.setAttribute("align", "center");
    const name = doc.createXULElement("label");
    name.textContent = label;
    name.setAttribute("tooltiptext", item.property);
    const list = doc.createXULElement("menulist");
    const popup = doc.createXULElement("menupopup");
    for (const option of item.options ?? []) {
      const entry = doc.createXULElement("menuitem");
      entry.setAttribute("label", plain(option.label));
      entry.setAttribute("value", String(option.value));
      popup.appendChild(entry);
    }
    list.appendChild(popup);
    list.addEventListener("command", () => writePref(item, list.value));
    box.append(name, list);
    const update = () => (list.value = readPref(item));
    update();
    return { element: box, update };
  }
  throw new TypeError(`${item.property}: unknown setting type ${item.type}`);
}

/**
 * Adds the tab and its page to an about:preferences document.
 *
 * @param {Document} doc
 * @param {{ list: object[], css: string }} files  preferences.json and app-icon.css
 * @returns {boolean} false if the page isn't ready for it or already has it
 */
export function buildPane(doc, { list, css }, { mac = isMac() } = {}) {
  const nav = doc.getElementById("categories");
  const main = doc.getElementById("mainPrefPane");
  const win = doc.defaultView;
  if (!nav || !main || typeof win?.register_module !== "function") return false;
  if (doc.getElementById("category-almost-arc")) return false;

  // the tab, right after Zen's Mods
  const button = doc.createElement("moz-page-nav-button");
  button.id = "category-almost-arc";
  button.setAttribute("view", PANE);
  button.setAttribute("iconsrc", "chrome://global/skin/icons/settings.svg");
  button.textContent = "Almost Arc";
  const mods = doc.getElementById("category-zen-marketplace");
  if (mods?.parentNode === nav) mods.after(button);
  else nav.appendChild(button);

  const heading = doc.createXULElement("hbox");
  heading.id = "almostArcCategory";
  heading.className = "subcategory";
  heading.setAttribute("data-category", PANE);
  heading.hidden = true;
  const h1 = doc.createElement("h1");
  h1.textContent = "Almost Arc";
  heading.appendChild(h1);
  main.appendChild(heading);

  if (mac) appIconGroup(doc, main, css); // first: it's the one people look for

  // one group per separator in the list
  const updates = new Map(); // pref -> [update()]
  let group = null;
  for (const item of list) {
    if (item.type === "separator") {
      group = addGroup(doc, main, plain(item.label));
      continue;
    }
    group ??= addGroup(doc, main, "");
    const { element, update } = control(doc, item);
    group.appendChild(element);
    updates.set(item.property, [...(updates.get(item.property) ?? []), update]);
  }
  const note = doc.createXULElement("description");
  note.className = "description-deemphasized";
  note.textContent = 'Settings marked "restart Zen" take effect after you quit and reopen Zen.';
  group?.appendChild(note);

  // keep the page in step with changes made elsewhere (about:config, Sine)
  watchPrefs(win, [...updates.keys()], (name) => updates.get(name)?.forEach((update) => update()));

  win.register_module(PANE, { init() {} });
  return true;
}
