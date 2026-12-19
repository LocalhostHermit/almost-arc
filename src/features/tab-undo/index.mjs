// Cmd+Z (Ctrl+Z elsewhere) undoes your last tab change from this session, like
// Arc: closing tabs, moving tabs (pinned tabs and folders too), pin and unpin,
// and changes to a space's theme in Zen's color picker.
// safeguards.mjs lists what keeps it from undoing anything you didn't do.

import { definePrefs, getPref } from "../../core/prefs.mjs";
import { debugLog } from "../../core/log.mjs";
import { History } from "./history.mjs";
import { startRecording } from "./record.mjs";
import { undoAction } from "./undo.mjs";
import {
  armAfterRestore,
  backUpBeforeUndo,
  isTyping,
  planStep,
  userInput,
  zenRestoring,
} from "./safeguards.mjs";

const PREF = "almost-arc.tab-undo";
const UNDOING_MS = 500; // changes this soon after an undo are the undo's own
const EASEL = "chrome://almostarc-easel/";

export default {
  name: "tab undo",

  start(win) {
    definePrefs({ [PREF]: true });
    if (!getPref(PREF, true)) return; // read when the window opens (the setting says restart Zen)
    const log = debugLog("undo");
    const history = new History(win);
    const input = userInput(win);
    const restore = armAfterRestore(win);
    let undoing = false;

    const canRecord = () =>
      restore.armed && !undoing && input.recent() && !zenRestoring(win) && !win.closed;
    const { themeUndone } = startRecording(win, {
      record: (action) => history.record(action),
      canRecord,
      log,
    });

    async function undo() {
      const step = history.pop();
      if (!step) return;
      const plan = planStep(step);
      if (plan.refuse) {
        console.warn(`[Almost Arc] tab undo refused: it would change ${plan.tabs} tabs`);
        log(`refused: the step changes ${plan.tabs} tabs`);
        history.clear(); // don't walk back past a suspicious step
        return;
      }
      if (plan.reopenOnly)
        log(`reopening ${plan.tabs} closed tabs, without putting them back in place`);
      try {
        await backUpBeforeUndo();
      } catch (err) {
        console.warn("[Almost Arc] tab undo: session backup failed", err);
      }
      undoing = true;
      try {
        // closes first (newest first), then the rest
        const closes = step.filter((action) => action.type === "close").reverse();
        const others = step.filter((action) => action.type !== "close").reverse();
        for (const action of [...closes, ...others]) {
          try {
            undoAction(win, action, { reopenOnly: plan.reopenOnly, log, themeUndone });
          } catch (err) {
            console.warn("[Almost Arc] tab undo:", err);
          }
        }
      } finally {
        win.setTimeout(() => (undoing = false), UNDOING_MS);
      }
    }

    const isMac = win.AppConstants.platform === "macosx";
    function onKey(event) {
      if (event.key?.toLowerCase() !== "z" || event.shiftKey || event.altKey) return;
      if (isMac ? !event.metaKey || event.ctrlKey : !event.ctrlKey || event.metaKey) return;
      if (isTyping(win)) return log("Cmd+Z: left to the text you're typing in");
      if (!history.size || undoing) return log("Cmd+Z: nothing to undo");
      event.preventDefault();
      event.stopPropagation();
      undo();
    }

    // An easel tab is a page in Zen's own process: its keys skip Zen's window
    // and only pass windowRoot. They're Zen's only when you last clicked outside
    // the easel (the page then has data-keys="browser"); otherwise Cmd+Z undoes
    // the drawing.
    const easelPage = (event) => {
      const doc = event.target?.ownerDocument ?? event.target;
      return String(doc?.documentURI ?? "").startsWith(EASEL) ? doc : null;
    };
    win.addEventListener("keydown", (event) => easelPage(event) || onKey(event), true);
    win.windowRoot.addEventListener(
      "keydown",
      (event) => {
        if (easelPage(event)?.documentElement?.dataset?.keys === "browser") onKey(event);
      },
      true,
    );
  },
};
