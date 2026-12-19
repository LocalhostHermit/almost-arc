// Running the update in the background. The mod lives in the profile, so its
// files can be replaced while Zen runs; they take effect after a restart.

import { isBeta } from "./release-check.mjs";

const TEN_MINUTES = 10 * 60 * 1000;

/** What to type in Terminal when the background update can't run. */
export function terminalCommand(info) {
  if (info.method !== "cli") return `cd "${info.dir}" && git pull && ./install.sh`;
  return isBeta(info) ? "almost-arc update --beta" : "almost-arc update";
}

/**
 * The command to run, or null if the almost-arc command isn't found.
 * Homebrew's comes first, then the .pkg's /usr/local/bin link, then the curl install's.
 *
 * @returns {Promise<{ command: string, arguments: string[] } | null>}
 */
export async function updateCommand(info) {
  if (info.method !== "cli") {
    const script = 'cd "$1" && git pull --ff-only && ./install.sh';
    return { command: "/bin/bash", arguments: ["-c", script, "almost-arc", info.dir] };
  }
  const home = Services.dirsvc.get("Home", Ci.nsIFile).path;
  const candidates = [
    "/opt/homebrew/bin/almost-arc",
    "/usr/local/bin/almost-arc",
    `${home}/.almost-arc/bin/almost-arc`,
  ];
  for (const command of candidates) {
    if (await IOUtils.exists(command)) {
      return { command, arguments: isBeta(info) ? ["update", "--beta"] : ["update"] };
    }
  }
  return null;
}

/**
 * Runs the command (killed after 10 minutes) and saves its output to
 * <profile>/almost-arc-update.log for troubleshooting.
 *
 * @returns {Promise<number>} the exit code; throws if it can't start
 */
export async function runUpdate(win, command) {
  const { Subprocess } = ChromeUtils.importESModule("resource://gre/modules/Subprocess.sys.mjs");
  const proc = await Subprocess.call({
    ...command,
    stderr: "stdout",
    environmentAppend: true,
    environment: {
      // install.sh: Zen is open on purpose; don't ask for a password (no Terminal to type it in)
      ALMOST_ARC_FROM_ZEN: "1",
      PATH: "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin",
    },
  });
  const killer = win.setTimeout(() => proc.kill(), TEN_MINUTES);
  let output = "";
  let chunk;
  while ((chunk = await proc.stdout.readString())) output += chunk;
  const { exitCode } = await proc.wait();
  win.clearTimeout(killer);
  try {
    await IOUtils.writeUTF8(PathUtils.join(PathUtils.profileDir, "almost-arc-update.log"), output);
  } catch {
    // the log is only for troubleshooting
  }
  return exitCode;
}
