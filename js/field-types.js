// The kinds of field a thing can have. This file is the single place that knows
// what a type is called, what its values look like and how they are shown.
// The `label` and `example` strings are what people see: plain words only
// ("Whole number", never "integer").

import { formatClock } from './dates.js';
import { newId } from './dom.js';

export const FACES = [
  { value: 1, emoji: '😞', label: 'Awful' },
  { value: 2, emoji: '🙁', label: 'Bad' },
  { value: 3, emoji: '😐', label: 'Okay' },
  { value: 4, emoji: '🙂', label: 'Good' },
  { value: 5, emoji: '😄', label: 'Great' },
];

export function formatNumber(n, maxDecimals = 2) {
  if (!Number.isFinite(n)) return '–';
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: maxDecimals }).format(n);
}

export function formatDuration(minutes) {
  if (!Number.isFinite(minutes)) return '–';
  const total = Math.round(minutes);
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (hours && rest) return `${hours}h ${rest}m`;
  if (hours) return `${hours}h`;
  return `${rest}m`;
}

const withUnit = (text, field) => (field.unit ? `${text} ${field.unit}` : text);
const toInt = (raw) => (typeof raw === 'number' ? raw : Number(String(raw).trim()));
const faceFor = (n) => FACES[Math.min(5, Math.max(1, Math.round(n))) - 1];

function liveOptions(field) {
  return (field.options || []).filter((o) => !o.removed);
}

function optionLabel(field, id) {
  const option = (field.options || []).find((o) => o.id === id);
  return option ? option.label : '(deleted choice)';
}

// kind: 'number' values can be averaged and charted over time,
//       'category' values are counted, 'text' values are listed.
const TYPES = {
  scale: {
    label: '1–10 scale',
    example: 'Tap a number, like 7 out of 10',
    kind: 'number',
    defaults: () => ({ min: 1, max: 10, lowLabel: '', highLabel: '' }),
    clean(raw, field) {
      const n = toInt(raw);
      return Number.isInteger(n) && n >= field.min && n <= field.max ? n : undefined;
    },
    format: (v) => String(v),
    formatStat: (n) => formatNumber(n, 1),
  },
  faces: {
    label: 'Faces',
    example: 'Five faces from awful to great',
    kind: 'number',
    defaults: () => ({}),
    clean(raw) {
      const n = toInt(raw);
      return Number.isInteger(n) && n >= 1 && n <= 5 ? n : undefined;
    },
    format: (v) => `${faceFor(v).emoji} ${faceFor(v).label}`,
    formatStat: (n) => `${formatNumber(n, 1)} ${faceFor(n).emoji}`,
  },
  yesno: {
    label: 'Yes or no',
    example: 'One tap: did it happen or not',
    kind: 'category',
    defaults: () => ({}),
    clean: (raw) => (raw === true || raw === false ? raw : undefined),
    format: (v) => (v ? 'Yes' : 'No'),
  },
  choice: {
    label: 'Multiple choice',
    example: 'Pick one from your own list',
    kind: 'category',
    defaults: () => ({ options: [] }),
    clean: (raw, field) => ((field.options || []).some((o) => o.id === raw) ? raw : undefined),
    format: (v, field) => optionLabel(field, v),
  },
  multi: {
    label: 'Checklist',
    example: 'Tick everything that applies',
    kind: 'category',
    defaults: () => ({ options: [] }),
    clean(raw, field) {
      if (!Array.isArray(raw)) return undefined;
      const known = new Set((field.options || []).map((o) => o.id));
      const picked = [...new Set(raw)].filter((id) => known.has(id));
      return picked.length ? picked : undefined;
    },
    format: (v, field) => v.map((id) => optionLabel(field, id)).join(', '),
  },
  whole: {
    label: 'Whole number',
    example: 'A count, like 3 cups or 12 pages',
    kind: 'number',
    defaults: () => ({ unit: '', daily: 'sum' }),
    clean(raw) {
      if (raw === '' || raw === null || raw === undefined) return undefined;
      const n = toInt(raw);
      return Number.isInteger(n) && Math.abs(n) <= 1e9 ? n : undefined;
    },
    format: (v, field) => withUnit(formatNumber(v, 0), field),
    formatStat: (n, field) => withUnit(formatNumber(n, 1), field),
  },
  decimal: {
    label: 'Number with a fraction',
    example: 'Like 62.5 kilos or 7.25 hours',
    kind: 'number',
    defaults: () => ({ unit: '', daily: 'mean' }),
    clean(raw) {
      if (raw === '' || raw === null || raw === undefined) return undefined;
      // People in many countries type a comma for the decimal mark.
      const n = typeof raw === 'number' ? raw : Number(String(raw).trim().replace(',', '.'));
      return Number.isFinite(n) && Math.abs(n) <= 1e9 ? Math.round(n * 1000) / 1000 : undefined;
    },
    format: (v, field) => withUnit(formatNumber(v, 3), field),
    formatStat: (n, field) => withUnit(formatNumber(n, 2), field),
  },
  duration: {
    label: 'Length of time',
    example: 'Hours and minutes, like 7h 30m',
    kind: 'number',
    defaults: () => ({ daily: 'sum' }),
    clean(raw) {
      const n = toInt(raw);
      return Number.isInteger(n) && n >= 0 && n <= 100000 ? n : undefined;
    },
    format: (v) => formatDuration(v),
    formatStat: (n) => formatDuration(n),
  },
  time: {
    label: 'Time of day',
    example: 'A clock time, like 22:30',
    kind: 'number',
    defaults: () => ({}),
    clean(raw) {
      const n = toInt(raw);
      return Number.isInteger(n) && n >= 0 && n < 1440 ? n : undefined;
    },
    format: (v) => formatClock(v),
    formatStat: (n) => formatClock(n),
  },
  text: {
    label: 'Note',
    example: 'A few words in your own writing',
    kind: 'text',
    defaults: () => ({}),
    clean(raw) {
      if (typeof raw !== 'string') return undefined;
      const text = raw.trim().slice(0, 5000);
      return text ? text : undefined;
    },
    format: (v) => v,
  },
};

/** The order types are offered in: the one-tap ones first. */
export const TYPE_ORDER = ['scale', 'faces', 'yesno', 'choice', 'multi', 'whole', 'decimal', 'duration', 'time', 'text'];

export const isKnownType = (type) => Object.hasOwn(TYPES, type);
export const typeLabel = (type) => TYPES[type]?.label ?? 'Unknown';
export const typeExample = (type) => TYPES[type]?.example ?? '';
export const kindOf = (field) => TYPES[field.type]?.kind ?? 'text';
export const isNumeric = (field) => kindOf(field) === 'number';
export const hasOptions = (field) => field.type === 'choice' || field.type === 'multi';
export const activeOptions = liveOptions;

/** Types where several datapoints in one day can sensibly be added together. */
export const canAddUp = (field) => ['whole', 'decimal', 'duration'].includes(field.type);
export const addsUp = (field) => canAddUp(field) && field.daily === 'sum';

/** Fields that can be put on a number line: used by the compare page. Yes/no counts as 1/0. */
export const isComparable = (field) => isNumeric(field) || field.type === 'yesno';

export function newField(type) {
  return { id: newId(), name: '', type, removed: false, ...TYPES[type].defaults() };
}

export function newOption(label) {
  return { id: newId(), label, removed: false };
}

/** A value ready to store, or undefined when the input is empty or not valid for the field. */
export function cleanValue(field, raw) {
  if (raw === undefined || raw === null) return undefined;
  const type = TYPES[field.type];
  return type ? type.clean(raw, field) : undefined;
}

/** A stored value as people read it: "7", "🙂 Good", "3 cups", "7h 30m", "Yes". */
export function formatValue(field, value) {
  if (value === undefined || value === null) return '';
  const type = TYPES[field.type];
  return type ? type.format(value, field) : String(value);
}

/** A computed number (an average, a total) in the field's own terms. */
export function formatStat(field, n) {
  if (!Number.isFinite(n)) return '–';
  if (field.type === 'yesno') return `${formatNumber(n * 100, 0)}%`;
  const type = TYPES[field.type];
  return type?.formatStat ? type.formatStat(n, field) : formatNumber(n, 1);
}

/** Short text for an axis tick. */
export function formatTick(field, n) {
  if (field.type === 'faces') return Number.isInteger(n) && n >= 1 && n <= 5 ? FACES[n - 1].emoji : '';
  if (field.type === 'duration') return formatDuration(n);
  if (field.type === 'time') return formatClock(n);
  if (field.type === 'yesno') return `${formatNumber(n * 100, 0)}%`;
  return formatNumber(n, 2);
}

/** The value range a chart should show, when the type has a natural one. */
export function fixedDomain(field) {
  if (field.type === 'scale') return [field.min, field.max];
  if (field.type === 'faces') return [1, 5];
  if (field.type === 'yesno') return [0, 1];
  return null;
}

/** A stored value as a number for averaging and comparing, or null. */
export function numericValue(field, value) {
  if (value === undefined || value === null) return null;
  if (field.type === 'yesno') return value ? 1 : 0;
  return isNumeric(field) && typeof value === 'number' ? value : null;
}

const cleanString = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/**
 * Rebuilds a field from untrusted input (a backup file), keeping only what this
 * app understands. Returns null when it is not a usable field.
 */
export function sanitizeField(raw) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !isKnownType(raw.type)) return null;
  const field = {
    id: raw.id,
    name: cleanString(raw.name, 80) || 'Untitled',
    type: raw.type,
    removed: raw.removed === true,
    ...TYPES[raw.type].defaults(),
  };
  if (field.type === 'scale') {
    const min = Number(raw.min);
    const max = Number(raw.max);
    if (Number.isInteger(min) && Number.isInteger(max) && max > min && max - min <= 10 && min >= 0 && max <= 100) {
      field.min = min;
      field.max = max;
    }
    field.lowLabel = cleanString(raw.lowLabel, 30);
    field.highLabel = cleanString(raw.highLabel, 30);
  }
  if (field.type === 'whole' || field.type === 'decimal') field.unit = cleanString(raw.unit, 20);
  if (canAddUp(field) && (raw.daily === 'sum' || raw.daily === 'mean')) field.daily = raw.daily;
  if (hasOptions(field)) {
    const seen = new Set();
    field.options = (Array.isArray(raw.options) ? raw.options : [])
      .filter((o) => o && typeof o.id === 'string' && !seen.has(o.id) && seen.add(o.id))
      .map((o) => ({ id: o.id, label: cleanString(o.label, 60) || 'Untitled', removed: o.removed === true }));
  }
  return field;
}
