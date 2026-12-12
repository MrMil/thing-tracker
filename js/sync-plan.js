// The rules of sync, with no storage and no network in them so they can be tested:
// how a record is written for sending, and what to do with each record that
// arrives from another device. See docs/data/sync.md.

import { sanitizeThing } from './backup-format.js';
import { cleanValue } from './field-types.js';

/** A record bigger than this is not sent; the online store refuses documents of 1 MiB. */
export const MAX_RECORD_BYTES = 900_000;

/** 't:abc' → { kind: 't', id: 'abc' } */
export function parseKey(key) {
  const kind = key.slice(0, 1);
  const id = key.slice(2);
  return (kind === 't' || kind === 'e') && key[1] === ':' && id ? { kind, id } : null;
}

/**
 * What is sent for one queued key. `record` is the thing or datapoint as it stands
 * on this device, or null when it was deleted here; `at` is when it was last
 * changed or deleted. A deletion is sent as a marker, never by removing the online
 * record, because other devices have to be told.
 */
export function outgoing(key, record, at) {
  if (!record) return { key, updatedAt: at, deleted: true, json: null };
  return { key, updatedAt: record.updatedAt || at, deleted: false, json: JSON.stringify(record) };
}

function readThing(doc) {
  try {
    return sanitizeThing(JSON.parse(doc.json));
  } catch {
    return null;
  }
}

// A value for a field this device does not know: kept if it is an ordinary value, never interpreted.
const plainValue = (v) =>
  (typeof v === 'string' && v.length <= 5000) || (typeof v === 'number' && Number.isFinite(v)) || typeof v === 'boolean' || (Array.isArray(v) && v.length <= 200 && v.every((x) => typeof x === 'string'))
    ? v
    : undefined;

function readEntry(doc, thingsById) {
  let raw;
  try {
    raw = JSON.parse(doc.json);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== 'object' || typeof raw.id !== 'string' || typeof raw.thingId !== 'string' || !Number.isFinite(raw.at)) return null;
  if (!raw.values || typeof raw.values !== 'object' || Array.isArray(raw.values)) return null;
  // Unlike a backup file, a datapoint is kept even when its thing, or one of its fields,
  // is not known here: the thing may arrive later or be newer on another device, and
  // this device is never sent the datapoint a second time.
  const fields = new Map((thingsById.get(raw.thingId)?.fields ?? []).map((f) => [f.id, f]));
  const values = {};
  for (const [fieldId, value] of Object.entries(raw.values)) {
    const field = fields.get(fieldId);
    const clean = field ? cleanValue(field, value) : plainValue(value);
    if (clean !== undefined) values[fieldId] = clean;
  }
  if (!Object.keys(values).length) return null;
  const createdAt = Number.isFinite(raw.createdAt) && raw.createdAt > 0 ? raw.createdAt : doc.updatedAt;
  return { id: raw.id, thingId: raw.thingId, at: raw.at, values, createdAt, updatedAt: doc.updatedAt };
}

/**
 * Decides what to do with a batch of records from the online copy.
 *
 * docs:    [{ key, updatedAt, deleted, json }]
 * local:   { things: Map(id → thing), entries: Map(id → datapoint) } as they stand here
 * pending: Map(key → time) of changes made here and not yet sent
 *
 * The rule is "the most recent change wins", per record, and a deletion counts as
 * a change made at the moment of deleting.
 *
 * Returns what store.applyRemote takes: records to put and to drop, `settled` (keys
 * that no longer need sending, because the online copy is as new or newer),
 * `requeue` ([key, time] for records that are newer here and must be sent),
 * and `skipped` (how many could not be read).
 */
export function planRemote(docs, local, pending) {
  const plan = { putThings: [], putEntries: [], dropThings: [], dropEntries: [], settled: [], requeue: [], skipped: 0 };

  // If the same record appears twice in a batch, only its latest state matters.
  const latest = new Map();
  for (const doc of docs) {
    if (!doc || typeof doc.key !== 'string' || !Number.isFinite(doc.updatedAt)) {
      plan.skipped += 1;
      continue;
    }
    const seen = latest.get(doc.key);
    if (!seen || doc.updatedAt >= seen.updatedAt) latest.set(doc.key, doc);
  }

  // Things first: datapoints are checked against the fields of their thing.
  const thingsById = new Map(local.things);
  const ordered = [...latest.values()].sort((a, b) => (a.key[0] === b.key[0] ? 0 : a.key[0] === 't' ? -1 : 1));

  for (const doc of ordered) {
    const parsed = parseKey(doc.key);
    if (!parsed) {
      plan.skipped += 1;
      continue;
    }
    const isThing = parsed.kind === 't';
    const mine = (isThing ? local.things : local.entries).get(parsed.id) ?? null;
    const deletedHereAt = !mine && pending.has(doc.key) ? pending.get(doc.key) : null;
    const keepMine = (at) => {
      if (pending.get(doc.key) !== at) plan.requeue.push([doc.key, at]);
    };

    if (doc.deleted) {
      if (mine && mine.updatedAt > doc.updatedAt) {
        keepMine(mine.updatedAt); // changed here after it was deleted there: it comes back
        continue;
      }
      if (mine) {
        (isThing ? plan.dropThings : plan.dropEntries).push(parsed.id);
        if (isThing) thingsById.delete(parsed.id);
      }
      plan.settled.push(doc.key);
      continue;
    }

    if (mine && mine.updatedAt > doc.updatedAt) {
      keepMine(mine.updatedAt);
      continue;
    }
    if (mine && mine.updatedAt === doc.updatedAt) {
      plan.settled.push(doc.key); // the same change, usually our own coming back
      continue;
    }
    if (deletedHereAt !== null && deletedHereAt >= doc.updatedAt) continue; // deleted here since; our marker is still queued

    const record = isThing ? readThing(doc) : readEntry(doc, thingsById);
    if (!record || record.id !== parsed.id) {
      plan.skipped += 1;
      continue;
    }
    record.updatedAt = doc.updatedAt;
    if (isThing) {
      plan.putThings.push(record);
      thingsById.set(record.id, record);
    } else {
      plan.putEntries.push(record);
    }
    plan.settled.push(doc.key);
  }
  return plan;
}

/** The later of two positions in the online copy. A position is { s: seconds, n: nanoseconds } or null. */
export function laterCursor(a, b) {
  if (!a) return b ?? null;
  if (!b) return a;
  return b.s > a.s || (b.s === a.s && b.n > a.n) ? b : a;
}
