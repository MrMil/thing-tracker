// Every statistic the app can show about a thing, as a list of cards. Each card
// has a stable key (`<field id>:<kind>`, or `thing:<kind>`) so it can be starred
// as a favorite and stay starred while fields are renamed or reordered.

import { MINUTE_STEPS, columnChart, lineChart, rankedBars } from '../charts.js';
import { dayKey, firstDayOfWeek, formatDate, formatDay, formatDayTime, formatMonthYear, formatWeekday, weekdayNames } from '../dates.js';
import { h } from '../dom.js';
import { FACES, addsUp, fixedDomain, formatDuration, formatNumber, formatStat, formatTick, formatValue, isNumeric } from '../field-types.js';
import { icon } from '../icons.js';
import {
  RANGES,
  bucketFor,
  bucketValues,
  dailyValues,
  dayStreaks,
  daypartStats,
  fieldPoints,
  loggingCounts,
  optionCounts,
  previousRange,
  summarize,
  valueCounts,
  weekdayStats,
} from '../stats.js';
import { plural } from '../ui/parts.js';

const between = (points, range) => points.filter((p) => p.t >= range.start && p.t < range.end);
const rangeWords = (range) => (RANGES.find((r) => r.key === range.key)?.label ?? '').toLowerCase();

function tile(label, value, note = null) {
  return h('div.tile', h('span.tile-label', label), h('span.tile-value', value), note ? h('span.tile-note', note) : null);
}

const nothing = (text = 'Nothing recorded in this period.') => h('p.muted.callout', text);

/** How far apart two averages are, in the field's own terms and without a sign. */
function formatGap(field, gap) {
  const size = Math.abs(gap);
  if (field.type === 'duration' || field.type === 'time') return formatDuration(size);
  if (field.type === 'yesno') return `${formatNumber(size * 100, 0)} points`;
  if (field.type === 'whole' || field.type === 'decimal') return field.unit ? `${formatNumber(size, 2)} ${field.unit}` : formatNumber(size, 2);
  return formatNumber(size, 1);
}

/** "▲ 0.8 higher than the 30 days before". Direction is stated, never judged: higher is not always better. */
function changeLine(field, range, nowMean, beforeMean) {
  if (range.key === 'all') return null;
  const period = `the ${rangeWords(range)} before`;
  if (beforeMean === null) return h('p.change', `Nothing was recorded in ${period}, so there is no change to show yet.`);
  let gap = nowMean - beforeMean;
  if (field.type === 'time') gap = ((((gap + 720) % 1440) + 1440) % 1440) - 720;
  const tiny = Math.abs(gap) < (field.type === 'duration' || field.type === 'time' ? 0.5 : 0.05) || (field.type === 'yesno' && Math.abs(gap) < 0.005);
  if (tiny) return h('p.change', h('span.change-mark', '='), ` About the same as ${period}.`);
  const up = gap > 0;
  const word = field.type === 'time' ? (up ? 'later' : 'earlier') : up ? 'higher' : 'lower';
  return h('p.change', h('span.change-mark', up ? '▲' : '▼'), ` ${formatGap(field, gap)} ${word} than ${period}.`);
}

export function axisOptions(field) {
  const domain = fixedDomain(field);
  if (domain) return { domain, integers: field.type !== 'yesno' };
  if (field.type === 'duration' || field.type === 'time') return { candidates: MINUTE_STEPS };
  if (field.type === 'whole') return { integers: true };
  return {};
}

/** Bars claim an amount, so they are only used where the bottom of the axis means "none". */
function marksFor(field) {
  return addsUp(field) || fixedDomain(field) ? 'bar' : 'dot';
}

// ---------- number fields ----------

function overTimeCard(thing, field, points, range, firstDay) {
  const sum = addsUp(field);
  const now = between(points, range);
  const before = between(points, previousRange(range));
  const daily = dailyValues(now, sum ? 'sum' : 'mean');
  const basis = sum ? daily.map((d) => d.v) : now.map((p) => p.v);
  const beforeBasis = sum ? dailyValues(before, 'sum').map((d) => d.v) : before.map((p) => p.v);
  const stats = summarize(basis);
  const beforeStats = summarize(beforeBasis);
  const isTime = field.type === 'time';
  const isYesNo = field.type === 'yesno';

  let series;
  let grain;
  let whenOf;
  // A single day of yes/no is all-or-nothing, which draws as a zigzag; a week's share says something.
  const unit = isYesNo && range.days > 14 && range.days <= 92 ? 'week' : bucketFor(range.days);
  if (!sum && !isYesNo && range.days <= 7) {
    series = now;
    grain = 'Every datapoint';
    whenOf = (p) => formatDayTime(p.t);
  } else if (unit === 'day') {
    series = daily;
    grain = sum ? 'Each day’s total' : isYesNo ? 'Share of yes each day' : 'Each day’s average';
    whenOf = (p) => formatDay(p.t);
  } else {
    series = bucketValues(daily, unit, firstDay);
    const per = unit === 'week' ? 'week' : 'month';
    grain = sum ? `Average day in each ${per}` : isYesNo ? `Share of yes each ${per}` : `Each ${per}’s average`;
    whenOf = (p) => (unit === 'week' ? `Week of ${formatDate(p.start)}` : formatMonthYear(p.start));
  }

  const body = [];
  if (!stats.count) {
    body.push(nothing());
  } else {
    const last = now[now.length - 1];
    const tiles = isYesNo
      ? [tile('Yes', formatStat(field, stats.mean), `of ${plural(stats.count, 'answer')}`)]
      : sum
        ? [
            tile('Average day', formatStat(field, stats.mean)),
            tile('Lowest day', formatStat(field, stats.min)),
            tile('Highest day', formatStat(field, stats.max)),
            tile('Total', formatStat(field, now.reduce((a, p) => a + p.v, 0))),
          ]
        : [
            tile(isTime ? 'Usual time' : 'Average', formatStat(field, stats.mean)),
            tile(isTime ? 'Earliest' : 'Lowest', formatStat(field, stats.min)),
            tile(isTime ? 'Latest' : 'Highest', formatStat(field, stats.max)),
            tile('Most recent', formatStat(field, last.v), formatDay(last.t)),
          ];
    body.push(h('div.tiles', tiles));
    body.push(changeLine(field, range, stats.mean, beforeStats.mean));
    body.push(
      lineChart({
        points: series,
        xDomain: [range.start, range.end],
        scale: axisOptions(field),
        formatY: (v) => formatTick(field, v),
        formatValue: (v) => formatStat(field, v),
        formatWhen: whenOf,
        ariaLabel: `${field.name} over time, ${grain.toLowerCase()}`,
      }),
    );
  }
  return {
    key: `${field.id}:overtime`,
    title: isYesNo ? `${field.name}: how often it was yes` : `${field.name} over time`,
    subtitle: stats.count ? grain : null,
    body,
    table: stats.count ? { head: ['When', field.name], rows: series.map((p) => [whenOf(p), formatStat(field, p.v)]) } : null,
  };
}

function weekdayCard(field, points, range, firstDay) {
  const sum = addsUp(field);
  const daily = dailyValues(between(points, range), sum ? 'sum' : 'mean');
  const long = weekdayNames(true);
  const short = weekdayNames(false);
  const slots = weekdayStats(daily, firstDay);
  const bars = slots.map((slot) => ({ label: short[slot.dow], value: slot.mean, tip: `${long[slot.dow]} · ${plural(slot.n, 'day')}` }));
  return {
    key: `${field.id}:weekday`,
    title: `${field.name} by day of the week`,
    subtitle: sum ? 'Average daily total on each weekday' : field.type === 'yesno' ? 'Share of yes on each weekday' : 'Average on each weekday',
    body: daily.length
      ? columnChart({
          bars,
          scale: axisOptions(field),
          marks: marksFor(field),
          formatY: (v) => formatTick(field, v),
          formatValue: (v) => formatStat(field, v),
          ariaLabel: `${field.name} by day of the week`,
        })
      : nothing(),
    table: daily.length ? { head: ['Day', field.name, 'Days counted'], rows: slots.map((slot) => [long[slot.dow], slot.mean === null ? '–' : formatStat(field, slot.mean), String(slot.n)]) } : null,
  };
}

function daypartCard(field, points, range) {
  const sum = addsUp(field);
  const now = between(points, range);
  const parts = daypartStats(now, sum ? 'sum' : 'mean');
  return {
    key: `${field.id}:daypart`,
    title: `${field.name} by time of day`,
    subtitle: sum ? 'Total in each part of the day' : field.type === 'yesno' ? 'Share of yes in each part of the day' : 'Average in each part of the day',
    body: now.length
      ? columnChart({
          bars: parts.map((p) => ({ label: p.label, value: p.value, tip: `${p.label} (${p.hint}) · ${plural(p.n, 'datapoint')}` })),
          scale: axisOptions(field),
          marks: marksFor(field),
          formatY: (v) => formatTick(field, v),
          formatValue: (v) => formatStat(field, v),
          ariaLabel: `${field.name} by time of day`,
        })
      : nothing(),
    table: now.length ? { head: ['Part of day', field.name, 'Datapoints'], rows: parts.map((p) => [`${p.label} (${p.hint})`, p.value === null ? '–' : formatStat(field, p.value), String(p.n)]) } : null,
  };
}

function spreadCard(field, points, range) {
  const now = between(points, range);
  const [lo, hi] = fixedDomain(field);
  const counts = valueCounts(now, lo, hi);
  const name = (v) => (field.type === 'faces' ? `${FACES[v - 1].emoji} ${FACES[v - 1].label}` : String(v));
  return {
    key: `${field.id}:spread`,
    title: field.type === 'faces' ? `${field.name}: how often each face came up` : `${field.name}: how often each number came up`,
    subtitle: 'Number of datapoints',
    body: now.length
      ? columnChart({
          bars: counts.map((c) => ({ label: field.type === 'faces' ? FACES[c.value - 1].emoji : String(c.value), value: c.count, tip: name(c.value) })),
          scale: { integers: true },
          formatY: (v) => formatNumber(v, 0),
          formatValue: (v) => `${formatNumber(v, 0)}×`,
          ariaLabel: `How often each value of ${field.name} came up`,
        })
      : nothing(),
    table: now.length ? { head: [field.name, 'Times'], rows: counts.map((c) => [name(c.value), String(c.count)]) } : null,
  };
}

// ---------- choices, yes/no, notes ----------

function countsCard(field, entries, range, now) {
  const inRange = entries.filter((e) => e.at >= range.start && e.at < range.end);
  const { answered, rows } = optionCounts(inRange, field);
  const body = [];
  if (!answered) {
    body.push(nothing());
  } else {
    if (field.type === 'yesno') {
      const yesDays = entries.filter((e) => e.values[field.id] === true).map((e) => dayKey(e.at));
      const streaks = dayStreaks(yesDays, now);
      body.push(
        h(
          'div.tiles',
          tile('Yes', `${formatNumber(rows[0].share * 100, 0)}%`, `${rows[0].count} of ${answered}`),
          tile('Days in a row now', String(streaks.current), 'with a yes'),
          tile('Longest run', plural(streaks.longest, 'day'), 'all time'),
        ),
      );
    }
    body.push(rankedBars({ rows, formatCount: (r) => `${r.count} · ${formatNumber(r.share * 100, 0)}%` }));
    if (field.type === 'multi') body.push(h('p.muted.small', 'Several can be ticked at once, so the percentages can add up to more than 100.'));
  }
  return {
    key: `${field.id}:counts`,
    title: field.type === 'yesno' ? `${field.name}: yes and no` : `${field.name}: how often each was picked`,
    subtitle: answered ? `Out of ${plural(answered, 'datapoint')}` : null,
    body,
    table: answered ? { head: [field.name, 'Times', 'Share'], rows: rows.map((r) => [r.label, String(r.count), `${formatNumber(r.share * 100, 0)}%`]) } : null,
  };
}

function notesCard(thing, field, entries, range) {
  const notes = entries.filter((e) => e.at >= range.start && e.at < range.end && e.values[field.id] !== undefined);
  return {
    key: `${field.id}:notes`,
    title: `${field.name}: latest`,
    subtitle: notes.length ? `${plural(notes.length, 'note')} in this period` : null,
    body: notes.length
      ? [
          h('ul.notes', notes.slice(0, 5).map((e) => h('li', h('span.muted.small', formatDayTime(e.at)), h('p', formatValue(field, e.values[field.id]))))),
          notes.length > 5 ? h('a.link-btn', { href: `#/thing/${thing.id}/history` }, 'See all in History') : null,
        ]
      : nothing(),
    table: null,
  };
}

// ---------- the thing as a whole ----------

function activityCard(thing, entries, range, now, firstDay) {
  const unit = range.days <= 31 ? 'day' : range.days <= 366 ? 'week' : 'month';
  const counts = loggingCounts(entries, range, unit, firstDay);
  const streaks = dayStreaks(entries.map((e) => dayKey(e.at)), now);
  const labelOf = (bar) => (unit === 'day' ? (range.days <= 7 ? formatWeekday(bar.t) : formatDate(bar.t)) : unit === 'week' ? formatDate(bar.start) : formatMonthYear(bar.start));
  const tipOf = (bar) => (unit === 'day' ? formatDay(bar.t) : unit === 'week' ? `Week of ${formatDate(bar.start)}` : formatMonthYear(bar.start));
  return {
    key: 'thing:activity',
    title: 'How often you logged',
    subtitle: counts.total ? `Datapoints per ${unit}` : null,
    body: counts.total
      ? [
          h(
            'div.tiles',
            tile('Datapoints', formatNumber(counts.total, 0)),
            tile('Days logged', String(counts.daysLogged), `of ${counts.dayCount}`),
            tile('Days in a row now', String(streaks.current)),
            tile('Longest run', plural(streaks.longest, 'day'), 'all time'),
          ),
          columnChart({
            bars: counts.bars.map((bar) => ({ label: labelOf(bar), value: bar.v, tip: tipOf(bar) })),
            scale: { integers: true },
            showValues: counts.bars.length <= 12,
            formatY: (v) => formatNumber(v, 0),
            formatValue: (v) => plural(v, 'datapoint'),
            ariaLabel: `Datapoints logged per ${unit}`,
          }),
        ]
      : nothing(),
    table: counts.total ? { head: [unit === 'day' ? 'Day' : unit === 'week' ? 'Week of' : 'Month', 'Datapoints'], rows: counts.bars.map((bar) => [tipOf(bar), String(bar.v)]) } : null,
  };
}

/**
 * All cards for a thing, grouped: [{ heading, cards }]. `entries` is every
 * datapoint of the thing (any order); cards cut it down to `range` themselves,
 * because some figures (streaks, the period before) look outside it.
 */
export function buildCards(thing, entries, range, now) {
  const firstDay = firstDayOfWeek();
  const groups = [];
  for (const field of thing.fields.filter((f) => !f.removed)) {
    const cards = [];
    if (isNumeric(field)) {
      const points = fieldPoints(entries, field);
      cards.push(overTimeCard(thing, field, points, range, firstDay));
      if (field.type === 'scale' || field.type === 'faces') cards.push(spreadCard(field, points, range));
      cards.push(weekdayCard(field, points, range, firstDay));
      if (field.type !== 'time') cards.push(daypartCard(field, points, range));
    } else if (field.type === 'yesno') {
      const points = fieldPoints(entries, field);
      cards.push(countsCard(field, entries, range, now));
      cards.push(overTimeCard(thing, field, points, range, firstDay));
      cards.push(weekdayCard(field, points, range, firstDay));
      cards.push(daypartCard(field, points, range));
    } else if (field.type === 'text') {
      cards.push(notesCard(thing, field, entries, range));
    } else {
      cards.push(countsCard(field, entries, range, now));
    }
    groups.push({ heading: field.name, cards });
  }
  groups.push({ heading: 'Logging', cards: [activityCard(thing, entries, range, now, firstDay)] });
  return groups;
}

const tablesOpen = new Set();

/** Draws one card: title, the star, a switch between chart and table, then the content. */
export function renderCard(thing, card, { starred = false, onStar = null } = {}) {
  const tableKey = `${thing.id}/${card.key}`;
  const content = h('div.stat-body');
  const tableButton = card.table
    ? h('button.icon-btn', { type: 'button', 'aria-label': 'Show as a table', 'aria-pressed': String(tablesOpen.has(tableKey)), title: 'Show as a table' }, icon('table-2', 18))
    : null;
  const draw = () => {
    if (card.table && tablesOpen.has(tableKey)) {
      content.replaceChildren(
        h(
          'div.table-wrap',
          h('table.data', h('thead', h('tr', card.table.head.map((c) => h('th', c)))), h('tbody', card.table.rows.map((row) => h('tr', row.map((c) => h('td', c)))))),
        ),
      );
    } else {
      content.replaceChildren(...[].concat(card.body).filter(Boolean));
    }
  };
  tableButton?.addEventListener('click', () => {
    if (tablesOpen.has(tableKey)) tablesOpen.delete(tableKey);
    else tablesOpen.add(tableKey);
    tableButton.setAttribute('aria-pressed', String(tablesOpen.has(tableKey)));
    draw();
  });
  draw();
  return h(
    'section.card.stat-card',
    h(
      'div.stat-head',
      h('div', h('h3', card.title), card.subtitle ? h('p.muted.small', card.subtitle) : null),
      h(
        'div.stat-actions',
        tableButton,
        onStar
          ? h(
              'button.icon-btn.star',
              { type: 'button', 'aria-pressed': String(starred), 'aria-label': starred ? 'Remove from favorites' : 'Add to favorites', title: starred ? 'Remove from favorites' : 'Add to favorites', onclick: onStar },
              icon('star', 18),
            )
          : null,
      ),
    ),
    content,
  );
}
