// Zen's spaces (gZenWorkspaces) and their themes, edited in Zen's color picker
// (gZenThemePicker).

/** The color picker's panel. */
export const THEME_PANEL = "PanelUI-zen-gradient-generator";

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
