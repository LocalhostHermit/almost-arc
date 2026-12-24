// Domain-only (off by default, as in Arc): the URL bar shows just the domain,
// without www. or the path, while you're not typing. The full URL comes back
// when you click into it. The URL pill shows what the URL bar would.

import { definePrefs, getPref } from "../../core/prefs.mjs";
import { wrapUrlTrimming } from "../../zen/urlbar.mjs";

const PREF = "almost-arc.domain-only";

/** "https://www.github.com/zen" → "github.com"; null for about:, file: and the like. */
export function domainOnly(url) {
  if (!/^https?:\/\//.test(url)) return null;
  const host = url.split("/")[2];
  return host.startsWith("www.") ? host.slice(4) : host;
}

export default {
  name: "domain-only",

  async start(win) {
    definePrefs({ [PREF]: false });
    if (!getPref(PREF, false)) return; // read when the window opens (the setting says restart Zen)
    await wrapUrlTrimming(win, (url, zenTrim) => {
      const urlbar = win.gURLBar;
      if (urlbar.focused || urlbar.hasAttribute("breakout-extend")) return url; // typing
      return domainOnly(url) ?? zenTrim(url);
    });
  },
};
