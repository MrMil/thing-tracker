// Small pieces several screens share.

import { h } from '../dom.js';
import { formatValue } from '../field-types.js';
import { icon } from '../icons.js';
import { goBack } from '../router.js';

/** The bar at the top of a screen that is not one of the three main tabs. */
export function pageHeader({ title, backTo = '', badge = null, action = null }) {
  return h(
    'header.page-head',
    h('button.icon-btn', { type: 'button', 'aria-label': 'Back', onclick: () => goBack(backTo) }, icon('chevron-left', 24)),
    badge,
    h('h1', title),
    action,
  );
}

/** A thing's emoji on a tint of its colour. */
export function thingBadge(thing, size = '') {
  return h(`span.badge${size ? `.${size}` : ''}`, { dataset: { color: thing.color }, 'aria-hidden': 'true' }, thing.emoji || (thing.name.trim()[0] ?? '?').toUpperCase());
}

export function emptyState({ title, text, action = null }) {
  return h('div.empty', h('h2', title), text ? h('p', text) : null, action);
}

/** One line saying what a datapoint holds: "7" for a one-field thing, "Level: 7 · Where: Back" otherwise. */
export function summarizeEntry(thing, entry) {
  const parts = [];
  const fields = thing.fields.filter((f) => entry.values[f.id] !== undefined);
  for (const field of fields) {
    const text = formatValue(field, entry.values[field.id]);
    parts.push(fields.length > 1 || thing.fields.filter((f) => !f.removed).length > 1 ? `${field.name}: ${text}` : text);
  }
  return parts.join(' · ');
}

export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
