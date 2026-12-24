// A small stand-in for a XUL/HTML document: enough of the DOM for code that
// builds elements, finds them by id, and listens for events. Elements keep
// plain properties (checked, value, src ...) as JS fields.

class FakeElement {
  constructor(doc, tagName) {
    this.ownerDocument = doc;
    this.tagName = tagName;
    this.attributes = new Map();
    this.children = [];
    this.parentNode = null;
    this.listeners = new Map();
    this.dataset = {};
    this.hidden = false;
    this.textContent = "";
    this.rect = { left: 0, right: 0, width: 0 };
    const props = new Map();
    this.style = {
      setProperty: (name, value) => props.set(name, value),
      getPropertyValue: (name) => props.get(name) ?? "",
      removeProperty: (name) => props.delete(name),
    };
  }

  /** Its `rect`: set it in a test to lay the element out. */
  getBoundingClientRect() {
    return this.rect;
  }

  get id() {
    return this.getAttribute("id") ?? "";
  }
  set id(value) {
    this.setAttribute("id", value);
  }
  get className() {
    return this.getAttribute("class") ?? "";
  }
  set className(value) {
    this.setAttribute("class", value);
  }

  setAttribute(name, value) {
    this.attributes.set(name, String(value));
  }
  getAttribute(name) {
    return this.attributes.get(name) ?? null;
  }
  hasAttribute(name) {
    return this.attributes.has(name);
  }
  removeAttribute(name) {
    this.attributes.delete(name);
  }
  toggleAttribute(name, force) {
    const on = force ?? !this.hasAttribute(name);
    if (on) this.setAttribute(name, "");
    else this.removeAttribute(name);
    return on;
  }

  appendChild(child) {
    child.remove();
    child.parentNode = this;
    this.children.push(child);
    return child;
  }
  append(...children) {
    for (const child of children) this.appendChild(child);
  }
  prepend(node) {
    node.remove();
    this.children.unshift(node);
    node.parentNode = this;
  }
  before(node) {
    const parent = this.parentNode;
    node.remove();
    parent.children.splice(parent.children.indexOf(this), 0, node);
    node.parentNode = parent;
  }
  after(node) {
    const parent = this.parentNode;
    node.remove();
    parent.children.splice(parent.children.indexOf(this) + 1, 0, node);
    node.parentNode = parent;
  }
  remove() {
    if (!this.parentNode) return;
    const siblings = this.parentNode.children;
    siblings.splice(siblings.indexOf(this), 1);
    this.parentNode = null;
  }

  get parentElement() {
    return this.parentNode;
  }
  get nextElementSibling() {
    const siblings = this.parentNode?.children ?? [];
    return siblings[siblings.indexOf(this) + 1] ?? null;
  }
  get firstElementChild() {
    return this.children[0] ?? null;
  }
  get lastElementChild() {
    return this.children.at(-1) ?? null;
  }
  contains(node) {
    for (const el of this.walk()) if (el === node) return true;
    return false;
  }

  /** Only ".class" selectors. */
  closest(selector) {
    const cls = selector.replace(/^\./, "");
    for (let el = this; el; el = el.parentNode) {
      if (el.className.split(" ").includes(cls)) return el;
    }
    return null;
  }

  focus() {
    this.ownerDocument.activeElement = this;
  }

  addEventListener(type, fn) {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), fn]);
  }
  /** Calls the listeners with { type, target, ...props }; returns the event. */
  dispatch(type, props = {}) {
    const event = { type, target: this, defaultPrevented: false, ...props };
    event.preventDefault = () => (event.defaultPrevented = true);
    for (const fn of this.listeners.get(type) ?? []) fn(event);
    return event;
  }

  *walk() {
    yield this;
    for (const child of this.children) yield* child.walk();
  }
}

/**
 * A document at `uri` whose body holds an element for each id in `ids`.
 * `defaultView` is the window passed in (or a bare object).
 */
export function fakeDocument({ uri = "about:blank", ids = [], view = {} } = {}) {
  const doc = { documentURI: uri, activeElement: null, defaultView: view };
  doc.createElement = (tag) => new FakeElement(doc, tag);
  doc.createXULElement = (tag) => new FakeElement(doc, tag);
  doc.createElementNS = (_namespace, tag) => new FakeElement(doc, tag);
  doc.documentElement = doc.createElement("html");
  doc.body = doc.createElement("body");
  doc.getElementById = (id) => {
    for (const el of doc.body.walk()) if (el.id === id) return el;
    return null;
  };
  /** Every element with this tag name, in document order. */
  doc.all = (tag) => [...doc.body.walk()].filter((el) => el.tagName === tag);
  for (const id of ids) {
    const el = doc.createElement("div");
    el.id = id;
    doc.body.appendChild(el);
  }
  return doc;
}
