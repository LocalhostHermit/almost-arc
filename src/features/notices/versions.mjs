// Almost Arc's version numbers: "X.Y.Z" is a Release, "X.Y.Z-beta.N" a beta for
// the next Release X.Y.Z, so 1.2.10-beta.1 < 1.2.10-beta.2 < 1.2.10 < 1.2.11-beta.1
// (owner, 2026-11-28). Anything else (1.2.8-linux.6, rc tags) is never offered.

export const VERSION = /^\d+\.\d+\.\d+(-beta\.\d+)?$/;

/** [major, minor, patch, beta]; a Release's beta is Infinity, so it sorts after its betas. */
function parse(version) {
  const m = String(version)
    .replace(/^v/, "")
    .match(/^(\d+)\.(\d+)\.(\d+)(?:-beta\.(\d+))?/);
  if (!m) return [0, 0, 0, Infinity];
  return [+m[1], +m[2], +m[3], m[4] === undefined ? Infinity : +m[4]];
}

/** True if version a is newer than b. */
export function newer(a, b) {
  const x = parse(a);
  const y = parse(b);
  for (let i = 0; i < 4; i++) if (x[i] !== y[i]) return x[i] > y[i];
  return false;
}

/** The newest valid version among tag names ("v1.2.0" ...), without the "v"; "" if none. */
export function newestOf(tags) {
  let best = "";
  for (const tag of tags) {
    const version = String(tag).replace(/^v/, "");
    if (VERSION.test(version) && (!best || newer(version, best))) best = version;
  }
  return best;
}
