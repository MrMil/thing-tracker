// Everything the app remembers lives here: things, their datapoints ("entries"),
// a few settings, and safety copies. It is kept in the browser's IndexedDB on
// this device and nowhere else. The whole lot is also held in memory so screens
// can read it synchronously; memory is only updated after the disk write succeeded.

import { newId } from './dom.js';

const DB_NAME = 'thing-tracker';
const DB_VERSION = 1;
const STORES = ['things', 'entries', 'meta', 'copies'];
export const MAX_SAFETY_COPIES = 10;

let db = null;
let channel = null;
let entryIndex = null;
const state = { things: [], entries: [], meta: {}, copyIds: [] };
const listeners = new Set();

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains('things')) database.createObjectStore('things', { keyPath: 'id' });
      if (!database.objectStoreNames.contains('entries')) database.createObjectStore('entries', { keyPath: 'id' });
      if (!database.objectStoreNames.contains('meta')) database.createObjectStore('meta', { keyPath: 'key' });
      if (!database.objectStoreNames.contains('copies')) database.createObjectStore('copies', { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Could not open storage'));
    request.onblocked = () => reject(new Error('Storage is busy in another tab. Close other Thing Tracker tabs and reload.'));
  });
}

const asPromise = (request) =>
  new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

async function loadAll() {
  const tx = db.transaction(STORES, 'readonly');
  const [things, entries, meta, copyIds] = await Promise.all([
    asPromise(tx.objectStore('things').getAll()),
    asPromise(tx.objectStore('entries').getAll()),
    asPromise(tx.objectStore('meta').getAll()),
    asPromise(tx.objectStore('copies').getAllKeys()),
  ]);
  state.things = things.sort((a, b) => a.createdAt - b.createdAt);
  state.entries = entries;
  state.meta = Object.fromEntries(meta.map((m) => [m.key, m.value]));
  state.copyIds = copyIds.sort();
  entryIndex = null;
}

function emit() {
  for (const listener of [...listeners]) listener();
}

/**
 * Runs one all-or-nothing write. `work` gets the object stores; the promise
 * resolves only once the browser reports the data is on disk ('strict').
 */
function commit(work, { dataChanged = true } = {}) {
  const now = Date.now();
  return new Promise((resolve, reject) => {
    let tx;
    try {
      tx = db.transaction(STORES, 'readwrite', { durability: 'strict' });
    } catch (error) {
      reject(error);
      return;
    }
    tx.oncomplete = () => resolve(now);
    tx.onerror = () => reject(tx.error ?? new Error('Saving failed'));
    tx.onabort = () => reject(tx.error ?? new Error('Saving was interrupted'));
    const stores = Object.fromEntries(STORES.map((name) => [name, tx.objectStore(name)]));
    work(stores, now);
    if (dataChanged) stores.meta.put({ key: 'changedAt', value: now });
  }).then((at) => {
    if (dataChanged) state.meta.changedAt = at;
    return at;
  });
}

function changed() {
  entryIndex = null;
  emit();
  channel?.postMessage('changed');
}

export async function init() {
  if (!('indexedDB' in globalThis)) throw new Error('This browser has no storage available.');
  db = await openDb();
  db.onversionchange = () => db.close();
  await loadAll();
  if ('BroadcastChannel' in globalThis) {
    // Another tab of the app saved something: re-read so this tab never works from stale data.
    channel = new BroadcastChannel(DB_NAME);
    channel.onmessage = async () => {
      await loadAll();
      emit();
    };
  }
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// ---------- reading ----------

export const things = () => state.things;
export const thing = (id) => state.things.find((t) => t.id === id) ?? null;
export const allEntries = () => state.entries;
export const entry = (id) => state.entries.find((e) => e.id === id) ?? null;

/** A thing's datapoints, newest first. */
export function entriesOf(thingId) {
  if (!entryIndex) {
    entryIndex = new Map();
    for (const e of state.entries) {
      if (!entryIndex.has(e.thingId)) entryIndex.set(e.thingId, []);
      entryIndex.get(e.thingId).push(e);
    }
    for (const list of entryIndex.values()) list.sort((a, b) => b.at - a.at);
  }
  return entryIndex.get(thingId) ?? [];
}

export const meta = (key) => state.meta[key];

/** A deep copy of all things and datapoints, for backups and safety copies. */
export function snapshot() {
  return structuredClone({ things: state.things, entries: state.entries });
}

// ---------- writing ----------

export async function setMeta(key, value) {
  await commit((stores) => stores.meta.put({ key, value }), { dataChanged: false });
  state.meta[key] = value;
  emit();
}

export function newThing() {
  return { id: newId(), name: '', emoji: '', color: 1, fields: [], favorites: [], createdAt: 0, updatedAt: 0 };
}

export async function saveThing(draft) {
  let saved;
  await commit((stores, now) => {
    saved = structuredClone({ ...draft, createdAt: draft.createdAt || now, updatedAt: now });
    stores.things.put(saved);
  });
  const i = state.things.findIndex((t) => t.id === saved.id);
  if (i >= 0) state.things[i] = saved;
  else state.things.push(saved);
  changed();
  return saved;
}

export async function saveEntry(draft) {
  let saved;
  await commit((stores, now) => {
    saved = structuredClone({ ...draft, id: draft.id || newId(), createdAt: draft.createdAt || now, updatedAt: now });
    stores.entries.put(saved);
  });
  const i = state.entries.findIndex((e) => e.id === saved.id);
  if (i >= 0) state.entries[i] = saved;
  else state.entries.push(saved);
  changed();
  return saved;
}

/** Deletes one datapoint and hands it back, so the caller can offer Undo (saveEntry puts it back). */
export async function deleteEntry(id) {
  const existing = entry(id);
  if (!existing) return null;
  await commit((stores) => stores.entries.delete(id));
  state.entries = state.entries.filter((e) => e.id !== id);
  changed();
  return existing;
}

function putSafetyCopy(stores, now, reason) {
  const id = `${String(now).padStart(15, '0')}-${newId().slice(0, 8)}`;
  stores.copies.put({ id, at: now, reason, things: structuredClone(state.things), entries: structuredClone(state.entries) });
  const ids = [...state.copyIds, id];
  // Only the oldest copies beyond the cap go; they are duplicates of data, not the data itself.
  const dropped = ids.length > MAX_SAFETY_COPIES ? ids.splice(0, ids.length - MAX_SAFETY_COPIES) : [];
  for (const old of dropped) stores.copies.delete(old);
  return ids;
}

/** Deletes a thing and its datapoints. A safety copy of everything is taken first, in the same write. */
export async function deleteThing(id) {
  const target = thing(id);
  if (!target) return;
  const doomed = state.entries.filter((e) => e.thingId === id);
  let copyIds;
  await commit((stores, now) => {
    copyIds = putSafetyCopy(stores, now, `Before deleting “${target.name}”`);
    stores.things.delete(id);
    for (const e of doomed) stores.entries.delete(e.id);
  });
  state.copyIds = copyIds;
  state.things = state.things.filter((t) => t.id !== id);
  state.entries = state.entries.filter((e) => e.thingId !== id);
  changed();
}

/**
 * Deletes a field and every value recorded for it. Datapoints left with nothing
 * in them go too. A safety copy is taken first, in the same write.
 */
export async function deleteFieldForever(thingId, fieldId) {
  const target = thing(thingId);
  const field = target?.fields.find((f) => f.id === fieldId);
  if (!field) return;
  const nextEntries = [];
  const touched = [];
  const emptied = [];
  for (const e of state.entries) {
    if (e.thingId !== thingId || !(fieldId in e.values)) {
      nextEntries.push(e);
      continue;
    }
    const values = { ...e.values };
    delete values[fieldId];
    if (Object.keys(values).length) {
      const updated = { ...e, values };
      touched.push(updated);
      nextEntries.push(updated);
    } else {
      emptied.push(e);
    }
  }
  let copyIds;
  let nextThing;
  await commit((stores, now) => {
    copyIds = putSafetyCopy(stores, now, `Before deleting the field “${field.name}” from “${target.name}”`);
    nextThing = {
      ...structuredClone(target),
      fields: target.fields.filter((f) => f.id !== fieldId),
      favorites: (target.favorites || []).filter((key) => !key.startsWith(`${fieldId}:`)),
      updatedAt: now,
    };
    stores.things.put(nextThing);
    for (const e of touched) {
      e.updatedAt = now;
      stores.entries.put(e);
    }
    for (const e of emptied) stores.entries.delete(e.id);
  });
  state.copyIds = copyIds;
  state.things = state.things.map((t) => (t.id === thingId ? nextThing : t));
  state.entries = nextEntries;
  changed();
}

/** Swaps all data for `data`. What was there before goes into a safety copy first, in the same write. */
export async function replaceAll(data, reason) {
  let copyIds;
  await commit((stores, now) => {
    copyIds = putSafetyCopy(stores, now, reason);
    stores.things.clear();
    stores.entries.clear();
    for (const t of data.things) stores.things.put(t);
    for (const e of data.entries) stores.entries.put(e);
  });
  state.copyIds = copyIds;
  state.things = structuredClone(data.things).sort((a, b) => a.createdAt - b.createdAt);
  state.entries = structuredClone(data.entries);
  changed();
}

// ---------- safety copies ----------

export async function safetyCopies() {
  const copies = await asPromise(db.transaction('copies', 'readonly').objectStore('copies').getAll());
  return copies
    .sort((a, b) => b.at - a.at)
    .map((c) => ({ id: c.id, at: c.at, reason: c.reason, thingCount: c.things.length, entryCount: c.entries.length }));
}

export async function restoreSafetyCopy(id) {
  const copy = await asPromise(db.transaction('copies', 'readonly').objectStore('copies').get(id));
  if (!copy) throw new Error('That safety copy is no longer there.');
  await replaceAll({ things: copy.things, entries: copy.entries }, 'Before bringing back a safety copy');
}

/** Wipes things, datapoints, settings and safety copies. Only ever called from the "erase everything" screen. */
export async function eraseEverything() {
  await commit(
    (stores) => {
      for (const name of STORES) stores[name].clear();
    },
    { dataChanged: false },
  );
  state.things = [];
  state.entries = [];
  state.meta = {};
  state.copyIds = [];
  changed();
}

// ---------- protection from the browser clearing storage ----------

/** true: the browser has promised not to clear this data on its own. false: not promised. null: cannot tell. */
export async function isProtected() {
  try {
    return (await navigator.storage?.persisted?.()) ?? null;
  } catch {
    return null;
  }
}

export async function askForProtection() {
  try {
    return (await navigator.storage?.persist?.()) ?? null;
  } catch {
    return null;
  }
}

/**
 * Firefox answers a request for protection by showing the person a permission
 * prompt. The other browsers decide silently, from how much the site is used and
 * whether it is installed, so they can be asked at any time without bothering anyone.
 */
export const protectionNeedsAnAnswer = () => /Firefox\//.test(navigator.userAgent);

/** Asks for protection when that can be done without interrupting. Resolves like isProtected(). */
export async function protectQuietly() {
  const state = await isProtected();
  if (state !== false || protectionNeedsAnAnswer()) return state;
  return askForProtection();
}
