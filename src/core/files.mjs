// This Source Code Form is subject to the terms of the Mozilla Public
// License, v. 2.0. If a copy of the MPL was not distributed with this
// file, You can obtain one at https://mozilla.org/MPL/2.0/.

// JSON files in the profile folder (saved themes, easels ...). Writes are atomic
// (a temporary file, then a rename), so a crash never leaves half a file. A file
// that can't be read is moved aside as <name>.broken-<time>, never written over.

/**
 * @param {...string} parts  path inside the profile folder
 */
export function jsonFile(...parts) {
  const path = PathUtils.join(PathUtils.profileDir, ...parts);
  // set when an unreadable file couldn't be moved aside: writing would lose it
  let stuck = false;
  let writing = Promise.resolve();

  return {
    path,

    /**
     * @returns {Promise<unknown | null>} the data; null if there's no file, or it
     *   was unreadable (and is now moved aside)
     */
    async read() {
      if (!(await IOUtils.exists(path))) return null;
      try {
        const data = await IOUtils.readJSON(path);
        stuck = false;
        return data;
      } catch {
        try {
          await IOUtils.move(path, `${path}.broken-${Date.now()}`);
          stuck = false;
        } catch {
          stuck = true;
        }
        return null;
      }
    },

    /**
     * Writes after any write still running. Refused while an unreadable file is
     * still in the way.
     *
     * @param {unknown} data
     * @returns {Promise<boolean>} whether it was written
     */
    write(data) {
      const run = writing.then(async () => {
        if (stuck) return false;
        await IOUtils.makeDirectory(PathUtils.parent(path), { ignoreExisting: true });
        await IOUtils.writeJSON(path, data, { tmpPath: `${path}.tmp` });
        return true;
      });
      writing = run.catch(() => {});
      return run;
    },
  };
}
