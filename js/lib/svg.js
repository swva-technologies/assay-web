/* A small SVG/DOM builder. Interactive figures build their markup with it,
   node by node: the app never parses an HTML or SVG string (the pages enforce
   Trusted Types with no policy, so innerHTML would throw anyway). */

export const SVG_NS = 'http://www.w3.org/2000/svg';

function build(element, attrs, children) {
  for (const [name, value] of Object.entries(attrs || {})) {
    if (value === undefined || value === null || value === false) continue;
    if (/^on/i.test(name)) throw new Error(`event handler attribute refused: ${name}`);
    if (name === 'style') throw new Error('style attribute refused: the CSP allows no inline style');
    element.setAttribute(name, value === true ? '' : String(value));
  }
  for (const child of [].concat(children ?? [])) {
    if (child === null || child === undefined || child === false) continue;
    element.append(typeof child === 'string' || typeof child === 'number' ? String(child) : child);
  }
  return element;
}

/** An SVG element: svg('rect', { x: 0, y: 0, width: 10, height: 10 }). */
export function svg(name, attrs, children) {
  return build(document.createElementNS(SVG_NS, name), attrs, children);
}

/** An HTML element: h('p', { class: 'readout' }, ['text']). */
export function h(name, attrs, children) {
  return build(document.createElement(name), attrs, children);
}
