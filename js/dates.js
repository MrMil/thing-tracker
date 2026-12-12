// Date helpers. Everything is in the device's own time zone: a datapoint logged at
// 23:50 belongs to that evening for the person who logged it.

export const DAY_MS = 24 * 60 * 60 * 1000;

const pad = (n) => String(n).padStart(2, '0');

/** Local calendar day of a timestamp, as 'YYYY-MM-DD'. */
export function dayKey(ts) {
  const d = new Date(ts);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Local midnight at the start of the timestamp's day. */
export function startOfDay(ts) {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Midnight of a day `n` calendar days away. Goes through the calendar so clock changes do not drift it. */
export function addDays(ts, n) {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime();
}

/** Local noon of a 'YYYY-MM-DD' key: a safe x position for "this whole day". */
export function dayKeyToNoon(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d, 12).getTime();
}

/** Whole calendar days from a to b (b later gives a positive number). */
export function daysBetween(a, b) {
  return Math.round((startOfDay(b) - startOfDay(a)) / DAY_MS);
}

const fmt = (options) => new Intl.DateTimeFormat(undefined, options);
const F = {
  time: fmt({ hour: 'numeric', minute: '2-digit' }),
  dayMonth: fmt({ day: 'numeric', month: 'short' }),
  weekdayDayMonth: fmt({ weekday: 'short', day: 'numeric', month: 'short' }),
  full: fmt({ weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }),
  dayMonthYear: fmt({ day: 'numeric', month: 'short', year: 'numeric' }),
  month: fmt({ month: 'short' }),
  monthYear: fmt({ month: 'short', year: 'numeric' }),
  year: fmt({ year: 'numeric' }),
  weekday: fmt({ weekday: 'short' }),
  weekdayLong: fmt({ weekday: 'long' }),
};

export const formatTime = (ts) => F.time.format(ts);
export const formatDayMonth = (ts) => F.dayMonth.format(ts);
export const formatMonth = (ts) => F.month.format(ts);
export const formatMonthYear = (ts) => F.monthYear.format(ts);
export const formatYear = (ts) => F.year.format(ts);
export const formatWeekday = (ts) => F.weekday.format(ts);

/** 'Today', 'Yesterday', or a date; the year only appears when it is not this year. */
export function formatDay(ts, now = Date.now()) {
  const diff = daysBetween(ts, now);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Yesterday';
  if (new Date(ts).getFullYear() === new Date(now).getFullYear()) return F.weekdayDayMonth.format(ts);
  return F.full.format(ts);
}

export function formatDate(ts, now = Date.now()) {
  if (new Date(ts).getFullYear() === new Date(now).getFullYear()) return F.dayMonth.format(ts);
  return F.dayMonthYear.format(ts);
}

export function formatDayTime(ts, now = Date.now()) {
  return `${formatDay(ts, now)}, ${formatTime(ts)}`;
}

/** 'just now', '5 minutes ago', '3 days ago' ... for "last backup" style lines. */
export function formatAgo(ts, now = Date.now()) {
  const mins = Math.round((now - ts) / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} minute${mins === 1 ? '' : 's'} ago`;
  const hours = Math.round(mins / 60);
  if (hours < 24 && daysBetween(ts, now) === 0) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.max(1, daysBetween(ts, now));
  if (days === 1) return 'yesterday';
  if (days < 60) return `${days} days ago`;
  return `on ${formatDate(ts, now)}`;
}

/** Value for <input type="datetime-local">. */
export function toLocalInput(ts) {
  const d = new Date(ts);
  return `${dayKey(ts)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function fromLocalInput(value) {
  const ts = new Date(value).getTime();
  return Number.isFinite(ts) ? ts : null;
}

/** Minutes since midnight shown as a clock time in the device's own 12/24-hour style. */
export function formatClock(minutes) {
  const m = ((Math.round(minutes) % 1440) + 1440) % 1440;
  return F.time.format(new Date(2024, 0, 1, Math.floor(m / 60), m % 60));
}

export function minutesToInput(minutes) {
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}

/** Day the week starts on for this device's region: 0 = Sunday ... 6 = Saturday. */
export function firstDayOfWeek() {
  try {
    const locale = new Intl.Locale(navigator.language);
    const info = typeof locale.getWeekInfo === 'function' ? locale.getWeekInfo() : locale.weekInfo;
    if (info && Number.isInteger(info.firstDay)) return info.firstDay % 7;
  } catch {
    // Older browsers: fall through to Monday.
  }
  return 1;
}

/** Short weekday names indexed by Date#getDay() (0 = Sunday). */
export function weekdayNames(long = false) {
  const names = [];
  for (let i = 0; i < 7; i++) {
    const d = new Date(2024, 0, 7 + i); // 7 Jan 2024 was a Sunday
    names.push((long ? F.weekdayLong : F.weekday).format(d));
  }
  return names;
}
