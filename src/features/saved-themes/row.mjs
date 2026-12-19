// The "Saved themes" row in Zen's space theme picker, under the preset colors:
// + saves the space's theme under a name, a click on a swatch puts that theme on
// the space, right-click renames, replaces, deletes, exports or imports.

import { PRESETS, editedSpace, putThemeOnSpace } from "../../zen/spaces.mjs";
import {
  MAX_NAME,
  MAX_THEMES,
  cleanName,
  cleanTheme,
  looksSame,
  newId,
  nextName,
  preview,
} from "./themes.mjs";
import { SLIDE_MS, dragToReorder } from "./drag.mjs";
import { exportThemes, importThemes } from "./transfer.mjs";

const HTML = "http://www.w3.org/1999/xhtml";
const NOTICE_MS = 4000;
const MENU = "arc-saved-themes-menu";

/**
 * Adds the row to the picker's panel; null if Zen's picker changed (no presets row).
 *
 * @returns {{ render: () => void, endRename: () => void } | null}
 */
export function buildRow(win, panel, store) {
  const doc = win.document;
  const presetsRow = panel.querySelector(`#${PRESETS}`)?.parentNode;
  if (!presetsRow?.parentNode) return null;

  const el = (tag, attrs = {}, html = false) => {
    const node = html ? doc.createElementNS(HTML, tag) : doc.createXULElement(tag);
    for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, value);
    return node;
  };

  const row = el("vbox", { id: "arc-saved-themes" });
  const head = el("hbox", { class: "arc-saved-themes-head", align: "center" });
  const nameLabel = el("label", { class: "arc-saved-themes-name", crop: "end", flex: "1" });
  const nameInput = el(
    "input",
    { class: "arc-saved-themes-rename", type: "text", maxlength: String(MAX_NAME), hidden: "true" },
    true,
  );
  head.append(
    el("label", { class: "arc-saved-themes-title", value: "Saved themes" }),
    nameLabel,
    nameInput,
  );
  const list = el(
    "div",
    { class: "arc-saved-themes-list", role: "listbox", "aria-label": "Saved themes" },
    true,
  );
  row.append(head, list);
  presetsRow.after(row);

  let renaming = null; // id of the theme being renamed
  let menuFor = null; // the theme the menu is about; null: the whole row
  let notice = null; // a short message shown in place of the name

  const themeOf = (target) => {
    const id = target?.closest?.(".arc-saved-theme")?.getAttribute("data-id");
    return id ? (store.themes.find((saved) => saved.id === id) ?? null) : null;
  };
  const current = () =>
    store.themes.find((saved) => looksSame(saved.theme, editedSpace(win)?.theme)) ?? null;

  function showName(hovered) {
    const shown = hovered ?? current();
    nameLabel.setAttribute("value", !hovered && notice ? notice : (shown?.name ?? ""));
  }
  function tell(text) {
    if (!text) return;
    notice = text;
    showName(null);
    win.setTimeout(() => {
      if (notice !== text) return;
      notice = null;
      showName(null);
    }, NOTICE_MS);
  }

  function render() {
    while (list.firstChild) list.firstChild.remove();
    const selected = current();
    for (const saved of store.themes) {
      const swatch = el(
        "button",
        {
          class: "arc-saved-theme",
          "data-id": saved.id,
          title: saved.name,
          "aria-label": saved.name,
          role: "option",
        },
        true,
      );
      const background = preview(saved.theme);
      if (background) swatch.style.setProperty("background", background);
      else swatch.setAttribute("default", "true"); // no colors: Zen's default theme
      swatch.setAttribute("aria-selected", String(saved === selected));
      if (saved === selected) swatch.setAttribute("selected", "true");
      list.append(swatch);
    }
    if (store.themes.length < MAX_THEMES) {
      const add = el(
        "button",
        {
          class: "arc-saved-themes-add",
          title: "Save this theme",
          "aria-label": "Save this theme",
        },
        true,
      );
      add.textContent = "+";
      list.append(add);
    }
    showName(null);
  }

  // ---- what you can do with a theme ----
  function apply(saved) {
    const space = editedSpace(win);
    const theme = cleanTheme(saved.theme);
    if (!space || !theme) return;
    try {
      putThemeOnSpace(win, space, theme);
    } catch (err) {
      console.error("[Almost Arc] saved themes:", err);
    }
    render();
  }

  function startRename(saved) {
    renaming = saved.id;
    nameLabel.setAttribute("hidden", "true");
    nameInput.removeAttribute("hidden");
    nameInput.value = saved.name;
    nameInput.focus();
    nameInput.select();
  }
  async function endRename(keep) {
    if (!renaming) return;
    const id = renaming;
    renaming = null;
    const name = cleanName(nameInput.value);
    nameInput.setAttribute("hidden", "true");
    nameLabel.removeAttribute("hidden");
    if (keep && name) {
      await store.update((themes) => {
        const saved = themes.find((t) => t.id === id);
        if (!saved || saved.name === name) return false;
        saved.name = name;
        return true;
      });
    }
    render();
  }

  async function saveCurrent() {
    const theme = cleanTheme(editedSpace(win)?.theme);
    if (!theme) return;
    let rename = null;
    await store.update((themes) => {
      rename = themes.find((saved) => looksSame(saved.theme, theme)) ?? null;
      if (rename || themes.length >= MAX_THEMES) return false;
      rename = { id: newId(), name: nextName(themes), theme };
      themes.push(rename);
      return true;
    });
    render();
    if (rename) startRename(rename); // type a name right away (Enter keeps it)
  }

  async function replaceWithCurrent(saved) {
    const theme = cleanTheme(editedSpace(win)?.theme);
    if (!theme) return;
    await store.update((themes) => {
      const found = themes.find((t) => t.id === saved.id);
      if (found) found.theme = theme;
      return Boolean(found);
    });
    render();
  }

  async function remove(saved) {
    await store.update((themes) => {
      const at = themes.findIndex((t) => t.id === saved.id);
      if (at >= 0) themes.splice(at, 1);
      return at >= 0;
    });
    render();
  }

  // ---- the right-click menu ----
  const menu = el("menupopup", { id: MENU });
  const item = (id, label, run) => {
    const menuItem = el("menuitem", { id, label });
    menuItem.addEventListener("command", () => {
      Promise.resolve(run(menuFor)).catch((err) =>
        console.error("[Almost Arc] saved themes:", err),
      );
    });
    menu.append(menuItem);
  };
  const forOne = (run) => (saved) => saved && run(saved);
  item("arc-saved-themes-apply", "Use this theme", forOne(apply));
  item("arc-saved-themes-rename", "Rename…", forOne(startRename));
  item("arc-saved-themes-update", "Replace with current colors", forOne(replaceWithCurrent));
  menu.append(el("menuseparator", { class: "arc-saved-themes-for-one" }));
  item("arc-saved-themes-delete", "Delete", forOne(remove));
  menu.append(el("menuseparator", { class: "arc-saved-themes-for-one" }));
  // these two work on the whole list, also an empty one (a new computer)
  item("arc-saved-themes-export", "Export saved themes…", async (saved) => {
    tell(await exportThemes(win, store, saved));
  });
  item("arc-saved-themes-import", "Import themes…", async () => {
    const message = await importThemes(win, store);
    render();
    tell(message);
  });
  row.append(menu);
  // Zen listens for popupshowing and popuphidden on the whole panel without
  // checking the target, so the menu's own would look like the picker opening
  // and closing (which saves the space and forgets which one is being edited)
  for (const type of ["popupshowing", "popupshown", "popuphiding", "popuphidden"]) {
    menu.addEventListener(type, (event) => event.target === menu && event.stopPropagation());
  }

  // On a swatch: its items, then export and import. Anywhere else in the row:
  // export and import only.
  row.addEventListener("contextmenu", (event) => {
    if (event.target?.closest?.(".arc-saved-themes-rename")) return; // the text box's own menu
    const saved = themeOf(event.target);
    event.preventDefault();
    event.stopPropagation();
    menuFor = saved;
    for (const entry of menu.children) {
      const one =
        (entry.id && !/-(export|import)$/.test(entry.id)) ||
        entry.getAttribute("class") === "arc-saved-themes-for-one";
      if (one && !saved) entry.setAttribute("hidden", "true");
      else entry.removeAttribute("hidden");
    }
    const exportItem = menu.querySelector("#arc-saved-themes-export");
    exportItem.setAttribute("label", saved ? "Export this theme…" : "Export saved themes…");
    if (store.themes.length) exportItem.removeAttribute("disabled");
    else exportItem.setAttribute("disabled", "true");
    menu.openPopupAtScreen(event.screenX, event.screenY, true, event);
  });

  // ---- the list ----
  const drag = dragToReorder(list, {
    canStart: () => !renaming,
    cancel: render,
    async drop(order) {
      const at = new Map(order.map((id, i) => [id, i]));
      const place = (saved) => (at.has(saved.id) ? at.get(saved.id) : Infinity);
      // another window may have changed them: themes this list didn't show keep their place at the end
      await store.update((themes) => {
        const before = themes.map((t) => t.id).join();
        themes.sort((a, b) => place(a) - place(b));
        return themes.map((t) => t.id).join() !== before;
      });
      win.setTimeout(render, SLIDE_MS);
    },
  });
  list.addEventListener("click", (event) => {
    if (drag.takeClick() || event.button !== 0) return;
    if (event.target?.closest?.(".arc-saved-themes-add")) return void saveCurrent();
    const saved = themeOf(event.target);
    if (saved) apply(saved);
  });
  list.addEventListener("keydown", (event) => {
    const saved = themeOf(event.target);
    if (!saved) return;
    if (event.key === "Delete" || event.key === "Backspace") {
      event.preventDefault();
      remove(saved);
    } else if (event.key === "F2") {
      event.preventDefault();
      startRename(saved);
    }
  });
  list.addEventListener("mouseover", (event) => showName(themeOf(event.target)));
  list.addEventListener("mouseout", () => showName(null));
  nameInput.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      endRename(true);
    } else if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      endRename(false);
    }
  });
  nameInput.addEventListener("blur", () => endRename(true));

  return { render, endRename: () => endRename(true) };
}
