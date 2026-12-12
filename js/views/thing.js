// One thing's page: its statistics, its history, and its setup.

import { dayKey, formatDay, formatTime } from '../dates.js';
import { h } from '../dom.js';
import { icon } from '../icons.js';
import { pref, setPref } from '../prefs.js';
import { navigate } from '../router.js';
import { RANGES, rangeBounds } from '../stats.js';
import * as store from '../store.js';
import { confirmDialog, toast, toastError } from '../ui/feedback.js';
import { emptyState, pageHeader, plural, summarizeEntry, thingBadge } from '../ui/parts.js';
import { buildCards, renderCard } from './stat-cards.js';
import { thingEditor } from './thing-editor.js';

const TABS = [
  { key: 'stats', label: 'Statistics', icon: 'chart-spline' },
  { key: 'history', label: 'History', icon: 'list' },
  { key: 'setup', label: 'Setup', icon: 'sliders-horizontal' },
];

/** The row of period buttons that scopes every card under it. */
export function rangePicker(current, onPick) {
  return h(
    'div.range-row',
    { role: 'group', 'aria-label': 'Period' },
    RANGES.map((r) => h('button.pill', { type: 'button', 'aria-pressed': String(r.key === current), onclick: () => onPick(r.key) }, r.label)),
  );
}

function statsTab(thing, entries, rerender) {
  if (!entries.length) {
    return emptyState({
      title: 'Nothing logged yet',
      text: 'Statistics appear here as soon as there is a datapoint.',
      action: h('button.btn.primary', { type: 'button', onclick: () => navigate(`log/${thing.id}`) }, icon('plus', 18), 'Log the first one'),
    });
  }
  const now = Date.now();
  const rangeKey = pref('range', '30d');
  const oldest = entries[entries.length - 1].at;
  const range = rangeBounds(rangeKey, now, oldest);
  const groups = buildCards(thing, entries, range, now);
  const favorites = thing.favorites ?? [];
  const all = new Map(groups.flatMap((g) => g.cards).map((card) => [card.key, card]));

  const toggleStar = (key) => {
    const next = favorites.includes(key) ? favorites.filter((k) => k !== key) : [...favorites, key];
    store.saveThing({ ...thing, favorites: next }).catch(toastError);
  };
  const draw = (card) => renderCard(thing, card, { starred: favorites.includes(card.key), onStar: () => toggleStar(card.key) });
  const starred = favorites.map((key) => all.get(key)).filter(Boolean);

  return h(
    'div.stats',
    rangePicker(rangeKey, (key) => {
      setPref('range', key);
      rerender();
    }),
    starred.length
      ? h('section.stat-group', h('h2.group-title', icon('star', 16), 'Favorites'), starred.map(draw))
      : h('p.muted.small.hint', 'Tap the star on any card to keep it here at the top.'),
    groups.map((group) => {
      const rest = group.cards.filter((card) => !favorites.includes(card.key));
      return rest.length ? h('section.stat-group', h('h2.group-title', group.heading), rest.map(draw)) : null;
    }),
  );
}

const PAGE = 100;
const shown = new Map();

function historyTab(thing, entries, rerender) {
  if (!entries.length) {
    return emptyState({ title: 'Nothing logged yet', text: 'Every datapoint you log is listed here, newest first. Tap one to change or delete it.' });
  }
  const limit = shown.get(thing.id) ?? PAGE;
  const days = [];
  for (const entry of entries.slice(0, limit)) {
    const key = dayKey(entry.at);
    if (!days.length || days[days.length - 1].key !== key) days.push({ key, at: entry.at, entries: [] });
    days[days.length - 1].entries.push(entry);
  }
  return h(
    'div.history',
    h('p.muted.small', `${plural(entries.length, 'datapoint')} in all. Tap one to change or delete it.`),
    days.map((day) =>
      h(
        'section.day',
        h('h2.day-title', formatDay(day.at)),
        h(
          'ul.entry-list',
          day.entries.map((entry) =>
            h('li', h('a.entry-row', { href: `#/entry/${entry.id}` }, h('span.entry-time', formatTime(entry.at)), h('span.entry-text', summarizeEntry(thing, entry)), icon('chevron-right', 18))),
          ),
        ),
      ),
    ),
    entries.length > limit
      ? h(
          'button.btn',
          {
            type: 'button',
            onclick: () => {
              shown.set(thing.id, limit + PAGE);
              rerender();
            },
          },
          `Show ${Math.min(PAGE, entries.length - limit)} older`,
        )
      : null,
  );
}

function setupTab(thing, entries) {
  const countValues = (fieldId) => entries.filter((e) => e.values[fieldId] !== undefined).length;
  const remove = async () => {
    const ok = await confirmDialog({
      title: `Delete “${thing.name}”?`,
      message: [
        `This deletes the thing and its ${plural(entries.length, 'datapoint')}.`,
        'A safety copy of everything is kept under More, in case you change your mind.',
      ],
      confirm: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      await store.deleteThing(thing.id);
      navigate('', { replace: true });
      toast(`“${thing.name}” was deleted. A safety copy is under More.`);
    } catch (error) {
      toastError(error);
    }
  };
  return h(
    'div.editor',
    thingEditor(thing, {
      save: (next) => store.saveThing(next).catch(toastError),
      countValues,
      deleteField: (fieldId) => store.deleteFieldForever(thing.id, fieldId).catch(toastError),
    }),
    h('section.card.danger-zone', h('h2', 'Delete this thing'), h('p.muted', 'Removes it from the app together with everything logged for it.'), h('button.btn.danger-quiet', { type: 'button', onclick: remove }, icon('trash-2', 18), `Delete ${thing.name}`)),
  );
}

export function thingView({ id, tab = 'stats' }, rerender) {
  const thing = store.thing(id);
  if (!thing) {
    return h('div.page', pageHeader({ title: 'Not found' }), emptyState({ title: 'That thing is no longer here', text: 'It may have been deleted.' }));
  }
  const entries = store.entriesOf(id);
  const active = TABS.some((t) => t.key === tab) ? tab : 'stats';
  const content = active === 'history' ? historyTab(thing, entries, rerender) : active === 'setup' ? setupTab(thing, entries) : statsTab(thing, entries, rerender);
  return h(
    'div.page',
    { dataset: { color: thing.color } },
    pageHeader({
      title: thing.name,
      badge: thingBadge(thing),
      action: h('button.btn.primary', { type: 'button', onclick: () => navigate(`log/${thing.id}`) }, icon('plus', 18), 'Log'),
    }),
    h(
      'nav.tabs',
      { 'aria-label': `${thing.name} sections` },
      TABS.map((t) =>
        h('a.tab', { href: `#/thing/${thing.id}${t.key === 'stats' ? '' : `/${t.key}`}`, 'aria-current': t.key === active ? 'page' : null, onclick: (event) => {
          // Switching tabs replaces the address, so Back leaves the thing instead of walking through its tabs.
          event.preventDefault();
          navigate(`thing/${thing.id}${t.key === 'stats' ? '' : `/${t.key}`}`, { replace: true });
        } }, icon(t.icon, 18), t.label),
      ),
    ),
    content,
  );
}
