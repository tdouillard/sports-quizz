/* Tiny DOM helper. el('div', { class: 'x', onclick: fn, 'data-id': 1 }, child, 'text', [more]).
   No inline style attributes (CSP): for dynamic values use setVars(node, { '--c1': '#fff' }) (CSSOM is allowed). */

export function el(tag, attrs = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (v === true) node.setAttribute(k, '');
    else node.setAttribute(k, String(v));
  }
  append(node, children);
  return node;
}

function append(node, children) {
  for (const c of children) {
    if (c == null || c === false) continue;
    if (Array.isArray(c)) append(node, c);
    else node.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
}

export function setVars(node, vars) {
  for (const [k, v] of Object.entries(vars)) node.style.setProperty(k, v);
  return node;
}
