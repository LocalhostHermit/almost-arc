#!/usr/bin/env bash
# Almost Arc for Zen - manual install (no Sine needed).
# Usage:  ./install.sh                 (auto-detects Zen + default profile)
#         ZEN_PROFILE=/path/to/profile ZEN_APP=/path/to/zen/resources ./install.sh
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"

# ---- locate Zen ---------------------------------------------------------
case "$(uname)" in
  Darwin) ZEN_ROOT="$HOME/Library/Application Support/zen"
          ZEN_APP="${ZEN_APP:-/Applications/Zen.app/Contents/Resources}" ;;
  Linux)  ZEN_ROOT="$HOME/.zen"; [ -d "$ZEN_ROOT" ] || ZEN_ROOT="$HOME/.config/zen"
          ZEN_APP="${ZEN_APP:-}" ;;
  *) echo "Unsupported OS. Set ZEN_PROFILE and ZEN_APP and rerun."; exit 1 ;;
esac

# No Zen, or a Zen that has never been opened (no profile): get-zen.sh installs
# the official Zen and creates a profile. Only for the default locations.
if [ "$(uname)" = Darwin ] && [ -z "${ZEN_PROFILE:-}" ] && [ "$ZEN_APP" = /Applications/Zen.app/Contents/Resources ] &&
   { [ ! -d "$ZEN_APP" ] || ! awk -F= '/^\[Install/{f=1} f&&/^Default=/{ok=1} END{exit !ok}' "$ZEN_ROOT/profiles.ini" 2>/dev/null; }; then
  "$HERE/get-zen.sh" || exit 1
  echo
fi

if [ -z "${ZEN_PROFILE:-}" ]; then
  REL="$(awk -F= '/^\[Install/{f=1} f&&/^Default=/{print $2; exit}' "$ZEN_ROOT/profiles.ini")"
  ZEN_PROFILE="$ZEN_ROOT/$REL"
fi
[ -d "$ZEN_PROFILE" ] || { echo "Profile not found: $ZEN_PROFILE"; exit 1; }
if [ -z "$ZEN_APP" ] || [ ! -d "$ZEN_APP" ]; then
  echo "Zen install folder not found. Set ZEN_APP to the folder that contains Zen's omni.ja"
  echo "(e.g. /opt/zen) and rerun."; exit 1
fi

if [ "$(id -u)" -eq 0 ]; then
  echo "Don't run this with sudo: it would leave files in your Zen profile owned by root."
  echo "Run it as yourself; it asks for your password itself when it needs it."
  exit 1
fi

# ALMOST_ARC_FROM_ZEN=1: the Update button in Zen's update notice runs this while
# Zen is open on purpose (the mod's files take effect when Zen restarts).
# Otherwise Zen must be closed. On macOS, run from a Terminal, ask to quit it (the
# normal way, like Cmd+Q, so Zen saves your windows and tabs; never force-quit) and
# open it again at the end. Without a Terminal to ask in (the .pkg, CI), or on
# Linux, stop as before.
zen_running() { pgrep -xi zen >/dev/null 2>&1; }
reopen_zen() {
  # Same as about:support > Clear startup cache, so Zen loads the new scripts.
  rm -rf "$HOME/Library/Caches/zen/Profiles/"*/startupCache 2>/dev/null || true
  echo "Opening Zen again."
  open "${ZEN_APP%/Contents/Resources}" 2>/dev/null || open -a Zen 2>/dev/null || echo "Open Zen to see it."
}
REOPEN_ZEN=0
if [ "${ALMOST_ARC_FROM_ZEN:-0}" != 1 ] && zen_running; then
  if [ "$(uname)" = Darwin ] && { : </dev/tty; } 2>/dev/null; then
    printf 'Zen is open and needs to quit. Your windows and tabs are saved as usual.\nQuit Zen and continue? [Y/n] ' >/dev/tty
    ans=""; read -r ans </dev/tty || ans=n
    case "$ans" in
      ""|[Yy]*) ;;
      *) echo "Cancelled. Quit Zen (Cmd+Q), then run this again."; exit 1 ;;
    esac
    osascript -e 'tell application "Zen" to quit' >/dev/null 2>&1 || true
    echo "Quitting Zen (if it asks something, like closing tabs, answer it)..."
    for _ in $(seq 1 60); do zen_running || break; sleep 1; done
    if zen_running; then
      echo "Zen is still open. Quit it (Cmd+Q), then run this again."; exit 1
    fi
    REOPEN_ZEN=1
    # open it again however this ends (done, or stopped by an error)
    trap reopen_zen EXIT
  else
    echo "Please quit Zen first (Cmd+Q / close all windows), then rerun."; exit 1
  fi
fi

echo "Profile: $ZEN_PROFILE"
echo "Zen app: $ZEN_APP"
CHROME="$ZEN_PROFILE/chrome"
mkdir -p "$CHROME/JS"

# ---- 1. script loader (fx-autoconfig) ----------------------------------
SUDO=""; [ -w "$ZEN_APP" ] || SUDO="sudo"
if [ ! -f "$ZEN_APP/config.js" ]; then
  echo "Installing script loader into Zen (may ask for your password)..."
  if ! ERR="$( { $SUDO cp "$HERE/vendor/fx-autoconfig/program/config.js" "$ZEN_APP/" &&
                 $SUDO mkdir -p "$ZEN_APP/defaults/pref" &&
                 $SUDO cp "$HERE/vendor/fx-autoconfig/program/defaults/pref/config-prefs.js" "$ZEN_APP/defaults/pref/"
               } 2>&1 )"; then
    [ -n "$ERR" ] && echo "$ERR"
    if [ "$(uname)" = Darwin ] && printf '%s' "$ERR" | grep -q "Operation not permitted"; then
      # macOS 13+ "App Management": apps may only modify other apps when allowed; sudo can't bypass it
      case "${TERM_PROGRAM:-}" in
        Apple_Terminal) TERM_APP="Terminal" ;;
        iTerm.app)      TERM_APP="iTerm" ;;
        vscode)         TERM_APP="Visual Studio Code (or Cursor)" ;;
        WarpTerminal)   TERM_APP="Warp" ;;
        ghostty)        TERM_APP="Ghostty" ;;
        "")             TERM_APP="your terminal app" ;;
        *)              TERM_APP="$TERM_PROGRAM" ;;
      esac
      echo
      echo "macOS blocked changes to Zen.app. Your terminal needs permission to modify apps:"
      echo
      echo "  1. System Settings > Privacy & Security > App Management: turn on $TERM_APP"
      echo "  2. Quit $TERM_APP completely (Cmd+Q) and reopen it"
      echo "  3. Quit Zen and run this again (no sudo needed)"
      echo
      open "x-apple.systempreferences:com.apple.preference.security?Privacy_AppBundles" 2>/dev/null || true
    fi
    exit 1
  fi
else
  echo "Script loader already present in Zen (config.js) - leaving it."
fi
if [ ! -d "$CHROME/utils" ]; then
  cp -R "$HERE/vendor/fx-autoconfig/utils" "$CHROME/utils"
else
  echo "chrome/utils already exists (Sine/fx-autoconfig) - leaving it."
fi

# ---- app icon (macOS) ----------------------------------------------------
# Gives Zen.app the Almost Arc icon in the Dock and Finder (app-icon.sh: a Finder
# custom icon, the same as pasting one in Get Info). uninstall.sh removes it. Zen
# updates do too, like the loader. Skipped with ALMOST_ARC_ICON=0, or when you chose
# Zen's own icon in Settings > Almost Arc (almost-arc.app-icon = "zen").
APP_BUNDLE="${ZEN_APP%/Contents/Resources}"
if [ "$(uname)" = Darwin ] && [ "${ALMOST_ARC_ICON:-1}" != 0 ] &&
   [ "$APP_BUNDLE" != "$ZEN_APP" ] && [ -d "$APP_BUNDLE" ] && [ -f "$HERE/assets/app-icon.png" ]; then
  if grep -qs '^user_pref("almost-arc.app-icon", "zen");' "$ZEN_PROFILE/prefs.js"; then
    echo "Keeping Zen's own icon (your choice in Settings > Almost Arc)."
  else
    # A new icon (first install, or a Zen update removed it): restart the Dock too,
    # or it shows its cached copy of Zen's icon until Zen is opened a second time
    refresh=1; [ -e "$APP_BUNDLE/Icon"$'\r' ] && refresh=0
    if ALMOST_ARC_ICON_REFRESH=$refresh "$HERE/app-icon.sh" almost-arc "$APP_BUNDLE" >/dev/null 2>&1; then
      echo "Set the Almost Arc icon on Zen."
    else
      echo "Couldn't set the app icon (skipped; everything else still works)."
    fi
  fi
fi

# ---- 2. the mod -----------------------------------------------------------
# All of it in chrome/JS/almost-arc/, as the repo has it: its modules import each
# other and chrome.css @imports each feature's style.css, by relative paths.
# fx-autoconfig runs only the scripts directly in chrome/JS/, so two one-line
# loaders there import the entries.
MOD="$CHROME/JS/almost-arc"
rm -rf "$MOD"
mkdir -p "$MOD"
cp -R "$HERE/almost-arc.uc.mjs" "$HERE/pip.uc.mjs" "$HERE/chrome.css" "$HERE/preferences.json" \
      "$HERE/theme.json" "$HERE/src" "$MOD/"
cat > "$CHROME/JS/almost-arc.uc.mjs" <<'LOADER'
// ==UserScript==
// @name           Almost Arc
// @include        chrome://browser/content/browser.xhtml
// ==/UserScript==
// Written by Almost Arc's install.sh: the mod is in ./almost-arc/.
import "./almost-arc/almost-arc.uc.mjs";
LOADER
cat > "$CHROME/JS/almost-arc-pip.uc.mjs" <<'LOADER'
// ==UserScript==
// @name           Almost Arc: Picture-in-Picture
// @include        chrome://global/content/pictureinpicture/player.xhtml
// ==/UserScript==
// Written by Almost Arc's install.sh: the mod is in ./almost-arc/.
import "./almost-arc/pip.uc.mjs";
LOADER

# 1.3.6 and earlier: one arc*.uc.js per feature, and chrome/almost-arc.css
for f in arcToolbarTint arcUrlbarButtons arcUrlbarFit arcCompactSidebar arcDomainOnly arcAutoPip \
         arcTabUndo arcPipFlick arcPipLayout arcColorWheel arcSavedThemes arcSpaceScroll \
         arcGlanceBar arcEasel arcNotices arcSettings zzArcDebug zzPipDebug; do
  rm -f "$CHROME/JS/$f.uc.js"
done
rm -f "$CHROME/almost-arc.css"

# ---- 3. styles -----------------------------------------------------------
touch "$CHROME/userChrome.css"
sed -i.bak -e '/almost-arc\.css/d' -e '/almost-arc\/chrome\.css/d' "$CHROME/userChrome.css"
{ echo '@import url("JS/almost-arc/chrome.css");'; cat "$CHROME/userChrome.css"; } > "$CHROME/userChrome.css.tmp"
mv "$CHROME/userChrome.css.tmp" "$CHROME/userChrome.css"
rm -f "$CHROME/userChrome.css.bak"

# The App icon choice in Settings > Almost Arc (macOS) runs app-icon.sh; a copy in the
# profile, since the folder this runs from can be temporary (Homebrew's --beta)
if [ "$(uname)" = Darwin ]; then
  mkdir -p "$CHROME/almost-arc-app/assets"
  cp "$HERE/app-icon.sh" "$CHROME/almost-arc-app/" && chmod +x "$CHROME/almost-arc-app/app-icon.sh"
  cp "$HERE/assets/app-icon.png" "$CHROME/almost-arc-app/assets/"
fi

# What's installed and how to update it, for the new-release notice (src/features/notices).
VERSION="$(sed -n 's/^ *"version": *"\([^"]*\)".*/\1/p' "$HERE/theme.json" | head -1)"
METHOD=git; command -v almost-arc >/dev/null 2>&1 && METHOD=cli
# The almost-arc command sets ALMOST_ARC_BETA=1 for --beta installs: those get beta notices too.
CHANNEL=release; [ "${ALMOST_ARC_BETA:-0}" = 1 ] && CHANNEL=beta
DIR_JSON="$(printf '%s' "$HERE" | sed 's/\\/\\\\/g; s/"/\\"/g')"
printf '{"version": "%s", "method": "%s", "channel": "%s", "dir": "%s"}\n' "$VERSION" "$METHOD" "$CHANNEL" "$DIR_JSON" > "$CHROME/almost-arc-install.json"

# ---- 4. prefs (user.js, managed block) ----------------------------------
USERJS="$ZEN_PROFILE/user.js"
touch "$USERJS"
sed -i.bak '/\/\/ >>> almost-arc/,/\/\/ <<< almost-arc/d' "$USERJS"
cat >> "$USERJS" <<'PREFS'
// >>> almost-arc (managed by Almost Arc install.sh - edit or remove freely)
user_pref("toolkit.legacyUserProfileCustomizations.stylesheets", true);
user_pref("zen.view.use-single-toolbar", false);
user_pref("zen.view.compact.hide-toolbar", false);
user_pref("zen.urlbar.behavior", "float");
user_pref("browser.urlbar.trimWww", true);
user_pref("media.videocontrols.picture-in-picture.enable-when-switching-tabs.enabled", true);
PREFS
# PiP when Zen is fully covered or minimized: on macOS auto PiP (src/features/auto-pip) does it
# (Firefox's own version flashes a PiP open and shut), so Firefox's is off there.
OCCLUDED=true; [ "$(uname)" = Darwin ] && OCCLUDED=false
printf 'user_pref("media.videocontrols.picture-in-picture.enable-when-occluded.enabled", %s);\n// <<< almost-arc\n' "$OCCLUDED" >> "$USERJS"

echo
if [ "$REOPEN_ZEN" = 1 ]; then
  echo "Done."   # Zen opens again on exit (reopen_zen)
else
  echo "Done. Open Zen -> about:support -> 'Clear startup cache', and let it restart."
fi
echo "Note: if a Zen update ever removes the loader from the app folder, rerun this script (Zen shows a notice)."
