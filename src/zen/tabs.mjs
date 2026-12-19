// Zen's tab extras: folders restoring at startup.

/** Zen is putting folders back from the last session (its moves aren't yours). */
export const restoringFolders = (win) => Boolean(win.gZenFolders?._sessionRestoring);
