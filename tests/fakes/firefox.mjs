// In-memory stand-ins for Firefox's privileged globals, close enough to the real
// ones for our code: Services.prefs (default branch, user values, prefix
// observers, type checks), IOUtils (files in a Map) and PathUtils. install()
// puts fresh ones on globalThis and returns them for the test to inspect.

const PREF_INVALID = 0;
const PREF_STRING = 32;
const PREF_INT = 64;
const PREF_BOOL = 128;
const typeOf = (value) =>
  typeof value === "boolean" ? PREF_BOOL : typeof value === "number" ? PREF_INT : PREF_STRING;

function fakePrefs() {
  const defaults = new Map();
  const user = new Map();
  const observers = new Set();

  const current = (name) => (user.has(name) ? user.get(name) : defaults.get(name));
  const setIn = (map, name, value, notify) => {
    const existing = current(name);
    if (existing !== undefined && typeOf(existing) !== typeOf(value)) {
      throw new Error(`NS_ERROR_UNEXPECTED: ${name} has another type`);
    }
    map.set(name, value);
    if (notify) {
      for (const { domain, observer } of observers) {
        if (name.startsWith(domain)) observer.observe(null, "nsPref:changed", name);
      }
    }
  };
  const getter = (type) => (name, fallback) => {
    const value = current(name);
    if (value === undefined) {
      if (fallback !== undefined) return fallback;
      throw new Error(`NS_ERROR_UNEXPECTED: no pref ${name}`);
    }
    if (typeOf(value) !== type) throw new Error(`NS_ERROR_UNEXPECTED: ${name} has another type`);
    return value;
  };
  const branch = (map, notify) => ({
    setBoolPref: (name, value) => setIn(map, name, value, notify),
    setIntPref: (name, value) => setIn(map, name, value, notify),
    setStringPref: (name, value) => setIn(map, name, value, notify),
  });

  return {
    defaults,
    user,
    PREF_INVALID,
    PREF_STRING,
    PREF_INT,
    PREF_BOOL,
    ...branch(user, true),
    getDefaultBranch: () => ({
      ...branch(defaults, false),
      getBoolPref: (name, fallback) => (defaults.has(name) ? defaults.get(name) : fallback),
    }),
    getPrefType: (name) => (current(name) === undefined ? PREF_INVALID : typeOf(current(name))),
    getBoolPref: getter(PREF_BOOL),
    getIntPref: getter(PREF_INT),
    getStringPref: getter(PREF_STRING),
    addObserver: (domain, observer) => observers.add({ domain, observer }),
    removeObserver: (domain, observer) => {
      for (const entry of observers) {
        if (entry.domain === domain && entry.observer === observer) observers.delete(entry);
      }
    },
    get observerCount() {
      return observers.size;
    },
  };
}

function fakeIOUtils() {
  const files = new Map();
  const dirs = new Set();
  /** Every write: { path, tmpPath }, to check writes are atomic. */
  const writes = [];
  /** Paths whose next move fails, as when the disk refuses. */
  const failMove = new Set();
  const missing = (path) =>
    Object.assign(new Error(`NotFoundError: ${path}`), { name: "NotFoundError" });

  return {
    files,
    dirs,
    writes,
    failMove,
    exists: async (path) => files.has(path) || dirs.has(path),
    readUTF8: async (path) => {
      if (!files.has(path)) throw missing(path);
      return files.get(path);
    },
    readJSON: async (path) => {
      if (!files.has(path)) throw missing(path);
      return JSON.parse(files.get(path));
    },
    writeUTF8: async (path, text, { mode, tmpPath } = {}) => {
      writes.push({ path, tmpPath });
      const old = mode === "appendOrCreate" ? (files.get(path) ?? "") : "";
      files.set(path, old + text);
    },
    writeJSON: async (path, data, { tmpPath } = {}) => {
      writes.push({ path, tmpPath });
      files.set(path, JSON.stringify(data));
    },
    move: async (from, to) => {
      if (failMove.delete(from)) throw new Error(`NotAllowedError: ${from}`);
      if (!files.has(from)) throw missing(from);
      files.set(to, files.get(from));
      files.delete(from);
    },
    makeDirectory: async (path) => void dirs.add(path),
    copy: async (from, to) => {
      if (!files.has(from)) throw missing(from);
      files.set(to, files.get(from));
    },
    getChildren: async (dir) => [...files.keys()].filter((path) => path.startsWith(`${dir}/`)),
    remove: async (path) => void files.delete(path),
    stat: async (path) => {
      if (!files.has(path)) throw missing(path);
      return { size: files.get(path).length };
    },
  };
}

const PathUtils = {
  profileDir: "/profile",
  join: (...parts) => parts.join("/").replace(/\/+/g, "/"),
  parent: (path) => path.slice(0, path.lastIndexOf("/")) || "/",
};

/** Fresh fakes on globalThis. */
export function install() {
  const fakes = { Services: { prefs: fakePrefs() }, IOUtils: fakeIOUtils(), PathUtils };
  Object.assign(globalThis, fakes);
  return fakes;
}

/**
 * A window with a root element, event listeners and the global timers (so
 * node:test's mock timers drive it).
 */
export function fakeWindow({ rootAttributes = {} } = {}) {
  const attributes = new Map(Object.entries(rootAttributes));
  const listeners = new Map();
  return {
    document: {
      documentElement: {
        setAttribute: (name, value) => attributes.set(name, String(value)),
        getAttribute: (name) => attributes.get(name) ?? null,
        hasAttribute: (name) => attributes.has(name),
        removeAttribute: (name) => attributes.delete(name),
      },
    },
    attributes,
    addEventListener: (type, fn) => listeners.set(type, [...(listeners.get(type) ?? []), fn]),
    removeEventListener: (type, fn) =>
      listeners.set(
        type,
        (listeners.get(type) ?? []).filter((f) => f !== fn),
      ),
    dispatch: (type) => [...(listeners.get(type) ?? [])].forEach((fn) => fn({ type })),
    listenerCount: (type) => (listeners.get(type) ?? []).length,
    setInterval: (...args) => setInterval(...args),
    clearInterval: (id) => clearInterval(id),
    setTimeout: (...args) => setTimeout(...args),
    clearTimeout: (id) => clearTimeout(id),
  };
}
