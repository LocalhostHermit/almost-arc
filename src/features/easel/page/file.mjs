// The drawing's file, <profile>/almost-arc-easels/<id>.json. An unreadable file
// is moved aside, not overwritten.

export function easelFile(win, id) {
  const { IOUtils, PathUtils } = win;
  const dir = PathUtils.join(PathUtils.profileDir, "almost-arc-easels");
  const path = PathUtils.join(dir, `${id}.json`);
  return {
    /** When it last changed, or null. */
    async stamp() {
      try {
        return (await IOUtils.stat(path)).lastModified ?? null;
      } catch {
        return null;
      }
    },

    /** Its contents when the page opens, or null. */
    async load() {
      try {
        if (!(await IOUtils.exists(path))) return null;
        try {
          return await IOUtils.readJSON(path);
        } catch (err) {
          win.console.error("[easel] couldn't read", path, err);
          await IOUtils.move(path, `${path}.broken-${Date.now()}`).catch(() => {});
          return null;
        }
      } catch (err) {
        win.console.error("[easel] load failed", err);
        return null;
      }
    },

    /** Its contents, or null while another window is writing it. */
    async read() {
      try {
        return await IOUtils.readJSON(path);
      } catch {
        return null;
      }
    },

    async write(doc) {
      await IOUtils.makeDirectory(dir, { ignoreExisting: true });
      await IOUtils.writeJSON(path, doc, { tmpPath: `${path}.tmp` });
    },
  };
}
