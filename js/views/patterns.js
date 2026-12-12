// Patterns: put any two fields side by side, even from different things, and say
// in plain words whether they move together.

import { lineChart, scatterChart } from '../charts.js';
import { addDays, formatDate, formatDay, formatMonthYear, firstDayOfWeek } from '../dates.js';
import { h } from '../dom.js';
import { formatNumber, formatStat, formatTick, isComparable } from '../field-types.js';
import { pref, setPref } from '../prefs.js';
import { MIN_PAIRS, bucketFor, bucketValues, dailyFor, describeLink, pairByDay, rangeBounds } from '../stats.js';
import * as store from '../store.js';
import { emptyState, plural } from '../ui/parts.js';
import { axisOptions, renderCard } from './stat-cards.js';
import { rangePicker } from './thing.js';

function candidates() {
  const list = [];
  for (const thing of store.things()) {
    const fields = thing.fields.filter((f) => !f.removed && isComparable(f));
    for (const field of fields) {
      const label = fields.length === 1 && field.name.toLowerCase() === thing.name.toLowerCase() ? thing.name : `${thing.name}: ${field.name}`;
      list.push({ key: `${thing.id}/${field.id}`, thing, field, label });
    }
  }
  return list;
}

function picker(label, list, value, onPick) {
  const select = h(
    'select.select',
    { 'aria-label': label },
    list.map((c) => h('option', { value: c.key, selected: c.key === value }, c.label)),
  );
  select.addEventListener('change', () => onPick(select.value));
  return h('label.form-row', h('span.label', label), select);
}

function verdict(link, a, b, lag) {
  const n = link.n;
  if (link.strength === 'too-few') {
    return {
      headline: 'Not enough days yet',
      text: `This needs at least ${MIN_PAIRS} days where both were logged${lag ? ' on following days' : ''}. There ${n === 1 ? 'is' : 'are'} ${n} so far in this period.`,
    };
  }
  if (link.strength === 'flat') {
    return { headline: 'Nothing to compare', text: 'One of the two was the same on every one of these days, so there is no rise and fall to compare.' };
  }
  if (link.strength === 'none') {
    return { headline: 'No clear link', text: `Over ${plural(n, 'day')}, ${a.label} and ${b.label} did not rise and fall together.` };
  }
  const when = lag ? `The day after ${a.label} was ${a.field.type === 'yesno' ? 'yes' : 'higher'}` : `On days when ${a.label} was ${a.field.type === 'yesno' ? 'yes' : 'higher'}`;
  const then =
    b.field.type === 'yesno'
      ? `${b.label} was more often ${link.direction > 0 ? 'yes' : 'no'}`
      : `${b.label} tended to be ${link.direction > 0 ? 'higher' : 'lower'}${link.direction > 0 && !lag ? ' too' : ''}`;
  const headline = { slight: 'A slight link', moderate: 'A moderate link', strong: 'A strong link' }[link.strength];
  return { headline, text: `${when}, ${then}.` };
}

function seriesFor(daily, range, firstDay) {
  const unit = bucketFor(range.days);
  if (unit === 'day') return { points: daily, when: (p) => formatDay(p.t), grain: 'each day' };
  return {
    points: bucketValues(daily, unit, firstDay),
    when: (p) => (unit === 'week' ? `Week of ${formatDate(p.start)}` : formatMonthYear(p.start)),
    grain: unit === 'week' ? 'each week’s average' : 'each month’s average',
  };
}

export function patternsView(params, rerender) {
  const list = candidates();
  const head = h('header.app-head', h('h1', 'Patterns'));
  if (list.length < 2) {
    return h(
      'div.page',
      head,
      emptyState({
        title: 'Two things to compare',
        text: 'Patterns shows whether two fields rise and fall together, like sleep and mood. It needs at least two fields that hold numbers, scales, faces or yes/no answers. They can belong to the same thing or to different things.',
      }),
    );
  }
  const find = (key, fallback) => list.find((c) => c.key === key) ?? fallback;
  const a = find(pref('compareA'), list[0]);
  let b = find(pref('compareB'), list[1]);
  if (b.key === a.key) b = list.find((c) => c.key !== a.key);
  const lag = pref('compareLag', 0) === 1 ? 1 : 0;
  const rangeKey = pref('range', '30d');

  const now = Date.now();
  const entriesA = store.entriesOf(a.thing.id);
  const entriesB = store.entriesOf(b.thing.id);
  const oldest = Math.min(entriesA.at(-1)?.at ?? now, entriesB.at(-1)?.at ?? now);
  const range = rangeBounds(rangeKey, now, oldest);
  const firstDay = firstDayOfWeek();
  const within = (entries, from, to) => entries.filter((e) => e.at >= from && e.at < to);
  const dailyA = dailyFor(within(entriesA, range.start, range.end), a.field);
  const dailyB = dailyFor(within(entriesB, range.start, range.end), b.field);
  const pairs = pairByDay(dailyA, dailyB, lag);
  const link = describeLink(pairs);
  const words = verdict(link, a, b, lag);

  const set = (name, value) => {
    setPref(name, value);
    rerender();
  };

  const chartFor = (c, daily) => {
    const series = seriesFor(daily, range, firstDay);
    return h(
      'div.compare-chart',
      { dataset: { color: c.thing.color } },
      h('h4', h('span.key-line', { 'aria-hidden': 'true' }), c.label, h('span.muted.small', ` · ${series.grain}`)),
      daily.length
        ? lineChart({
            points: series.points,
            xDomain: [range.start, range.end],
            scale: axisOptions(c.field),
            formatY: (v) => formatTick(c.field, v),
            formatValue: (v) => formatStat(c.field, v),
            formatWhen: series.when,
            height: 150,
            ariaLabel: `${c.label} over time`,
          })
        : h('p.muted.callout', 'Nothing recorded in this period.'),
    );
  };

  const dayRows = () => {
    const days = new Map();
    for (const d of dailyA) days.set(d.day, { t: d.t, a: d.v, b: null });
    for (const d of dailyB) days.set(d.day, { ...(days.get(d.day) ?? { t: d.t, a: null }), b: d.v });
    return [...days.values()].sort((x, y) => y.t - x.t).map((d) => [formatDay(d.t), d.a === null ? '–' : formatStat(a.field, d.a), d.b === null ? '–' : formatStat(b.field, d.b)]);
  };

  const cards = [
    {
      key: 'verdict',
      title: 'What the numbers say',
      subtitle: lag ? `${a.label} on one day, ${b.label} on the next` : `${a.label} and ${b.label} on the same day`,
      body: [
        h('p.verdict', words.headline),
        h('p', words.text),
        link.r !== null
          ? h('p.muted.small', `Based on ${plural(link.n, 'day')}. Strength ${formatNumber(Math.abs(link.r), 2)} on a scale from 0 (none) to 1 (perfect). A link does not prove that one causes the other.`)
          : null,
      ],
      table: null,
    },
    {
      key: 'side-by-side',
      title: 'Side by side',
      subtitle: 'Each has its own scale, so they are drawn one above the other',
      body: [chartFor(a, dailyA), chartFor(b, dailyB)],
      table: dailyA.length || dailyB.length ? { head: ['Day', a.label, b.label], rows: dayRows() } : null,
    },
  ];
  if (pairs.length >= 3) {
    // Days with exactly the same two values share one dot, drawn larger, biggest first so small ones stay on top.
    const spots = new Map();
    for (const p of pairs) {
      const key = `${p.a}|${p.b}`;
      const spot = spots.get(key) ?? { a: p.a, b: p.b, n: 0, t: p.t };
      spot.n += 1;
      spot.t = p.t;
      spots.set(key, spot);
    }
    const dots = [...spots.values()].sort((x, y) => y.n - x.n);
    const repeats = dots.some((d) => d.n > 1);
    cards.push({
      key: 'scatter',
      title: 'Each dot is a day',
      subtitle: `Across: ${a.label}. Up: ${b.label}${lag ? ' the day after' : ''}.${repeats ? ' Bigger dots are several days.' : ''}`,
      body: h(
        'div.neutral-marks',
        scatterChart({
          points: dots,
          xScale: axisOptions(a.field),
          yScale: axisOptions(b.field),
          formatX: (v) => formatTick(a.field, v),
          formatY: (v) => formatTick(b.field, v),
          xTitle: a.label,
          yTitle: b.label,
          describe: (p) => [`${formatStat(a.field, p.a)} · ${formatStat(b.field, p.b)}`, p.n > 1 ? plural(p.n, 'day') : lag ? `${formatDay(p.t)} and ${formatDay(addDays(p.t, 1))}` : formatDay(p.t)],
          ariaLabel: `${a.label} against ${b.label}, one dot per day`,
        }),
      ),
      table: { head: ['Day', a.label, lag ? `${b.label} (next day)` : b.label], rows: [...pairs].reverse().map((p) => [formatDay(p.t), formatStat(a.field, p.a), formatStat(b.field, p.b)]) },
    });
  }

  return h(
    'div.page',
    head,
    h(
      'section.card.compare-controls',
      picker('Compare', list, a.key, (key) => set('compareA', key)),
      picker('with', list.filter((c) => c.key !== a.key), b.key, (key) => set('compareB', key)),
      h(
        'div.form-row',
        h('span.label', 'Looking at'),
        h(
          'div.segmented',
          h('button.seg', { type: 'button', 'aria-pressed': String(lag === 0), onclick: () => set('compareLag', 0) }, 'The same day'),
          h('button.seg', { type: 'button', 'aria-pressed': String(lag === 1), onclick: () => set('compareLag', 1) }, 'The day after'),
        ),
      ),
    ),
    rangePicker(rangeKey, (key) => set('range', key)),
    cards.map((card) => renderCard({ id: 'patterns' }, card)),
  );
}
