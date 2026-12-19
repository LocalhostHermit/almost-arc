// The easel page's files: its HTML, CSS, icons, the page script (page.mjs) and
// the chrome manifest that serves them as chrome://almostarc-easel/content/.

import { easelPage } from "./page.mjs";

export const HOST = "almostarc-easel";
export const PREFIX = `chrome://${HOST}/content/`;

const CSS = `
:root {
--paper: #fbfaf8; --ink: #1d1c1a; --bar: rgba(255,255,255,.92); --bar-line: rgba(0,0,0,.09);
--muted: #6f6c66; --hover: rgba(0,0,0,.06); --on: rgba(0,0,0,.1); --select: #0084e8;
color-scheme: light;
}
@media (prefers-color-scheme: dark) {
:root {
  --paper: #1b1b1d; --ink: #eceae6; --bar: rgba(44,44,48,.92); --bar-line: rgba(255,255,255,.1);
  --muted: #a3a09a; --hover: rgba(255,255,255,.08); --on: rgba(255,255,255,.14); --select: #4aa8ff;
  color-scheme: dark;
}
}
* { box-sizing: border-box; }
[hidden] { display: none !important; }
html, body { margin: 0; height: 100%; overflow: hidden; background: var(--paper); color: var(--ink);
font: 13px/1.3 -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif; }
#ink { position: fixed; inset: 0; width: 100%; height: 100%; touch-action: none; cursor: crosshair; }
:root[data-tool="eraser"] #ink { cursor: cell; }
:root[data-tool="select"] #ink { cursor: default; }
:root[data-tool="text"] #ink { cursor: text; }
#editor { position: fixed; margin: 0; padding: 0; border: 0; background: transparent; resize: none; overflow: hidden;
white-space: pre; outline: 1px dashed var(--select); outline-offset: 4px; border-radius: 0; z-index: 1;
caret-color: var(--select); }
#name { position: fixed; top: 14px; left: 16px; width: min(360px, calc(100% - 32px)); padding: 6px 8px;
border: 0; border-radius: 8px; background: transparent; color: var(--ink);
font-family: inherit; font-size: 15px; font-weight: 600; line-height: 1.2; outline: none; }
#name::placeholder { color: var(--muted); }
#name:hover { background: var(--hover); }
#name:focus { background: var(--bar); box-shadow: 0 0 0 1px var(--bar-line); }
#bar { position: fixed; left: 0; right: 0; bottom: 18px; margin: 0 auto; width: max-content;
display: flex; align-items: center; gap: 4px; padding: 6px; max-width: calc(100% - 24px); flex-wrap: wrap;
justify-content: center; background: var(--bar); border: 1px solid var(--bar-line); border-radius: 14px;
box-shadow: 0 6px 24px rgba(0,0,0,.12); backdrop-filter: blur(12px); }
.group { display: flex; align-items: center; gap: 2px; }
.sep { width: 1px; height: 20px; background: var(--bar-line); margin: 0 4px; }
button { all: unset; display: grid; place-items: center; width: 30px; height: 30px; border-radius: 8px;
color: var(--ink); cursor: default; }
button:hover:not(:disabled) { background: var(--hover); }
button[aria-pressed="true"] { background: var(--on); }
button:disabled { opacity: .35; }
button:focus-visible { box-shadow: 0 0 0 2px var(--muted); }
button svg { width: 18px; height: 18px; fill: none; stroke: currentColor; stroke-width: 1.7;
stroke-linecap: round; stroke-linejoin: round; }
.dot { width: 16px; height: 16px; border-radius: 50%; background: var(--c); box-shadow: inset 0 0 0 1px rgba(0,0,0,.12); }
[data-color="ink"] .dot { background: var(--ink); }
[data-size] .dot { background: var(--ink); box-shadow: none; }
[data-size] .a { display: none; font-weight: 600; line-height: 1; color: var(--ink); }
:root[data-sizes="text"] [data-size] .dot { display: none; }
:root[data-sizes="text"] [data-size] .a { display: block; }
/* the same easel is in use in another Zen window (the window side sets data-idle) */
:root[data-idle] #ink, :root[data-idle] #name, :root[data-idle] #bar { filter: grayscale(1); opacity: .45; }
#broken { position: fixed; inset: 0; display: grid; place-items: center; color: var(--muted); font-size: 14px; }
`;

const svg = (d) => `<svg viewBox="0 0 24 24" aria-hidden="true">${d}</svg>`;
const ICONS = {
  select: svg('<path d="M6 4l12 7.5-5.2 1.3L10 18z"/>'),
  rect: svg('<rect x="4.5" y="6" width="15" height="12" rx="2"/>'),
  ellipse: svg('<ellipse cx="12" cy="12" rx="8" ry="6.5"/>'),
  arrow: svg('<path d="M5 19L19 5"/><path d="M10.5 5H19v8.5"/>'),
  text: svg('<path d="M6 7V5h12v2"/><path d="M12 5v14"/><path d="M9.5 19h5"/>'),
  pen: svg('<path d="M4 20l1-4L16 5a2.1 2.1 0 0 1 3 3L8 19z"/><path d="M14 7l3 3"/>'),
  eraser: svg(
    '<path d="M8 20h12"/><path d="M5.5 15.5l9-9a2 2 0 0 1 2.8 0l1.2 1.2a2 2 0 0 1 0 2.8L11 18H7.5z"/><path d="M10 11l4 4"/>',
  ),
  undo: svg('<path d="M9 14L4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'),
  redo: svg('<path d="M15 14l5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>'),
  clear: svg('<path d="M5 7h14"/><path d="M10 7V5h4v2"/><path d="M7 7l1 12h8l1-12"/>'),
};
const COLOR_NAMES = {
  ink: "Ink",
  "#e5484d": "Red",
  "#f76b15": "Orange",
  "#ffc53d": "Yellow",
  "#30a46c": "Green",
  "#0090ff": "Blue",
  "#8e4ec6": "Purple",
};
const SIZE_NAMES = { 2: "Thin", 5: "Medium", 10: "Thick" };
const TEXT_BUTTON_PX = { 2: 11, 5: 14, 10: 18 }; // the "A" on each size button for text

// tiny hash so a changed file gets a new URL (no stale cached copy after an update)
const hash = (s) => {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = (h * 33 + s.charCodeAt(i)) >>> 0;
  return h.toString(36);
};

/**
 * The easel page's files, by name, as they go in <profile>/chrome/almost-arc-easel/
 * (the window side writes and registers them).
 *
 * @returns {Record<string, string>}
 */
export function pageFiles() {
  const js = `// Almost Arc easel page. Written by Almost Arc; edits here are overwritten.\n(${easelPage.toString()})();\n`;
  const colors = Object.entries(COLOR_NAMES)
    .map(
      ([c, n]) =>
        `<button data-color="${c}" title="${n}" aria-label="${n}"><span class="dot" style="--c:${c === "ink" ? "var(--ink)" : c}"></span></button>`,
    )
    .join("");
  const sizes = Object.entries(SIZE_NAMES)
    .map(
      ([s, n]) =>
        `<button data-size="${s}" title="${n}" aria-label="${n}"><span class="dot" style="width:${Number(s) + 3}px;height:${Number(s) + 3}px"></span><span class="a" style="font-size:${TEXT_BUTTON_PX[s]}px">A</span></button>`,
    )
    .join("");
  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src chrome:; style-src chrome: 'unsafe-inline'; img-src chrome: data:">
<title>Untitled Easel</title>
<link rel="icon" href="icon.svg">
<link rel="stylesheet" href="easel.css?${hash(CSS)}">
</head>
<body>
<canvas id="ink"></canvas>
<input id="name" type="text" placeholder="Untitled Easel" aria-label="Easel name" spellcheck="false" autocomplete="off">
<div id="bar" role="toolbar" aria-label="Drawing tools">
<div class="group" id="tools">
  <button data-tool="select" title="Select: drag a box, or click; then drag to move, Delete to remove" aria-label="Select">${ICONS.select}</button>
  <button data-tool="pen" title="Pen" aria-label="Pen">${ICONS.pen}</button>
  <button data-tool="text" title="Text: click to type" aria-label="Text">${ICONS.text}</button>
  <button data-tool="rect" title="Rectangle (Shift: square)" aria-label="Rectangle">${ICONS.rect}</button>
  <button data-tool="ellipse" title="Ellipse (Shift: circle)" aria-label="Ellipse">${ICONS.ellipse}</button>
  <button data-tool="arrow" title="Arrow (Shift: straight or 45 degrees)" aria-label="Arrow">${ICONS.arrow}</button>
  <button data-tool="eraser" title="Eraser" aria-label="Eraser">${ICONS.eraser}</button>
</div>
<div class="sep"></div>
<div class="group" id="colors">${colors}</div>
<div class="sep"></div>
<div class="group" id="sizes">${sizes}</div>
<div class="sep"></div>
<div class="group">
  <button id="undo" title="Undo (Cmd+Z)" aria-label="Undo">${ICONS.undo}</button>
  <button id="redo" title="Redo (Cmd+Shift+Z)" aria-label="Redo">${ICONS.redo}</button>
  <button id="clear" title="Clear (Cmd+Z brings it back)" aria-label="Clear">${ICONS.clear}</button>
</div>
</div>
<textarea id="editor" hidden wrap="off" spellcheck="false" aria-label="Text"></textarea>
<div id="broken" hidden>This easel's address is broken, so there's nothing to show.</div>
<script src="easel.js?${hash(js)}"></script>
</body>
</html>
`;
  const icon = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16"><rect x="1.5" y="1.5" width="13" height="13" rx="3" fill="none" stroke="#8a8780" stroke-width="1.4"/><path d="M4.5 10.5c1.5-3 3-4 4-2.5s2 .5 3-2" fill="none" stroke="#8a8780" stroke-width="1.4" stroke-linecap="round"/></svg>\n`;
  return {
    "easel.html": html,
    "easel.css": CSS,
    "easel.js": js,
    "icon.svg": icon,
    // for Zen's + menu: drawn in the menu's text color, like Zen's own icons there
    "menu-icon.svg": `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" fill="none" stroke="context-fill" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"><path d="M2.75 13.25l.75-3 7.75-7.75a1.4 1.4 0 0 1 2 2L5.5 12.25z"/><path d="M9.75 4l2 2"/></svg>\n`,
    "easel.manifest": `content ${HOST} ./\n`,
  };
}
