import assert from 'node:assert/strict';
import { test } from 'node:test';

import { dayKey } from '../js/dates.js';
import {
  bucketValues,
  circularMean,
  dailyValues,
  dayStreaks,
  daypartStats,
  describeLink,
  fieldPoints,
  loggingCounts,
  optionCounts,
  pairByDay,
  pearson,
  previousRange,
  rangeBounds,
  summarize,
  valueCounts,
  weekdayStats,
} from '../js/stats.js';

const at = (y, m, d, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const close = (a, b, eps = 1e-9) => assert.ok(Math.abs(a - b) < eps, `${a} is not close to ${b}`);

test('daily values average or add up, one per calendar day', () => {
  const points = [
    { t: at(2026, 3, 1, 9), v: 2 },
    { t: at(2026, 3, 1, 21), v: 4 },
    { t: at(2026, 3, 2, 9), v: 5 },
  ];
  assert.deepEqual(dailyValues(points, 'mean').map((d) => [d.day, d.v, d.n]), [['2026-03-01', 3, 2], ['2026-03-02', 5, 1]]);
  assert.deepEqual(dailyValues(points, 'sum').map((d) => d.v), [6, 5]);
});

test('a datapoint just before midnight belongs to that evening', () => {
  assert.equal(dayKey(at(2026, 3, 1, 23, 59)), '2026-03-01');
  assert.equal(dayKey(at(2026, 3, 2, 0, 1)), '2026-03-02');
});

test('clock times average around midnight, not through noon', () => {
  close(circularMean([23 * 60 + 30, 30]), 0, 1e-6);
  close(circularMean([22 * 60, 23 * 60]), 22.5 * 60, 1e-6);
  assert.equal(circularMean([]), null);
});

test('time-of-day fields are laid on one continuous stretch across midnight', () => {
  const field = { id: 'bed', type: 'time' };
  const entries = [
    { at: at(2026, 3, 1), values: { bed: 23 * 60 + 30 } },
    { at: at(2026, 3, 2), values: { bed: 30 } },
    { at: at(2026, 3, 3), values: { bed: 0 } },
  ];
  const values = fieldPoints(entries, field).map((p) => p.v);
  assert.ok(Math.max(...values) - Math.min(...values) <= 61, `spread was ${Math.max(...values) - Math.min(...values)}`);
});

test('yes/no counts as 1 and 0; empty answers are skipped', () => {
  const field = { id: 'f', type: 'yesno' };
  const entries = [{ at: 3, values: { f: true } }, { at: 1, values: { f: false } }, { at: 2, values: {} }];
  assert.deepEqual(fieldPoints(entries, field), [{ t: 1, v: 0 }, { t: 3, v: 1 }]);
});

test('summarize', () => {
  assert.deepEqual(summarize([4, 1, 3, 2]), { count: 4, mean: 2.5, min: 1, max: 4, median: 2.5, total: 10 });
  assert.equal(summarize([]).mean, null);
});

test('weekday averages follow the local start of the week', () => {
  // 2 March 2026 is a Monday.
  const daily = dailyValues([{ t: at(2026, 3, 2), v: 4 }, { t: at(2026, 3, 9), v: 6 }, { t: at(2026, 3, 8), v: 1 }]);
  const mondayFirst = weekdayStats(daily, 1);
  assert.deepEqual(mondayFirst.map((s) => s.dow), [1, 2, 3, 4, 5, 6, 0]);
  assert.equal(mondayFirst[0].mean, 5);
  assert.equal(mondayFirst[6].mean, 1);
  assert.equal(mondayFirst[1].mean, null);
  assert.equal(weekdayStats(daily, 0)[0].dow, 0);
});

test('parts of the day: night wraps past midnight', () => {
  const parts = daypartStats([{ t: at(2026, 3, 1, 23), v: 2 }, { t: at(2026, 3, 2, 3), v: 4 }, { t: at(2026, 3, 2, 8), v: 9 }]);
  assert.deepEqual(parts.map((p) => [p.key, p.value, p.n]), [['morning', 9, 1], ['afternoon', null, 0], ['evening', null, 0], ['night', 3, 2]]);
  assert.equal(daypartStats([{ t: at(2026, 3, 1, 23), v: 2 }, { t: at(2026, 3, 2, 3), v: 4 }], 'sum')[3].value, 6);
});

test('weeks and months are averages of their days', () => {
  const daily = dailyValues([{ t: at(2026, 3, 2), v: 2 }, { t: at(2026, 3, 4), v: 4 }, { t: at(2026, 3, 9), v: 10 }]);
  assert.deepEqual(bucketValues(daily, 'week', 1).map((b) => [dayKey(b.start), b.v, b.n]), [['2026-03-02', 3, 2], ['2026-03-09', 10, 1]]);
  assert.deepEqual(bucketValues(daily, 'month').map((b) => b.v), [16 / 3]);
});

test('value and choice counts', () => {
  assert.deepEqual(valueCounts([{ v: 1 }, { v: 3 }, { v: 3 }], 1, 3), [{ value: 1, count: 1 }, { value: 2, count: 0 }, { value: 3, count: 2 }]);
  const field = { id: 'f', type: 'multi', options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B' }, { id: 'c', label: 'C', removed: true }] };
  const { answered, rows } = optionCounts([{ values: { f: ['a', 'b'] } }, { values: { f: ['b'] } }, { values: {} }], field);
  assert.equal(answered, 2);
  assert.deepEqual(rows.map((r) => [r.label, r.count, r.share]), [['B', 2, 1], ['A', 1, 0.5]]);
});

test('a removed choice still shows when old datapoints used it', () => {
  const field = { id: 'f', type: 'choice', options: [{ id: 'a', label: 'A' }, { id: 'c', label: 'C', removed: true }] };
  assert.deepEqual(optionCounts([{ values: { f: 'c' } }], field).rows.map((r) => r.label), ['C', 'A']);
});

test('streaks: the current run may end today or yesterday', () => {
  const now = at(2026, 3, 10);
  assert.deepEqual(dayStreaks(['2026-03-10', '2026-03-09', '2026-03-08', '2026-03-01'], now), { current: 3, longest: 3 });
  assert.deepEqual(dayStreaks(['2026-03-09', '2026-03-08'], now), { current: 2, longest: 2 });
  assert.deepEqual(dayStreaks(['2026-03-07', '2026-03-06', '2026-03-05'], now), { current: 0, longest: 3 });
  assert.deepEqual(dayStreaks([], now), { current: 0, longest: 0 });
});

test('ranges cover whole days ending today, and the period before is the same length', () => {
  const now = at(2026, 3, 10, 15);
  const week = rangeBounds('7d', now, null);
  assert.equal(dayKey(week.start), '2026-03-04');
  assert.equal(dayKey(week.end), '2026-03-11');
  const before = previousRange(week);
  assert.equal(dayKey(before.start), '2026-02-25');
  assert.equal(before.end, week.start);
  const all = rangeBounds('all', now, at(2026, 3, 1, 8));
  assert.equal(dayKey(all.start), '2026-03-01');
  assert.equal(all.days, 10);
});

test('logging counts include the empty days', () => {
  const range = rangeBounds('7d', at(2026, 3, 10), null);
  const counts = loggingCounts([{ at: at(2026, 3, 10, 9) }, { at: at(2026, 3, 10, 19) }, { at: at(2026, 3, 8) }, { at: at(2026, 1, 1) }], range, 'day');
  assert.equal(counts.bars.length, 7);
  assert.equal(counts.total, 3);
  assert.equal(counts.daysLogged, 2);
  assert.equal(counts.bars[6].v, 2);
});

test('pearson', () => {
  close(pearson([1, 2, 3, 4], [2, 4, 6, 8]), 1);
  close(pearson([1, 2, 3, 4], [8, 6, 4, 2]), -1);
  assert.equal(pearson([1, 2, 3], [5, 5, 5]), null);
  assert.equal(pearson([1, 2], [1, 2]), null);
});

test('pairing by day, same day and the day after', () => {
  const a = dailyValues([{ t: at(2026, 3, 1), v: 1 }, { t: at(2026, 3, 2), v: 2 }]);
  const b = dailyValues([{ t: at(2026, 3, 2), v: 20 }, { t: at(2026, 3, 3), v: 30 }]);
  assert.deepEqual(pairByDay(a, b, 0).map((p) => [p.a, p.b]), [[2, 20]]);
  assert.deepEqual(pairByDay(a, b, 1).map((p) => [p.a, p.b]), [[1, 20], [2, 30]]);
});

test('a link is only described once there are enough days', () => {
  const pairs = (n, f) => Array.from({ length: n }, (_, i) => ({ a: i, b: f(i) }));
  assert.equal(describeLink(pairs(6, (i) => i)).strength, 'too-few');
  assert.deepEqual([describeLink(pairs(10, (i) => i)).strength, describeLink(pairs(10, (i) => i)).direction], ['strong', 1]);
  assert.equal(describeLink(pairs(10, (i) => -i)).direction, -1);
  assert.equal(describeLink(pairs(10, () => 5)).strength, 'flat');
  assert.equal(describeLink(pairs(10, (i) => (i % 2 ? 1 : -1) * (i % 3))).strength, 'none');
});
