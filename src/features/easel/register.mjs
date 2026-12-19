// Serving the easel page as chrome://almostarc-easel/content/: a chrome manifest
// in <profile>/chrome/almost-arc-easel/ maps it to the page/ folder next to this
// module, wherever Sine or install.sh put the mod. The address stays the same,
// so saved easel tabs keep working.

export const HOST = "almostarc-easel";
export const PREFIX = `chrome://${HOST}/content/`;
const PAGE = new URL("./page/", import.meta.url).href;
// copies of the page that versions before 1.4 wrote next to the manifest
const OLD_COPIES = ["easel.html", "easel.js", "easel.css", "icon.svg", "menu-icon.svg"];

const dir = () => PathUtils.join(PathUtils.profileDir, "chrome", "almost-arc-easel");
const manifestPath = () => PathUtils.join(dir(), "easel.manifest");
const registry = () => Cc["@mozilla.org/chrome/chrome-registry;1"].getService(Ci.nsIChromeRegistry);

function registered() {
  try {
    registry().convertChromeURL(Services.io.newURI(`${PREFIX}easel.html`));
    return true;
  } catch {
    return false;
  }
}

function addManifest() {
  const manifest = Cc["@mozilla.org/file/local;1"].createInstance(Ci.nsIFile);
  manifest.initWithPath(manifestPath());
  if (!manifest.exists()) return false;
  Components.manager.QueryInterface(Ci.nsIComponentRegistrar).autoRegister(manifest);
  return true;
}

/** The page folder as a file: URL; the mod itself is loaded from a chrome: one. */
function pageFolder() {
  if (PAGE.startsWith("chrome:")) return registry().convertChromeURL(Services.io.newURI(PAGE)).spec;
  return PAGE;
}

/** Registers last time's manifest, unless the page is registered already. */
export function register() {
  if (registered()) return true;
  return addManifest() && registered();
}

/**
 * Points the manifest at this copy of the mod and registers it. Each window
 * does it; after the first, nothing changes.
 */
export async function setUpPage() {
  // Right away if the manifest is there from last time: a restored easel tab may load soon
  try {
    register();
  } catch (err) {
    console.warn("[Almost Arc] easel:", err);
  }
  const line = `content ${HOST} ${pageFolder()}\n`;
  let old = null;
  try {
    old = await IOUtils.readUTF8(manifestPath());
  } catch {
    // not written yet
  }
  if (old === line && registered()) return;
  await IOUtils.makeDirectory(dir(), { ignoreExisting: true });
  await IOUtils.writeUTF8(manifestPath(), line, { tmpPath: `${manifestPath()}.tmp` });
  addManifest(); // registering it again replaces the old mapping
  if (!registered()) throw new Error(`couldn't register chrome://${HOST}/`);
  for (const name of OLD_COPIES) {
    await IOUtils.remove(PathUtils.join(dir(), name), { ignoreAbsent: true }).catch(() => {});
  }
}
