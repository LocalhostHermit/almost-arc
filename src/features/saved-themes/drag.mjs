// Drag a swatch to reorder (owner, 2026-11-29). Pointer events, not HTML drag
// and drop (inside Zen's panel that would drag the window or start a link
// drag): press a swatch, move it 4 px or more and it follows the pointer through
// the list while the others slide around it; let go and the new order is saved.
// The click a drag ends with is swallowed, so dropping doesn't apply the theme.

const DRAG_PX = 4;
export const SLIDE_MS = 150;
const SWATCH = ".arc-saved-theme";

/**
 * @param {Element} list
 * @param {{ canStart: () => boolean, drop: (order: string[]) => void, cancel: () => void }} on
 * @returns {{ takeClick: () => boolean }} takeClick(): true for the click a drag ended with
 */
export function dragToReorder(list, on) {
  let drag = null; // { swatch, x, y, grabX, grabY, pointerId, moving }
  let swallowClick = false;

  // The dragged swatch stays under the pointer, wherever its slot is now
  // (owner, 2026-11-29: 1.3.3-beta.1 only jumped it from slot to slot)
  function follow(event) {
    const { swatch } = drag;
    swatch.style.translate = "";
    const rect = swatch.getBoundingClientRect();
    swatch.style.translate = `${event.clientX - drag.grabX - rect.left}px ${event.clientY - drag.grabY - rect.top}px`;
  }

  // The others slide to their new places instead of jumping: measure, move, play back
  function moveSliding(ref) {
    const others = [...list.children].filter((other) => other !== drag.swatch);
    const before = new Map(others.map((other) => [other, other.getBoundingClientRect()]));
    list.insertBefore(drag.swatch, ref);
    for (const other of others) {
      const was = before.get(other);
      other.style.transition = "none";
      other.style.translate = "";
      const now = other.getBoundingClientRect();
      const dx = was.left - now.left;
      const dy = was.top - now.top;
      if (!dx && !dy) {
        other.style.transition = "";
        continue;
      }
      other.style.translate = `${dx}px ${dy}px`;
      other.getBoundingClientRect(); // apply it before the transition starts
      other.style.transition = `translate ${SLIDE_MS}ms ease`;
      other.style.translate = "";
    }
  }

  list.addEventListener("pointerdown", (event) => {
    swallowClick = false;
    if (event.button !== 0 || !on.canStart()) return;
    const swatch = event.target?.closest?.(SWATCH);
    if (!swatch) return;
    const rect = swatch.getBoundingClientRect();
    drag = {
      swatch,
      x: event.clientX,
      y: event.clientY,
      grabX: event.clientX - rect.left,
      grabY: event.clientY - rect.top,
      pointerId: event.pointerId,
      moving: false,
    };
  });

  list.addEventListener("pointermove", (event) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    if (!drag.moving) {
      if (Math.hypot(event.clientX - drag.x, event.clientY - drag.y) < DRAG_PX) return;
      drag.moving = true;
      drag.swatch.setAttribute("dragging", "true");
      drag.swatch.style.transition = "none";
      list.setPointerCapture(event.pointerId);
    }
    event.preventDefault();
    // the nearest other swatch: go before it, or after it past its middle
    let best = null;
    let bestDistance = Infinity;
    for (const other of list.querySelectorAll(SWATCH)) {
      if (other === drag.swatch) continue;
      const rect = other.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const distance = Math.hypot(event.clientX - cx, event.clientY - cy);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = { other, after: event.clientX > cx };
      }
    }
    if (best) {
      const ref = best.after ? best.other.nextSibling : best.other;
      if (ref !== drag.swatch && ref !== drag.swatch.nextSibling) moveSliding(ref);
    }
    follow(event);
  });

  const end = (event, dropped) => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const { swatch, moving } = drag;
    drag = null;
    if (!moving) return;
    swallowClick = true;
    swatch.removeAttribute("dragging");
    list.releasePointerCapture(event.pointerId);
    if (!dropped) return on.cancel();
    // glide into its slot
    swatch.style.transition = `translate ${SLIDE_MS}ms ease`;
    swatch.style.translate = "";
    on.drop([...list.querySelectorAll(SWATCH)].map((s) => s.getAttribute("data-id")));
  };
  list.addEventListener("pointerup", (event) => end(event, true));
  list.addEventListener("pointercancel", (event) => end(event, false));

  return {
    takeClick() {
      const swallowed = swallowClick;
      swallowClick = false;
      return swallowed;
    },
  };
}
