// Zen's copy-link and site-settings buttons move out of the URL bar, like Arc:
// copy link just left of the URL pill, always visible; site settings at the
// right end of the toolbar. Copying shows a checkmark on the copy button for a
// moment (Zen's own "Copied" toast still shows).

import { waitFor } from "../../core/window.mjs";

const COPIED_MS = 1500;
const REPLACE_MS = 50; // after a toolbar rebuild, once CustomizableUI is done

/**
 * Puts the two buttons in place, if they and the toolbar are there. The URL pill
 * calls it too, once its group exists, to pull the copy button in beside it.
 *
 * @returns {boolean} whether they were placed
 */
export function placeButtons(win) {
  const doc = win.document;
  const target = doc.getElementById("nav-bar-customization-target");
  const container = doc.getElementById("urlbar-container");
  const copy = doc.getElementById("zen-copy-url-button");
  const site = doc.getElementById("zen-site-data-icon-button");
  if (!target || !container || !copy || !site) return false;

  for (const button of [copy, site]) {
    button.setAttribute("skipintoolbarset", "true"); // CustomizableUI leaves them alone
    button.setAttribute("arc-moved", "true");
  }
  // With the URL pill, copy sits in the pill's group so the two center as one
  const pill = doc.getElementById("arc-url-pill");
  const copyBefore = pill && container.contains(pill) ? pill : container;
  if (copy.nextElementSibling !== copyBefore) copyBefore.before(copy);
  if (target.lastElementChild !== site) target.append(site);
  return true;
}

export default {
  name: "URL bar buttons",

  async start(win) {
    const doc = win.document;
    await waitFor(win, () => placeButtons(win), { what: "Zen's copy and site buttons" });

    // The button and Cmd+Shift+C both run cmd_zenCopyCurrentURL
    let copiedTimer = 0;
    doc.getElementById("cmd_zenCopyCurrentURL")?.addEventListener("command", () => {
      const copy = doc.getElementById("zen-copy-url-button");
      if (!copy) return;
      copy.removeAttribute("arc-copied");
      copy.getBoundingClientRect(); // restarts the checkmark animation on a quick second copy
      copy.setAttribute("arc-copied", "true");
      win.clearTimeout(copiedTimer);
      copiedTimer = win.setTimeout(() => copy.removeAttribute("arc-copied"), COPIED_MS);
    });

    // Zen and CustomizableUI rebuild the toolbar (layout switch, customize mode)
    let pending = false;
    const replace = () => {
      if (pending) return;
      pending = true;
      win.setTimeout(() => {
        pending = false;
        placeButtons(win);
      }, REPLACE_MS);
    };
    const target = doc.getElementById("nav-bar-customization-target");
    new win.MutationObserver(replace).observe(target, { childList: true });
    win.addEventListener("aftercustomization", replace);
  },
};
