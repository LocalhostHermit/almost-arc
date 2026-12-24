// Tab undo's safeguards: AGENTS.md hard constraint 2, numbered in its order.
// An earlier version without them wiped the owner's pinned tabs and folders.
// Each has a test in tests/tab-undo.test.mjs.
//
//   1. Nothing is recorded until Zen has restored the session, plus 1.5 s
//      (armAfterRestore).
//   2. Only changes within 1.5 s of your own input are recorded (userInput).
//   3. Zen's moves while it puts folders back from the session aren't recorded
//      (zenRestoring).
//   4. An undo that would move, pin or unpin more than 5 tabs is refused and the
//      history cleared; a step of closes only may reopen more, without pinning
//      or folder moves (planStep).
//   5. The session file is backed up before every undo, the newest 10 kept
//      (backUpBeforeUndo).
//   6. A closed tab is reopened only if it's the one you closed (isSameClosedTab).
//   7. Cmd+Z while typing is left to the text (isTyping).

import { backUpSessionFile, lastClosedUrl, sessionRestored } from "../../zen/session.mjs";
import { restoringFolders } from "../../zen/tabs.mjs";

export const SETTLE_MS = 1500;
export const INPUT_WINDOW_MS = 1500;
export const MAX_TABS_PER_UNDO = 5;
export const KEEP_BACKUPS = 10;

const INPUT_EVENTS = ["mousedown", "mouseup", "click", "keydown", "drop", "dragend", "command"];

/** Safeguard 1: armed once Zen has restored the session and SETTLE_MS more have passed. */
export function armAfterRestore(win) {
  const state = { armed: false };
  sessionRestored(win).then(() => win.setTimeout(() => (state.armed = true), SETTLE_MS));
  return state;
}

/** Safeguard 2: whether a change follows your own (trusted) input closely enough. */
export function userInput(win) {
  let last = -Infinity;
  const mark = (event) => {
    if (event.isTrusted) last = Date.now();
  };
  for (const type of INPUT_EVENTS) win.addEventListener(type, mark, true);
  return { recent: () => Date.now() - last < INPUT_WINDOW_MS };
}

/** Safeguard 3: Zen is putting folders back from the session (its moves aren't yours). */
export const zenRestoring = (win) => restoringFolders(win);

/**
 * Safeguard 4: what an undo of this step may do.
 *
 * @param {{ type: string, tab?: object }[]} step
 * @returns {{ tabs: number, refuse: boolean, reopenOnly: boolean }}
 */
export function planStep(step) {
  const tabs = new Set(step.map((action) => action.tab ?? action)).size;
  const big = tabs > MAX_TABS_PER_UNDO;
  const closesOnly = step.every((action) => action.type === "close");
  return { tabs, refuse: big && !closesOnly, reopenOnly: big };
}

/** Safeguard 5: a copy of zen-sessions.jsonlz4 before every undo, the newest KEEP_BACKUPS kept. */
export const backUpBeforeUndo = () => backUpSessionFile(KEEP_BACKUPS);

/** Safeguard 6: whether the window's most recently closed tab is the one this close action closed. */
export const isSameClosedTab = (win, action) => lastClosedUrl(win) === action.url;

/**
 * Safeguard 7: typing somewhere (a web page's text field, the address bar, a
 * rename box). The OS input state is right for both web pages and Zen's own UI.
 */
export function isTyping(win) {
  try {
    if (win.windowUtils.IMEStatus !== Ci.nsIDOMWindowUtils.IME_STATUS_DISABLED) return true;
  } catch {
    // no input state: go by the focused element
  }
  const focused = win.document.commandDispatcher.focusedElement;
  return Boolean(
    focused &&
    (focused.localName === "input" ||
      focused.localName === "textarea" ||
      focused.isContentEditable),
  );
}
