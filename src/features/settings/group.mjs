/** The pane's name in about:preferences; gotoPref shows elements with this data-category. */
export const PANE = "paneAlmostArc";

/**
 * Appends a settings group (hidden until gotoPref shows the pane) with an optional title.
 *
 * @returns {Element} the group
 */
export function addGroup(doc, main, title) {
  const group = doc.createXULElement("groupbox");
  group.className = "highlighting-group";
  group.setAttribute("data-category", PANE);
  group.hidden = true;
  if (title) {
    const label = doc.createXULElement("label");
    const h2 = doc.createElement("h2");
    h2.textContent = title;
    label.appendChild(h2);
    group.appendChild(label);
  }
  main.appendChild(group);
  return group;
}
