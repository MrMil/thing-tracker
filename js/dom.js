// Tiny DOM builders. Text always goes in as text nodes, never as HTML,
// because thing names, field names and notes are typed by the user.

const SVG_NS = 'http://www.w3.org/2000/svg';

function applyAttrs(el, attrs) {
  for (const [key, value] of Object.entries(attrs)) {
    if (value === null || value === undefined || value === false) continue;
    if (key.startsWith('on') && typeof value === 'function') {
      el.addEventListener(key.slice(2).toLowerCase(), value);
    } else if (key === 'class') {
      for (const name of String(value).split(/\s+/)) if (name) el.classList.add(name);
    } else if (key === 'style') {
      // Set through the CSSOM: the page's Content-Security-Policy forbids style attributes.
      for (const [prop, v] of Object.entries(value)) {
        if (v === null || v === undefined || v === false) continue;
        if (prop.startsWith('--')) el.style.setProperty(prop, v);
        else el.style[prop] = v;
      }
    } else if (key === 'dataset') {
      for (const [k, v] of Object.entries(value)) if (v !== null && v !== undefined) el.dataset[k] = v;
    } else if (key === 'value' || key === 'checked' || key === 'disabled' || key === 'selected' || key === 'open') {
      el[key] = value;
    } else if (value === true) {
      el.setAttribute(key, '');
    } else {
      el.setAttribute(key, value);
    }
  }
}

function append(el, children) {
  for (const child of children) {
    if (child === null || child === undefined || child === false || child === '') continue;
    if (Array.isArray(child)) append(el, child);
    else if (child instanceof Node) el.appendChild(child);
    else el.appendChild(document.createTextNode(String(child)));
  }
}

function build(create, spec, args) {
  const [tagAndId, ...classes] = spec.split('.');
  const [tag, id] = tagAndId.split('#');
  const el = create(tag || 'div');
  if (id) el.id = id;
  for (const c of classes) el.classList.add(c);
  let children = args;
  const first = args[0];
  if (first && typeof first === 'object' && !(first instanceof Node) && !Array.isArray(first)) {
    applyAttrs(el, first);
    children = args.slice(1);
  }
  append(el, children);
  return el;
}

/** h('button.btn.primary', { onclick }, 'Save') */
export function h(spec, ...args) {
  return build((tag) => document.createElement(tag), spec, args);
}

/** Same as h() but for SVG elements. */
export function s(spec, ...args) {
  return build((tag) => document.createElementNS(SVG_NS, tag), spec, args);
}

export function clear(el) {
  el.replaceChildren();
  return el;
}

export function newId() {
  if (globalThis.crypto?.randomUUID) return crypto.randomUUID();
  return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}
