// The arithmetic behind every statistic. Pure functions over plain arrays: no
// storage, no DOM, so they run unchanged in the tests.

import { DAY_MS, addDays, dayKey, dayKeyToNoon, startOfDay } from './dates.js';
import { addsUp, numericValue } from './field-types.js';

export const RANGES = [
  { key: '7d', label: '7 days', days: 7 },
  { key: '30d', label: '30 days', days: 30 },
  { key: '90d', label: '90 days', days: 90 },
  { key: '1y', label: '1 year', days: 365 },
  { key: 'all', label: 'All', days: null },
];

/**
 * The stretch of time a range covers, as [start, end) in whole local days ending
 * with today. `firstTs` is the oldest datapoint and decides where "All time" starts.
 */
export function rangeBounds(key, now, firstTs) {
  const end = addDays(now, 1);
  const range = RANGES.find((r) => r.key === key) ?? RANGES[1];
  if (range.days === null) {
    const start = startOfDay(firstTs ?? now);
    return { key: range.key, start, end, days: Math.max(1, Math.round((end - start) / DAY_MS)) };
  }
  return { key: range.key, start: addDays(now, -(range.days - 1)), end, days: range.days };
}

/** The equally long stretch just before a range, for "compared with the time before". */
export function previousRange(range) {
  return { start: addDays(range.start, -range.days), end: range.start, days: range.days };
}

export const inRange = (items, range, at = (x) => x.at) =>
  items.filter((x) => at(x) >= range.start && at(x) < range.end);

/** Mean of minutes-since-midnight on a circle, so 23:30 and 00:30 average to midnight, not noon. */
export function circularMean(minutes) {
  if (!minutes.length) return null;
  let x = 0;
  let y = 0;
  for (const m of minutes) {
    const angle = (m / 1440) * 2 * Math.PI;
    x += Math.cos(angle);
    y += Math.sin(angle);
  }
  if (Math.hypot(x, y) < 1e-9) return minutes[0];
  const mean = (Math.atan2(y, x) / (2 * Math.PI)) * 1440;
  return (mean + 1440) % 1440;
}

/**
 * A field's values as numbers over time: [{ t, v }], oldest first.
 * Clock times are shifted onto one continuous stretch centred on their typical
 * time (so they may fall below 0 or above 1440); formatClock() wraps them back.
 */
export function fieldPoints(entries, field) {
  const points = [];
  for (const entry of entries) {
    const v = numericValue(field, entry.values?.[field.id]);
    if (v !== null) points.push({ t: entry.at, v });
  }
  points.sort((a, b) => a.t - b.t);
  if (field.type === 'time' && points.length) {
    const centre = circularMean(points.map((p) => p.v));
    for (const p of points) p.v = centre + ((((p.v - centre + 720) % 1440) + 1440) % 1440) - 720;
  }
  return points;
}

/** One value per calendar day: the day's total or the day's average. */
export function dailyValues(points, mode = 'mean') {
  const days = new Map();
  for (const p of points) {
    const key = dayKey(p.t);
    const day = days.get(key) ?? { day: key, t: dayKeyToNoon(key), sum: 0, n: 0 };
    day.sum += p.v;
    day.n += 1;
    days.set(key, day);
  }
  return [...days.values()]
    .sort((a, b) => a.t - b.t)
    .map((d) => ({ day: d.day, t: d.t, v: mode === 'sum' ? d.sum : d.sum / d.n, n: d.n }));
}

export const dailyFor = (entries, field) => dailyValues(fieldPoints(entries, field), addsUp(field) ? 'sum' : 'mean');

/** Groups daily values into weeks or months; each group is the average of its days. */
export function bucketValues(daily, unit, firstDay = 1) {
  const buckets = new Map();
  for (const d of daily) {
    const date = new Date(d.t);
    let start;
    let mid;
    if (unit === 'month') {
      start = new Date(date.getFullYear(), date.getMonth(), 1).getTime();
      mid = new Date(date.getFullYear(), date.getMonth(), 15, 12).getTime();
    } else {
      const back = (date.getDay() - firstDay + 7) % 7;
      start = addDays(d.t, -back);
      mid = addDays(start, 3) + DAY_MS / 2;
    }
    const b = buckets.get(start) ?? { start, t: mid, sum: 0, n: 0 };
    b.sum += d.v;
    b.n += 1;
    buckets.set(start, b);
  }
  return [...buckets.values()].sort((a, b) => a.start - b.start).map((b) => ({ start: b.start, t: b.t, v: b.sum / b.n, n: b.n }));
}

/** How fine a chart over this many days should be: readable without being a hairball. */
export function bucketFor(days) {
  if (days <= 92) return 'day';
  if (days <= 731) return 'week';
  return 'month';
}

export function summarize(numbers) {
  if (!numbers.length) return { count: 0, mean: null, min: null, max: null, median: null, total: 0 };
  const sorted = [...numbers].sort((a, b) => a - b);
  const total = sorted.reduce((a, b) => a + b, 0);
  const mid = Math.floor(sorted.length / 2);
  return {
    count: sorted.length,
    mean: total / sorted.length,
    min: sorted[0],
    max: sorted[sorted.length - 1],
    median: sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2,
    total,
  };
}

/** Average per day of the week, in the order the week runs locally. */
export function weekdayStats(daily, firstDay = 1) {
  const slots = Array.from({ length: 7 }, (_, i) => ({ dow: (firstDay + i) % 7, sum: 0, n: 0 }));
  for (const d of daily) {
    const slot = slots[(new Date(d.t).getDay() - firstDay + 7) % 7];
    slot.sum += d.v;
    slot.n += 1;
  }
  return slots.map((s) => ({ dow: s.dow, n: s.n, mean: s.n ? s.sum / s.n : null }));
}

export const DAYPARTS = [
  { key: 'morning', label: 'Morning', hint: '5:00 to 12:00', from: 5, to: 12 },
  { key: 'afternoon', label: 'Afternoon', hint: '12:00 to 17:00', from: 12, to: 17 },
  { key: 'evening', label: 'Evening', hint: '17:00 to 22:00', from: 17, to: 22 },
  { key: 'night', label: 'Night', hint: '22:00 to 5:00', from: 22, to: 5 },
];

function daypartIndex(ts) {
  const hour = new Date(ts).getHours();
  if (hour >= 5 && hour < 12) return 0;
  if (hour >= 12 && hour < 17) return 1;
  if (hour >= 17 && hour < 22) return 2;
  return 3;
}

/** Average (or total, for fields that add up) by the part of the day the datapoint was logged for. */
export function daypartStats(points, mode = 'mean') {
  const slots = DAYPARTS.map((p) => ({ ...p, sum: 0, n: 0 }));
  for (const p of points) {
    const slot = slots[daypartIndex(p.t)];
    slot.sum += p.v;
    slot.n += 1;
  }
  return slots.map((s) => ({ key: s.key, label: s.label, hint: s.hint, n: s.n, value: s.n ? (mode === 'sum' ? s.sum : s.sum / s.n) : null }));
}

/** How many times each whole value from lo to hi came up. */
export function valueCounts(points, lo, hi) {
  const counts = new Map();
  for (let v = lo; v <= hi; v++) counts.set(v, 0);
  for (const p of points) if (counts.has(p.v)) counts.set(p.v, counts.get(p.v) + 1);
  return [...counts].map(([value, count]) => ({ value, count }));
}

/**
 * How often each choice was picked, most picked first. `share` is out of the
 * datapoints that answered the field at all, so a checklist's shares can add up to more than 1.
 */
export function optionCounts(entries, field) {
  let answered = 0;
  const counts = new Map();
  for (const entry of entries) {
    const value = entry.values?.[field.id];
    if (value === undefined || value === null) continue;
    answered += 1;
    const picked = field.type === 'yesno' ? [value ? 'yes' : 'no'] : Array.isArray(value) ? value : [value];
    for (const id of picked) counts.set(id, (counts.get(id) ?? 0) + 1);
  }
  const options =
    field.type === 'yesno'
      ? [{ id: 'yes', label: 'Yes' }, { id: 'no', label: 'No' }]
      : (field.options || []).filter((o) => !o.removed || counts.has(o.id));
  const rows = options.map((o) => {
    const count = counts.get(o.id) ?? 0;
    return { id: o.id, label: o.label, count, share: answered ? count / answered : 0 };
  });
  if (field.type !== 'yesno') rows.sort((a, b) => b.count - a.count);
  return { answered, rows };
}

/** Longest run of days in a row, and the run still going (it may end today or yesterday). */
export function dayStreaks(dayKeys, now) {
  const days = [...new Set(dayKeys)].map(dayKeyToNoon).sort((a, b) => a - b);
  if (!days.length) return { current: 0, longest: 0 };
  let longest = 1;
  let run = 1;
  for (let i = 1; i < days.length; i++) {
    run = Math.round((days[i] - days[i - 1]) / DAY_MS) === 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
  }
  const gap = Math.round((dayKeyToNoon(dayKey(now)) - days[days.length - 1]) / DAY_MS);
  return { current: gap <= 1 ? run : 0, longest };
}

/** Datapoints per day (or week) across a range, for the "how often you logged" chart. */
export function loggingCounts(entries, range, unit, firstDay = 1) {
  const perDay = new Map();
  for (const entry of entries) {
    if (entry.at < range.start || entry.at >= range.end) continue;
    const key = dayKey(entry.at);
    perDay.set(key, (perDay.get(key) ?? 0) + 1);
  }
  const days = [];
  for (let t = range.start; t < range.end; t = addDays(t, 1)) {
    const key = dayKey(t);
    days.push({ day: key, t: dayKeyToNoon(key), v: perDay.get(key) ?? 0 });
  }
  const total = days.reduce((a, d) => a + d.v, 0);
  const daysLogged = days.filter((d) => d.v > 0).length;
  if (unit === 'day') return { bars: days.map((d) => ({ start: startOfDay(d.t), t: d.t, v: d.v })), total, daysLogged, dayCount: days.length };
  const buckets = new Map();
  for (const d of days) {
    const date = new Date(d.t);
    const start = unit === 'month' ? new Date(date.getFullYear(), date.getMonth(), 1).getTime() : addDays(d.t, -((date.getDay() - firstDay + 7) % 7));
    const b = buckets.get(start) ?? { start, t: start, v: 0 };
    b.v += d.v;
    buckets.set(start, b);
  }
  return { bars: [...buckets.values()].sort((a, b) => a.start - b.start), total, daysLogged, dayCount: days.length };
}

/** Pearson correlation, or null when there is too little to say (under 3 pairs, or one side never changes). */
export function pearson(xs, ys) {
  const n = Math.min(xs.length, ys.length);
  if (n < 3) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / n;
  const my = ys.reduce((a, b) => a + b, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  for (let i = 0; i < n; i++) {
    const dx = xs[i] - mx;
    const dy = ys[i] - my;
    sxy += dx * dy;
    sxx += dx * dx;
    syy += dy * dy;
  }
  if (sxx < 1e-12 || syy < 1e-12) return null;
  return sxy / Math.sqrt(sxx * syy);
}

/** Pairs A on a day with B on the day `lagDays` later (0 = the same day). */
export function pairByDay(dailyA, dailyB, lagDays = 0) {
  const byDay = new Map(dailyB.map((d) => [d.day, d.v]));
  const pairs = [];
  for (const a of dailyA) {
    const otherDay = lagDays ? dayKey(addDays(a.t, lagDays)) : a.day;
    if (byDay.has(otherDay)) pairs.push({ day: a.day, t: a.t, a: a.v, b: byDay.get(otherDay) });
  }
  return pairs;
}

export const MIN_PAIRS = 7;

/**
 * Turns a correlation into the words the compare page uses.
 * strength: 'too-few' | 'flat' | 'none' | 'slight' | 'moderate' | 'strong'; direction: 1 together, -1 opposite.
 */
export function describeLink(pairs) {
  if (pairs.length < MIN_PAIRS) return { strength: 'too-few', direction: 0, r: null, n: pairs.length };
  const r = pearson(pairs.map((p) => p.a), pairs.map((p) => p.b));
  if (r === null) return { strength: 'flat', direction: 0, r: null, n: pairs.length };
  const size = Math.abs(r);
  const strength = size < 0.2 ? 'none' : size < 0.4 ? 'slight' : size < 0.7 ? 'moderate' : 'strong';
  return { strength, direction: strength === 'none' ? 0 : Math.sign(r), r, n: pairs.length };
}
