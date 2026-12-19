// Zen's spaces (gZenWorkspaces) and their themes, edited in Zen's color picker
// (gZenThemePicker).

/** The color picker's panel, and its pages of preset swatches. */
export const THEME_PANEL = "PanelUI-zen-gradient-generator";
export const PRESETS = "PanelUI-zen-gradient-generator-color-pages";

/** The space whose theme the picker is editing, or null. */
export function editedSpace(win) {
  try {
    return win.gZenThemePicker?.workspaceBeingEdited ?? null;
  } catch {
    return null;
  }
}

/** Sets a space's theme, saves it and repaints (the picker redraws its dots); false if the space is gone. */
export function setSpaceTheme(win, uuid, theme) {
  const space = win.gZenWorkspaces?.getWorkspaceFromId?.(uuid);
  if (!space) return false;
  space.theme = theme;
  win.gZenWorkspaces.saveWorkspace?.(space);
  win.gZenThemePicker?.onWorkspaceChange?.(space);
  return true;
}

/** Paints the current space's theme again (after something changed how it's painted). */
export function repaintActiveSpace(win) {
  const space = win.gZenWorkspaces?.getActiveWorkspace?.();
  if (space) win.gZenThemePicker?.onWorkspaceChange?.(space, true);
}

/**
 * Puts a theme on a space the way Zen's picker does (updateCurrentWorkspace):
 * set it, save the space, repaint and redraw the picker's dots. A space that
 * isn't the active one also gets its cached gradient redrawn.
 */
export function putThemeOnSpace(win, space, theme) {
  const picker = win.gZenThemePicker;
  space.theme = structuredClone(theme);
  const algorithm = theme.gradientColors[0]?.algorithm;
  if (algorithm) picker.useAlgo = algorithm;
  win.gZenWorkspaces?.saveWorkspace?.(space);
  picker.onWorkspaceChange?.(space);
  if (space.uuid !== win.gZenWorkspaces?.activeWorkspace) {
    picker.invalidateGradientCache?.(space.uuid);
    Services.obs.notifyObservers(null, "zen-space-gradient-update");
  }
}
