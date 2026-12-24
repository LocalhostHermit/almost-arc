// The new-release notice (install.sh installs only; --beta installs also hear
// about newer betas). Its Update button runs the update in the background, then
// offers to restart Zen. style.css has the other notice: "scripts aren't running".

import { definePrefs, getPref, setPref } from "../../core/prefs.mjs";
import { latestVersion, readInstall, REPO } from "./release-check.mjs";
import { runUpdate, terminalCommand, updateCommand } from "./update.mjs";
import { newer } from "./versions.mjs";

const ON = "almost-arc.update-notice";
const SKIP = "almost-arc.update-skip"; // "Skip this version"
// On the default branch, which isn't saved: one window per session shows the notice.
const SHOWN = "almost-arc.update-shown-this-session";
const ID = "almost-arc-update";
const FIRST_CHECK = 10000; // ms after the window opens

const sessionBranch = () => Services.prefs.getDefaultBranch("");

/** Replaces this window's Almost Arc notice, if any, with a new one. */
async function notice(win, label, buttons, priority = "PRIORITY_INFO_MEDIUM") {
  try {
    const box = win.gNotificationBox ?? win.gBrowser.getNotificationBox();
    const old = box.getNotificationWithValue(ID);
    if (old) box.removeNotification(old);
    await box.appendNotification(ID, { label, priority: box[priority] }, buttons);
  } catch (err) {
    console.error("[Almost Arc] notice:", err);
  }
}

const whatsNew = (win, latest) => ({
  label: "What's new",
  callback: () => {
    win.openTrustedLinkIn(`https://github.com/${REPO}/releases/tag/v${latest}`, "tab");
    return true; // keep the notice
  },
});

function offer(win, latest, info) {
  let updating = false;
  notice(win, `Almost Arc ${latest} is out (you have ${info.version}).`, [
    {
      label: "Update",
      callback: () => {
        if (!updating) {
          updating = true;
          update(win, latest, info).finally(() => (updating = false));
        }
        return true;
      },
    },
    whatsNew(win, latest),
    { label: "Skip this version", callback: () => setPref(SKIP, latest) },
  ]);
}

async function update(win, latest, info) {
  const failed = (why) =>
    notice(
      win,
      `Couldn't update Almost Arc (${why}). Quit Zen and run in Terminal: ${terminalCommand(info)}`,
      [
        {
          label: "Copy command",
          callback: () => {
            Cc["@mozilla.org/widget/clipboardhelper;1"]
              .getService(Ci.nsIClipboardHelper)
              .copyString(terminalCommand(info));
            return true;
          },
        },
        whatsNew(win, latest),
      ],
      "PRIORITY_WARNING_MEDIUM",
    );

  let exitCode;
  try {
    const command = await updateCommand(info);
    if (!command) return failed("the almost-arc command wasn't found");
    await notice(win, `Updating Almost Arc to ${latest}…`, []);
    exitCode = await runUpdate(win, command);
  } catch (err) {
    return failed(String(err?.message ?? err));
  }
  if (exitCode !== 0) {
    return failed(`exit code ${exitCode}; details in almost-arc-update.log in your profile`);
  }
  return notice(win, `Almost Arc ${latest} is installed. Restart Zen to use it.`, [
    {
      label: "Restart Zen",
      callback: () => {
        Services.appinfo.invalidateCachesOnRestart(); // = about:support > Clear startup cache
        Services.startup.quit(Ci.nsIAppStartup.eAttemptQuit | Ci.nsIAppStartup.eRestart);
      },
    },
    whatsNew(win, latest),
  ]);
}

/** Checks once and shows the notice if a newer version is out on the install's channel. */
export async function check(win) {
  const info = await readInstall();
  if (!info) return;
  const latest = await latestVersion(win, info);
  if (!latest || !newer(latest, info.version)) return;
  if (getPref(SKIP, "") === latest || sessionBranch().getBoolPref(SHOWN, false)) return;
  sessionBranch().setBoolPref(SHOWN, true);
  offer(win, latest, info);
}

export default {
  name: "notices",
  start(win) {
    definePrefs({ [ON]: true });
    if (!getPref(ON, true)) return;
    win.setTimeout(
      () => check(win).catch((err) => console.error("[Almost Arc] update check:", err)),
      FIRST_CHECK,
    );
  },
};
