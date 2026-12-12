// The first screen: every thing, each one tap away from logging.

import { backupIsDue, snoozeBackupNudge } from '../backup.js';
import { sparkline } from '../charts.js';
import { addDays, formatDayTime } from '../dates.js';
import { h } from '../dom.js';
import { isNumeric } from '../field-types.js';
import { icon } from '../icons.js';
import { installState, isInstalled } from '../install.js';
import { navigate } from '../router.js';
import { dailyFor } from '../stats.js';
import * as store from '../store.js';
import * as sync from '../sync.js';
import { summarizeEntry, thingBadge } from '../ui/parts.js';
import { TEMPLATES, startDraft } from './new-thing.js';

/** The number field whose trend the card shows: the one behind the first favorite, else the first one. */
function trendField(thing) {
  const live = thing.fields.filter((f) => !f.removed && isNumeric(f));
  for (const key of thing.favorites ?? []) {
    const match = live.find((f) => key.startsWith(`${f.id}:`));
    if (match) return match;
  }
  return live[0] ?? null;
}

function thingCard(thing, now) {
  const entries = store.entriesOf(thing.id);
  const last = entries[0];
  const field = trendField(thing);
  const start = addDays(now, -29);
  const end = addDays(now, 1);
  const trend = field ? dailyFor(entries.filter((e) => e.at >= start), field) : [];
  return h(
    'li.thing-card.card',
    { dataset: { color: thing.color } },
    h(
      'a.thing-main',
      { href: `#/thing/${thing.id}` },
      thingBadge(thing, 'big'),
      h('div.thing-text', h('h2', thing.name), h('p.muted.small', last ? `${formatDayTime(last.at, now)} · ${summarizeEntry(thing, last)}` : 'Nothing logged yet')),
    ),
    h('button.btn.primary.log-btn', { type: 'button', 'aria-label': `Log ${thing.name}`, onclick: () => navigate(`log/${thing.id}`) }, icon('plus', 20), 'Log'),
    trend.length > 1 ? h('a.thing-trend', { href: `#/thing/${thing.id}`, 'aria-label': `${thing.name} statistics`, title: `${field.name}, last 30 days` }, sparkline(trend, [start, end])) : null,
  );
}

function welcome() {
  return h(
    'div.welcome',
    h('img.welcome-logo', { src: 'assets/logo.svg', alt: '', width: 88, height: 88 }),
    h('h1', 'Thing Tracker'),
    h('p.lead', 'Track anything. Log it in a couple of taps, then watch the patterns appear.'),
    h('p.muted', sync.available ? 'Everything you record stays on this device, unless you choose to sync it.' : 'Everything you record stays on this device.'),
    h('button.btn.primary.big', { type: 'button', onclick: () => { startDraft(null); navigate('new'); } }, icon('plus', 20), 'Track your first thing'),
    h('p.muted.small', 'Or start from an example and change it to suit you:'),
    h(
      'div.template-row',
      TEMPLATES.map((t) => h('button.pill.template', { type: 'button', onclick: () => { startDraft(t); navigate('new'); } }, h('span', { 'aria-hidden': 'true' }, t.emoji), t.name)),
    ),
  );
}

function backupNudge(rerender) {
  return h(
    'aside.banner',
    icon('shield-check', 22),
    h('div', h('strong', 'Time for a backup'), h('p.muted.small', store.syncUser() ? 'Sync keeps your devices the same, so something deleted on one is deleted on all. A backup file is a separate copy that sync cannot change.' : 'Your data lives only on this device. A backup file keeps it safe if the device is lost or reset.')),
    h(
      'div.banner-actions',
      h('button.btn.small', { type: 'button', onclick: () => snoozeBackupNudge().then(rerender) }, 'Later'),
      h('button.btn.small.primary', { type: 'button', onclick: () => navigate('more') }, 'Back up'),
    ),
  );
}

function installNudge(rerender) {
  return h(
    'aside.banner',
    icon('monitor-smartphone', 22),
    h('div', h('strong', 'Install Thing Tracker'), h('p.muted.small', 'Put it on your home screen so it opens like any other app.')),
    h(
      'div.banner-actions',
      h('button.btn.small', { type: 'button', onclick: () => store.setMeta('installNudgeDismissed', true).then(rerender) }, 'No thanks'),
      h('button.btn.small.primary', { type: 'button', onclick: () => navigate('more') }, 'Show me'),
    ),
  );
}

export function homeView(params, rerender) {
  const things = store.things();
  if (!things.length) return h('div.page.home', welcome());
  const now = Date.now();
  const showInstall = !isInstalled() && installState() !== 'installed' && !store.meta('installNudgeDismissed') && store.allEntries().length >= 3;
  return h(
    'div.page.home',
    h('header.app-head', h('img', { src: 'assets/logo.svg', alt: '', width: 36, height: 36 }), h('h1', 'Thing Tracker')),
    backupIsDue(now) ? backupNudge(rerender) : showInstall ? installNudge(rerender) : null,
    h('ul.thing-list', things.map((thing) => thingCard(thing, now))),
    h('button.btn.add-thing', { type: 'button', onclick: () => { startDraft(null); navigate('new'); } }, icon('plus', 18), 'Track something new'),
  );
}
