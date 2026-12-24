// Keys: undo and redo, select all, Delete and Escape for the selection.

export function keys(e) {
  const isMac = /Mac/.test(e.win.navigator.platform);

  function selectAll() {
    e.finishEdit();
    e.setTool("select");
    e.selected = new Set(e.doc.items);
    e.draw();
  }

  e.document.addEventListener(
    "keydown",
    (ev) => {
      if (ev.target === e.nameEl || ev.target === e.editor) return; // typing: its own undo, select all, delete
      // you last clicked outside the easel (the sidebar…): keys are Zen's (index.mjs sets this)
      if (e.document.documentElement.dataset.keys === "browser") return;
      const mod = isMac ? ev.metaKey && !ev.ctrlKey : ev.ctrlKey && !ev.metaKey;
      const key = ev.key?.toLowerCase();
      const take = () => {
        ev.preventDefault();
        ev.stopPropagation();
      };
      if (mod && !ev.altKey && key === "z") {
        take();
        if (ev.shiftKey) e.redo();
        else e.undo();
      } else if (mod && !ev.altKey && !ev.shiftKey && key === "y" && !isMac) {
        take();
        e.redo();
      } else if (mod && !ev.altKey && !ev.shiftKey && key === "a") {
        take();
        selectAll();
      } else if (!mod && (ev.key === "Backspace" || ev.key === "Delete") && e.selected.size) {
        take();
        const list = [...e.selected];
        e.selected = new Set();
        e.removeItems(list);
        e.draw();
      } else if (!mod && ev.key === "Escape" && e.selected.size) {
        take();
        e.selected = new Set();
        e.draw();
      }
    },
    true,
  );
}
