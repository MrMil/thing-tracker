// Everything the app remembers lives here: things, their datapoints ("entries"),
// a few settings, and safety copies. It is kept in the browser's IndexedDB on
// this device. The whole lot is also held in memory so screens can read it
// synchronously; memory is only updated after the disk write succeeded.
//
// When the person has signed in to sync, every write also notes which records it
// touched in the "outbox", in the same transaction, so js/sync.js knows what has
// still to be sent. This file never talks to the network itself.

import { newId } from './dom.js';

const DB_NAME = 'thing-tracker';
const DB_VERSION = 2; // 2 added the outbox
const STORES = ['things', 'entries', 'meta', 'copies', 'outbox'];
/** A change arriving from another device that deletes this many datapoints, or any thing, gets a safety copy first. */
const MASS_DELETE = 20;
export const MAX_SAFETY_COPIES = 10;

let db = null; // the open connection to storage, or null while this window has let go of it
let opening = null;
const running = new Set(); // writes that have started and not yet finished
let behind = false; // another window changed something while this one was not looking
let channel = null;
let entryIndex = null;
const state = { things: [], entries: [], meta: {}, copyIds: [], pending: new Map() };
const listeners = new Set();

// Storage normally answers in milliseconds. Some browsers (Safari above all) have at times left a
// request with no answer at all, neither success nor failure, and then a button that saves simply
// appears to do nothing. Past these limits the app gives up and says so.
const OPEN_LIMIT_MS = 10000;
const SAVE_LIMIT_MS = 15000;

/** The promise, or a failure marked `silent` if it has not settled in time. */
function answered(promise, message) {
  return new Promise((resolve, reject) => {
    const giveUp = setTimeout(() => reject(Object.assign(new Error(message), { silent: true })), OPEN_LIMIT_MS);
    promise.then(
      (value) => {
        clearTimeout(giveUp);
        resolve(value);
      },
      (error) => {
        clearTimeout(giveUp);
        reject(error);
      },
    );
  });
}

function openDb() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains('things')) database.createObjectStore('things', { keyPath: 'id' });
      if (!database.objectStoreNames.contains('entries')) database.createObjectStore('entries', { keyPath: 'id' });
      if (!database.objectStoreNames.contains('meta')) database.createObjectStore('meta', { keyPath: 'key' });
      if (!database.objectStoreNames.contains('copies')) database.createObjectStore('copies', { keyPath: 'id' });
      if (!database.objectStoreNames.contains('outbox')) database.createObjectStore('outbox', { keyPath: 'key' });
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

/** The connection to storage, opened first if this window had let go of it. */
function ready() {
  if (db) return Promise.resolve(db);
  opening ??= answered(openDb(), 'Storage did not open.').then(
    (database) => {
      opening = null;
      db = database;
      const forget = () => {
        if (db === database) db = null;
      };
      // Another window needs to upgrade storage, or the browser closed it: step aside, reopen on next use.
      database.onversionchange = () => {
        database.close();
        forget();
      };
      database.onclose = forget;
      return database;
    },
    (error) => {
      opening = null;
      throw error;
    },
  );
  return opening;
}

/** Lets go of storage. By the browser's rules, whatever is in progress finishes first. The next use opens it again. */
function release() {
  const database = db;
  db = null;
  database?.close();
}

async function loadAll() {
  const tx = (await ready()).transaction(STORES, 'readonly');
  const [things, entries, meta, copyIds, outbox] = await Promise.all([
    asPromise(tx.objectStore('things').getAll()),
    asPromise(tx.objectStore('entries').getAll()),
    asPromise(tx.objectStore('meta').getAll()),
    asPromise(tx.objectStore('copies').getAllKeys()),
    asPromise(tx.objectStore('outbox').getAll()),
  ]);
  state.things = things.sort((a, b) => a.createdAt - b.createdAt);
  state.entries = entries;
  state.meta = Object.fromEntries(meta.map((m) => [m.key, m.value]));
  state.copyIds = copyIds.sort();
  state.pending = new Map(outbox.map((o) => [o.key, o.at]));
  entryIndex = null;
}

function emit() {
  for (const listener of [...listeners]) listener();
}

/** The key a record goes by in the outbox and in sync: 't:<id>' for a thing, 'e:<id>' for a datapoint. */
export const syncKey = (kind, id) => `${kind}:${id}`;

/**
 * Runs one all-or-nothing write. `work` gets the object stores, the time, and
 * `touch(kind, id)`, which it calls for every thing ('t') or datapoint ('e') it
 * saves or deletes. The promise resolves only once the browser reports the data
 * is on disk ('strict').
 */
function commit(work, { dataChanged = true } = {}) {
  const now = Date.now();
  const touched = [];
  return ready().then((database) => new Promise((resolve, reject) => {
    const syncing = Boolean(state.meta.syncUser);
    let tx;
    try {
      tx = database.transaction(STORES, 'readwrite', { durability: 'strict' });
    } catch (error) {
      reject(error);
      return;
    }
    running.add(tx);
    const giveUp = setTimeout(() => {
      // Stopping it first means it cannot quietly finish later, after the person was told it failed.
      try {
        tx.abort();
      } catch {
        // already finishing or finished; one of the handlers below has the last word
      }
      reject(new Error('Saving did not finish, so nothing was stored. Close Thing Tracker completely, open it again, and try once more.'));
    }, SAVE_LIMIT_MS);
    const finished = () => {
      clearTimeout(giveUp);
      running.delete(tx);
    };
    tx.oncomplete = () => {
      finished();
      resolve(now);
    };
    tx.onerror = () => {
      finished();
      reject(tx.error ?? new Error('Saving failed'));
    };
    tx.onabort = () => {
      finished();
      reject(tx.error ?? new Error('Saving was interrupted'));
    };
    const stores = Object.fromEntries(STORES.map((name) => [name, tx.objectStore(name)]));
    work(stores, now, (kind, id) => {
      if (!syncing) return;
      const key = syncKey(kind, id);
      touched.push(key);
      stores.outbox.put({ key, at: now });
    });
    if (dataChanged) stores.meta.put({ key: 'changedAt', value: now });
  })).then((at) => {
    if (dataChanged) state.meta.changedAt = at;
    for (const key of touched) state.pending.set(key, at);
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
  await ready();
  await answered(loadAll(), 'Storage opened, but reading from it got no answer.');

  // The app can be open any number of times on one device: browser tabs, plus the installed app.
  // They share one storage, and storage serves one writer at a time. Phones pause background
  // pages without warning, and a page paused while it holds storage keeps holding it: every other
  // window then waits for ever, which looks like buttons that do nothing and, after a reload, a
  // blank screen. So a window that is not being looked at lets go of storage completely, and
  // catches up on what the others did when it is looked at again.
  const page = globalThis.document;
  const catchUp = async () => {
    behind = false;
    try {
      await loadAll();
      emit();
    } catch (error) {
      console.error(error);
    }
  };
  page?.addEventListener('visibilitychange', () => {
    if (page.hidden) release();
    else if (behind) catchUp();
  });
  // Chrome says when it is about to pause a page. Anything still in progress is stopped rather
  // than left half-done and holding storage; whoever started it is told it failed.
  page?.addEventListener('freeze', () => {
    for (const tx of running) {
      try {
        tx.abort();
      } catch {
        // already finished
      }
    }
    release();
  });
  page?.addEventListener('resume', () => {
    behind = true;
    if (!page.hidden) catchUp();
  });
  if ('BroadcastChannel' in globalThis) {
    // Another window of the app saved something: re-read so this one never works from stale data.
    channel = new BroadcastChannel(DB_NAME);
    channel.onmessage = () => {
      if (page?.hidden) behind = true;
      else catchUp();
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
  await commit((stores, now, touch) => {
    saved = structuredClone({ ...draft, createdAt: draft.createdAt || now, updatedAt: now });
    stores.things.put(saved);
    touch('t', saved.id);
  });
  const i = state.things.findIndex((t) => t.id === saved.id);
  if (i >= 0) state.things[i] = saved;
  else state.things.push(saved);
  changed();
  return saved;
}

export async function saveEntry(draft) {
  let saved;
  await commit((stores, now, touch) => {
    saved = structuredClone({ ...draft, id: draft.id || newId(), createdAt: draft.createdAt || now, updatedAt: now });
    stores.entries.put(saved);
    touch('e', saved.id);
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
  await commit((stores, now, touch) => {
    stores.entries.delete(id);
    touch('e', id);
  });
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
  await commit((stores, now, touch) => {
    copyIds = putSafetyCopy(stores, now, `Before deleting “${target.name}”`);
    stores.things.delete(id);
    touch('t', id);
    for (const e of doomed) {
      stores.entries.delete(e.id);
      touch('e', e.id);
    }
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
  await commit((stores, now, touch) => {
    copyIds = putSafetyCopy(stores, now, `Before deleting the field “${field.name}” from “${target.name}”`);
    nextThing = {
      ...structuredClone(target),
      fields: target.fields.filter((f) => f.id !== fieldId),
      favorites: (target.favorites || []).filter((key) => !key.startsWith(`${fieldId}:`)),
      updatedAt: now,
    };
    stores.things.put(nextThing);
    touch('t', thingId);
    for (const e of touched) {
      e.updatedAt = now;
      stores.entries.put(e);
      touch('e', e.id);
    }
    for (const e of emptied) {
      stores.entries.delete(e.id);
      touch('e', e.id);
    }
  });
  state.copyIds = copyIds;
  state.things = state.things.map((t) => (t.id === thingId ? nextThing : t));
  state.entries = nextEntries;
  changed();
}

/** Swaps all data for `data`. What was there before goes into a safety copy first, in the same write. */
export async function replaceAll(data, reason) {
  let copyIds;
  await commit((stores, now, touch) => {
    copyIds = putSafetyCopy(stores, now, reason);
    // What is dropped has to be noted as well as what is put, so other devices drop it too.
    for (const t of state.things) touch('t', t.id);
    for (const e of state.entries) touch('e', e.id);
    stores.things.clear();
    stores.entries.clear();
    for (const t of data.things) {
      stores.things.put(t);
      touch('t', t.id);
    }
    for (const e of data.entries) {
      stores.entries.put(e);
      touch('e', e.id);
    }
  });
  state.copyIds = copyIds;
  state.things = structuredClone(data.things).sort((a, b) => a.createdAt - b.createdAt);
  state.entries = structuredClone(data.entries);
  changed();
}

// ---------- safety copies ----------

export async function safetyCopies() {
  const copies = await asPromise((await ready()).transaction('copies', 'readonly').objectStore('copies').getAll());
  return copies
    .sort((a, b) => b.at - a.at)
    .map((c) => ({ id: c.id, at: c.at, reason: c.reason, thingCount: c.things.length, entryCount: c.entries.length }));
}

export async function restoreSafetyCopy(id) {
  const copy = await asPromise((await ready()).transaction('copies', 'readonly').objectStore('copies').get(id));
  if (!copy) throw new Error('That safety copy is no longer there.');
  await replaceAll({ things: copy.things, entries: copy.entries }, 'Before bringing back a safety copy');
}

/**
 * Wipes things, datapoints, settings and safety copies from this device, and with
 * the settings the sign-in to sync. Nothing is noted for sending: what is stored
 * online is not touched. Only ever called from the "erase everything" screen.
 */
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
  state.pending = new Map();
  changed();
}

// ---------- sync bookkeeping (the network side is js/sync.js) ----------

/** Who is signed in to sync on this device ({ uid, email, name }), or undefined. */
export const syncUser = () => state.meta.syncUser;

/** Records changed here and not yet sent: a Map of sync key to the time of the change. */
export const pending = () => state.pending;

/**
 * Turns sync on for `user`. Everything already on this device is queued for
 * sending and the position in the online copy is forgotten, so the first sync
 * compares the two sides in full. A safety copy is taken first if there is anything to lose.
 */
export async function beginSync(user) {
  let copyIds = state.copyIds;
  const queued = new Map();
  await commit(
    (stores, now) => {
      if (state.things.length || state.entries.length) copyIds = putSafetyCopy(stores, now, 'Before turning on sync');
      stores.outbox.clear();
      for (const t of state.things) queued.set(syncKey('t', t.id), t.updatedAt || now);
      for (const e of state.entries) queued.set(syncKey('e', e.id), e.updatedAt || now);
      for (const [key, at] of queued) stores.outbox.put({ key, at });
      stores.meta.put({ key: 'syncUser', value: user });
      stores.meta.delete('syncCursor');
    },
    { dataChanged: false },
  );
  state.copyIds = copyIds;
  state.pending = queued;
  state.meta.syncUser = user;
  delete state.meta.syncCursor;
  changed();
}

/** Turns sync off on this device. What is recorded here stays; so does what is stored online. */
export async function endSync() {
  await commit(
    (stores) => {
      stores.outbox.clear();
      stores.meta.delete('syncUser');
      stores.meta.delete('syncCursor');
    },
    { dataChanged: false },
  );
  state.pending = new Map();
  delete state.meta.syncUser;
  delete state.meta.syncCursor;
  changed();
}

/**
 * Applies what js/sync-plan.js decided about a batch of changes from other devices,
 * and remembers how far through the online copy this device has read, all in one write.
 * Nothing here is noted for sending: it came from there.
 */
export async function applyRemote({ putThings = [], putEntries = [], dropThings = [], dropEntries = [], settled = [], requeue = [] }, cursor) {
  const dataChanged = putThings.length + putEntries.length + dropThings.length + dropEntries.length > 0;
  if (!dataChanged && !settled.length && !requeue.length && !cursor) return;
  const massDelete = dropThings.length > 0 || dropEntries.length >= MASS_DELETE;
  let copyIds = state.copyIds;
  await commit(
    (stores, now) => {
      if (massDelete) copyIds = putSafetyCopy(stores, now, 'Before applying deletions made on another device');
      for (const t of putThings) stores.things.put(t);
      for (const e of putEntries) stores.entries.put(e);
      for (const id of dropThings) stores.things.delete(id);
      for (const id of dropEntries) stores.entries.delete(id);
      for (const key of settled) stores.outbox.delete(key);
      for (const [key, at] of requeue) stores.outbox.put({ key, at });
      if (cursor) stores.meta.put({ key: 'syncCursor', value: cursor });
    },
    { dataChanged },
  );
  state.copyIds = copyIds;
  if (cursor) state.meta.syncCursor = cursor;
  for (const key of settled) state.pending.delete(key);
  for (const [key, at] of requeue) state.pending.set(key, at);
  if (dataChanged) {
    const things = new Map(state.things.map((t) => [t.id, t]));
    for (const t of putThings) things.set(t.id, t);
    for (const id of dropThings) things.delete(id);
    state.things = [...things.values()].sort((a, b) => a.createdAt - b.createdAt);
    const entries = new Map(state.entries.map((e) => [e.id, e]));
    for (const e of putEntries) entries.set(e.id, e);
    for (const id of dropEntries) entries.delete(id);
    state.entries = [...entries.values()];
  }
  changed();
}

/**
 * Forgets records that were sent. `sent` is a list of [key, at] as they stood when
 * sending began; a record changed again in the meantime has a later time and stays queued.
 */
export async function clearPending(sent) {
  const cleared = [];
  await commit(
    (stores) => {
      for (const [key, at] of sent) {
        const request = stores.outbox.get(key);
        request.onsuccess = () => {
          if (request.result?.at !== at) return;
          stores.outbox.delete(key);
          cleared.push(key);
        };
      }
    },
    { dataChanged: false },
  );
  for (const key of cleared) state.pending.delete(key);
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
