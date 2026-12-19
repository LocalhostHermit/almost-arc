// App icon (macOS): Almost Arc's or Zen's own, in the Dock and Finder.
//
// Runs the copy of app-icon.sh that install.sh puts in
// <profile>/chrome/almost-arc-app. 1.2.11 used the folder install.sh ran from,
// recorded in almost-arc-install.json, but Homebrew's --beta runs it from a
// temporary folder that's then deleted; that folder is still tried for installs
// from before the copy. Sine installs have neither, so the choice shows but is off.

import { setPref } from "../../core/prefs.mjs";
import { addGroup } from "./group.mjs";

/** Which icon the user chose; install.sh keeps Zen's own icon on updates if it's "zen". */
export const ICON_PREF = "almost-arc.app-icon";

export const isMac = () => {
  try {
    return Services.appinfo.OS === "Darwin";
  } catch {
    return false;
  }
};

/** .../Zen.app, from .../Zen.app/Contents/Resources. */
const appBundle = () =>
  Services.dirsvc.get("GreD", Ci.nsIFile).path.replace(/\/Contents\/Resources\/?$/, "");

const exists = async (path) => {
  try {
    return await IOUtils.exists(path);
  } catch {
    return false;
  }
};

/** The folder holding app-icon.sh and assets/app-icon.png, or null. */
export async function installDir() {
  const chrome = PathUtils.join(PathUtils.profileDir, "chrome");
  const copy = PathUtils.join(chrome, "almost-arc-app");
  if (await exists(PathUtils.join(copy, "app-icon.sh"))) return copy;
  try {
    const info = await IOUtils.readJSON(PathUtils.join(chrome, "almost-arc-install.json"));
    if (info?.dir && (await exists(PathUtils.join(info.dir, "app-icon.sh")))) return info.dir;
  } catch {
    // no install record
  }
  return null;
}

/** app-icon.sh gives the bundle a custom icon, which macOS keeps in "Icon\r". */
const hasOurIcon = (bundle) => exists(`${bundle}/Icon\r`);

/** about:preferences can't load the mod's files directly, but data: images are allowed. */
async function iconDataUrl(dir) {
  const png = await IOUtils.read(PathUtils.join(dir, "assets", "app-icon.png"));
  let binary = "";
  for (let i = 0; i < png.length; i += 0x8000) {
    binary += String.fromCharCode(...png.subarray(i, i + 0x8000));
  }
  return `data:image/png;base64,${btoa(binary)}`;
}

const CSS = `
  .arc-icon-choices { gap: 12px; margin-block: 8px 4px; }
  .arc-icon-choice {
    align-items: center; gap: 8px; padding: 12px 18px 10px; cursor: pointer;
    border: 2px solid transparent; border-radius: 14px;
  }
  .arc-icon-choice:hover { background: color-mix(in srgb, currentColor 7%, transparent); }
  .arc-icon-choice[selected] { border-color: var(--in-content-accent-color, AccentColor); }
  .arc-icon-choice:focus-visible { outline: 2px solid var(--in-content-focus-outline-color, AccentColor); outline-offset: 2px; }
  .arc-icon-choice > img { width: 72px; height: 72px; object-fit: contain; box-sizing: border-box; }
  /* Zen's logo fills its square; app-icon.png has macOS's icon margin (824 of 1024) */
  .arc-icon-choice[data-value="zen"] > img { padding: 7px; }
  .arc-icon-choices[disabled] { opacity: .55; }
  .arc-icon-choices[disabled] > .arc-icon-choice { cursor: default; background: none; }
`;

/** Runs app-icon.sh; resolves with its exit code and last line of output. */
async function runAppIcon(dir, choice, bundle) {
  let output = "";
  let exitCode = 1;
  try {
    const { Subprocess } = ChromeUtils.importESModule("resource://gre/modules/Subprocess.sys.mjs");
    const proc = await Subprocess.call({
      command: "/bin/bash",
      arguments: [PathUtils.join(dir, "app-icon.sh"), choice, bundle],
      stderr: "stdout",
      environmentAppend: true,
      environment: {
        ALMOST_ARC_FROM_ZEN: "1",
        ALMOST_ARC_ICON_REFRESH: "1",
        PATH: "/usr/bin:/bin:/usr/sbin:/sbin",
      },
    });
    let chunk;
    while ((chunk = await proc.stdout.readString())) output += chunk;
    ({ exitCode } = await proc.wait());
  } catch (err) {
    output = `Error: ${err}`;
  }
  return { exitCode, last: output.trim().split("\n").pop() ?? "" };
}

/**
 * The "App icon" group: two tiles, Almost Arc's icon and Zen's.
 *
 * @returns {Promise<void>} resolves when the tiles show the current icon
 */
export function appIconGroup(doc, main) {
  const group = addGroup(doc, main, "App icon");
  const description = doc.createXULElement("description");
  description.className = "description-deemphasized";
  description.textContent = "Zen's icon in the Dock and Finder.";
  const style = doc.createElement("style");
  style.textContent = CSS;

  const tiles = doc.createXULElement("hbox");
  tiles.className = "arc-icon-choices";
  tiles.setAttribute("role", "radiogroup");
  tiles.setAttribute("aria-label", "App icon");
  const tile = (value, name, src) => {
    const box = doc.createXULElement("vbox");
    box.className = "arc-icon-choice";
    box.dataset.value = value;
    box.setAttribute("role", "radio");
    box.setAttribute("tabindex", "0");
    const img = doc.createElement("img");
    img.alt = "";
    if (src) img.src = src;
    const label = doc.createXULElement("label");
    label.textContent = name;
    box.append(img, label);
    tiles.appendChild(box);
    return img;
  };
  const ourImage = tile("almost-arc", "Almost Arc", "");
  tile("zen", "Zen", "chrome://branding/content/icon128.png");

  const status = doc.createXULElement("description");
  status.className = "description-deemphasized";
  status.hidden = true;
  group.append(style, description, tiles, status);

  const say = (text) => {
    status.textContent = text;
    status.hidden = !text;
  };
  const show = (value) => {
    for (const box of tiles.children) {
      const on = box.dataset.value === value;
      box.toggleAttribute("selected", on);
      box.setAttribute("aria-checked", String(on));
    }
  };
  let disabled = true;
  const setDisabled = (value) => {
    disabled = value;
    tiles.toggleAttribute("disabled", value);
    tiles.setAttribute("aria-disabled", String(value));
  };
  setDisabled(true);

  const bundle = appBundle();
  let dir = null;
  let current = "";

  async function choose(choice) {
    if (disabled || !dir || choice === current) return;
    setDisabled(true);
    show(choice);
    say("Changing Zen's icon…");
    const { exitCode, last } = await runAppIcon(dir, choice, bundle);
    if (exitCode === 0) {
      current = choice;
      setPref(ICON_PREF, choice);
      say("Done. If the Dock still shows the old one, it changes the next time you open Zen.");
    } else {
      show(current);
      const sudo = last.includes("couldn't") ? "sudo " : "";
      const command = `${sudo}"${PathUtils.join(dir, "app-icon.sh")}" ${choice}`;
      say(`${last.replace(/^Error: /, "Couldn't change it: ")} To do it in Terminal: ${command}`);
    }
    setDisabled(false);
  }

  tiles.addEventListener("click", (event) => {
    const box = event.target.closest?.(".arc-icon-choice");
    if (box) choose(box.dataset.value);
  });
  tiles.addEventListener("keydown", (event) => {
    const box = event.target.closest?.(".arc-icon-choice");
    if (!box) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      choose(box.dataset.value);
    } else if (/^Arrow(Left|Right|Up|Down)$/.test(event.key)) {
      event.preventDefault();
      [...tiles.children].find((other) => other !== box)?.focus();
    }
  });

  return (async () => {
    dir = await installDir();
    if (dir) {
      try {
        ourImage.src = await iconDataUrl(dir);
      } catch {
        // no picture; the tile still works
      }
    }
    current = (await hasOurIcon(bundle)) ? "almost-arc" : "zen";
    show(current);
    if (!dir) {
      say(
        "Available when Almost Arc is installed with Homebrew, the installer, the curl command or install.sh.",
      );
      return;
    }
    setDisabled(false);
  })();
}
