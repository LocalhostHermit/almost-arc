// Which Almost Arc is installed, and the newest one out on its channel.
//
// install.sh writes <profile>/chrome/almost-arc-install.json; Sine installs
// don't have it (Sine updates mods itself), so they're never checked.
// Release channel: the newest Release. Beta channel (installed with --beta): the
// newest tag. Each channel keeps its own cached answer, so switching checks again.

import { getPref, setPref } from "../../core/prefs.mjs";
import { VERSION, newestOf } from "./versions.mjs";

export const REPO = "localhosthermit/Almost-Arc";
const DAY = 86400;

/**
 * @typedef {{ version: string, method?: string, channel?: string, dir?: string }} Install
 * method "cli": Homebrew, the .pkg or the curl command (the almost-arc command);
 * anything else: a git checkout at `dir`.
 */

/** @returns {Promise<Install | null>} */
export async function readInstall() {
  try {
    const path = PathUtils.join(PathUtils.profileDir, "chrome", "almost-arc-install.json");
    const info = await IOUtils.readJSON(path);
    return info?.version ? info : null;
  } catch {
    return null;
  }
}

export const isBeta = (info) => info.channel === "beta";

async function askGitHub(win, beta) {
  const headers = { Accept: "application/vnd.github+json" };
  const api = `https://api.github.com/repos/${REPO}`;
  if (beta) {
    const response = await win.fetch(`${api}/tags?per_page=100`, { headers });
    return response.ok ? newestOf((await response.json()).map((tag) => tag.name)) : "";
  }
  const response = await win.fetch(`${api}/releases/latest`, { headers });
  return response.ok ? String((await response.json()).tag_name ?? "").replace(/^v/, "") : "";
}

/**
 * The newest version on the install's channel. Asks GitHub at most once a day,
 * and again whenever the installed version changed: an answer saved before an
 * update can be wrong after it (owner, 2026-11-28: a "1.2.10" saved while tag
 * v1.2.10 still existed was offered as newer than 1.2.10-beta.4).
 *
 * @returns {Promise<string>} "" if unknown (offline, never asked)
 */
export async function latestVersion(win, info, now = Math.floor(Date.now() / 1000)) {
  const suffix = isBeta(info) ? "-beta" : "";
  const lastCheck = `almost-arc.update-last-check${suffix}`; // seconds since epoch
  const askedFor = `${lastCheck}-version`; // the installed version that answer was for
  const latestPref = `almost-arc.update-latest${suffix}`;

  let latest = getPref(latestPref, "");
  if (now - getPref(lastCheck, 0) <= DAY && getPref(askedFor, "") === info.version) return latest;

  setPref(lastCheck, now);
  setPref(askedFor, info.version);
  try {
    const found = await askGitHub(win, isBeta(info));
    if (VERSION.test(found)) {
      latest = found;
      setPref(latestPref, found);
    }
  } catch {
    // offline: keep the saved answer
  }
  return latest;
}
