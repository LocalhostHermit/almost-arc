import js from "@eslint/js";
import globals from "globals";

// Firefox's privileged globals, available in every chrome window and module.
// Zen's own objects (gZenWorkspaces, gZenThemePicker ...) are deliberately not
// listed: features reach them through the window they're given, via src/zen/.
const firefoxChrome = {
  Services: "readonly",
  ChromeUtils: "readonly",
  IOUtils: "readonly",
  PathUtils: "readonly",
  Cc: "readonly",
  Ci: "readonly",
  Cu: "readonly",
  Components: "readonly",
};

export default [
  { ignores: ["node_modules/", "docs/", "vendor/"] },
  js.configs.recommended,
  {
    files: ["*.uc.mjs", "src/**/*.mjs"],
    languageOptions: { globals: { ...globals.browser, ...firefoxChrome } },
  },
  {
    files: ["tests/**/*.mjs", "eslint.config.mjs"],
    languageOptions: { globals: globals.node },
  },
];
