// What a backup file contains, how one is read back, and how two sets of data
// are combined. Pure functions: a backup file is untrusted input, so everything
// read from one is rebuilt field by field instead of being stored as found.

import { cleanValue, sanitizeField } from './field-types.js';

export const APP_ID = 'thing-tracker';
export const FORMAT_VERSION = 1;
export const COLOR_COUNT = 8;

export class BackupError extends Error {}

export function buildBackup(things, entries, now = Date.now()) {
  return {
    app: APP_ID,
    formatVersion: FORMAT_VERSION,
    exportedAt: new Date(now).toISOString(),
    things,
    entries,
  };
}

/** Every backup file's name starts with this, which is also what the person searches Drive for. */
export const BACKUP_NAME_PREFIX = 'thing-tracker-backup';

export function backupFileName(now = Date.now(), extension = 'json') {
  const d = new Date(now);
  const pad = (n) => String(n).padStart(2, '0');
  return `${BACKUP_NAME_PREFIX}-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.${extension}`;
}

const time = (v, fallback) => (Number.isFinite(v) && v > 0 ? v : fallback);

export function sanitizeThing(raw, now = Date.now()) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.id) return null;
  const seen = new Set();
  const fields = (Array.isArray(raw.fields) ? raw.fields : [])
    .map(sanitizeField)
    .filter((f) => f && !seen.has(f.id) && seen.add(f.id));
  const createdAt = time(raw.createdAt, now);
  return {
    id: raw.id,
    name: (typeof raw.name === 'string' ? raw.name.trim().slice(0, 80) : '') || 'Untitled',
    emoji: typeof raw.emoji === 'string' ? raw.emoji.slice(0, 16) : '',
    color: Number.isInteger(raw.color) && raw.color >= 1 && raw.color <= COLOR_COUNT ? raw.color : 1,
    fields,
    favorites: (Array.isArray(raw.favorites) ? raw.favorites : []).filter((k) => typeof k === 'string').slice(0, 50),
    createdAt,
    updatedAt: time(raw.updatedAt, createdAt),
  };
}

export function sanitizeEntry(raw, thingsById, now = Date.now()) {
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || !raw.id) return null;
  const thing = thingsById.get(raw.thingId);
  if (!thing || !Number.isFinite(raw.at)) return null;
  const values = {};
  if (raw.values && typeof raw.values === 'object') {
    for (const field of thing.fields) {
      const value = cleanValue(field, raw.values[field.id]);
      if (value !== undefined) values[field.id] = value;
    }
  }
  if (!Object.keys(values).length) return null;
  const createdAt = time(raw.createdAt, now);
  return { id: raw.id, thingId: thing.id, at: raw.at, values, createdAt, updatedAt: time(raw.updatedAt, createdAt) };
}

/**
 * Reads the text of a backup file. Throws BackupError with a message fit to
 * show as-is when the file is not one of ours.
 */
export function parseBackup(text, now = Date.now()) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new BackupError('That file is not a Thing Tracker backup (it could not be read).');
  }
  if (!data || typeof data !== 'object' || data.app !== APP_ID || !Array.isArray(data.things) || !Array.isArray(data.entries)) {
    throw new BackupError('That file is not a Thing Tracker backup.');
  }
  if (!Number.isInteger(data.formatVersion) || data.formatVersion > FORMAT_VERSION) {
    throw new BackupError('That backup was made by a newer version of Thing Tracker. Update the app, then try again.');
  }
  const thingIds = new Set();
  const things = data.things.map((t) => sanitizeThing(t, now)).filter((t) => t && !thingIds.has(t.id) && thingIds.add(t.id));
  const thingsById = new Map(things.map((t) => [t.id, t]));
  const entryIds = new Set();
  const entries = data.entries.map((e) => sanitizeEntry(e, thingsById, now)).filter((e) => e && !entryIds.has(e.id) && entryIds.add(e.id));
  const exportedAt = Date.parse(data.exportedAt);
  return {
    things,
    entries,
    exportedAt: Number.isFinite(exportedAt) ? exportedAt : null,
    skipped: data.things.length - things.length + (data.entries.length - entries.length),
  };
}

/**
 * Combines what is on the device with what is in a backup, losing nothing:
 * anything only on one side is kept, and when both sides have the same thing or
 * datapoint the one changed most recently wins. A thing that exists on both
 * sides also keeps fields that only the older copy had, so no recorded value is orphaned.
 */
export function mergeData(current, incoming) {
  const things = new Map(current.things.map((t) => [t.id, t]));
  let addedThings = 0;
  for (const theirs of incoming.things) {
    const mine = things.get(theirs.id);
    if (!mine) {
      things.set(theirs.id, theirs);
      addedThings += 1;
      continue;
    }
    const [newer, older] = theirs.updatedAt > mine.updatedAt ? [theirs, mine] : [mine, theirs];
    const known = new Set(newer.fields.map((f) => f.id));
    const extra = older.fields.filter((f) => !known.has(f.id));
    things.set(theirs.id, extra.length ? { ...newer, fields: [...newer.fields, ...extra] } : newer);
  }
  const entries = new Map(current.entries.map((e) => [e.id, e]));
  let addedEntries = 0;
  let updatedEntries = 0;
  for (const theirs of incoming.entries) {
    const mine = entries.get(theirs.id);
    if (!mine) {
      entries.set(theirs.id, theirs);
      addedEntries += 1;
    } else if (theirs.updatedAt > mine.updatedAt) {
      entries.set(theirs.id, theirs);
      updatedEntries += 1;
    }
  }
  return { things: [...things.values()], entries: [...entries.values()], addedThings, addedEntries, updatedEntries };
}
