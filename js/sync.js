// Keeping this device and the person's online copy the same, once they have signed
// in. The device's own storage (store.js) stays the copy the app works from, so
// everything works offline; this file sends what changed here and applies what
// changed elsewhere. The rules for doing that are in sync-plan.js; the connection
// to Firebase is sync-firebase.js. See docs/data/sync.md.

import * as store from './store.js';
import * as firebase from './sync-firebase.js';
import { MAX_RECORD_BYTES, laterCursor, outgoing, parseKey, planRemote } from './sync-plan.js';

/** Whether this copy of the app offers sync at all. */
export const available = firebase.configured;

// Sent in groups of this many: comfortably inside what one write to the server may hold.
const BATCH = 200;
// On starting, a little of what was already read is read again, in case the last
// position was saved a moment before the page closed.
const REWIND_SECONDS = 120;
const FIRST_RETRY_MS = 5000;
const LONGEST_RETRY_MS = 5 * 60 * 1000;

const listeners = new Set();
let link = null; // the connection in use: { listen, send }
let stopListening = null;
let caughtUp = false; // the online copy has been read since starting, so it is safe to send
let sendingOver = null; // the connection a send is in progress on, if any
let work = Promise.resolve(); // incoming batches are applied one at a time
let retryTimer = null;
let retryDelay = FIRST_RETRY_MS;
let pushTimer = null;
const unsendable = new Set(); // keys that cannot be sent as they are, so they are not retried in a loop
const info = { state: 'off', message: '', lastSyncedAt: null };

function setState(state, message = '') {
  info.state = state;
  info.message = message;
  for (const listener of [...listeners]) listener();
}

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * state: 'off' (not signed in) | 'starting' | 'ok' | 'offline' | 'error'
 *        | 'signed-out' (Google no longer has this device signed in) | 'denied' (this account is not allowed)
 */
export function status() {
  const online = globalThis.navigator?.onLine !== false;
  const state = (info.state === 'ok' || info.state === 'starting') && !online ? 'offline' : info.state;
  return { state, message: info.message, lastSyncedAt: info.lastSyncedAt, user: store.syncUser() ?? null, waiting: store.pending().size, stuck: unsendable.size };
}

const readable = (error) => String(error?.message ?? error ?? 'Something went wrong');

function retryLater(action) {
  clearTimeout(retryTimer);
  retryTimer = setTimeout(action, retryDelay);
  retryDelay = Math.min(retryDelay * 2, LONGEST_RETRY_MS);
}

// ---------- receiving ----------

function receive(using, docs, cursor, { live }) {
  work = work
    .then(async () => {
      if (link !== using) return; // from a connection that has since been stopped
      const local = { things: new Map(store.things().map((t) => [t.id, t])), entries: new Map(store.allEntries().map((e) => [e.id, e])) };
      const plan = planRemote(docs, local, store.pending());
      await store.applyRemote(plan, laterCursor(store.meta('syncCursor') ?? null, cursor));
      if (!live || link !== using) return;
      caughtUp = true;
      retryDelay = FIRST_RETRY_MS;
      info.lastSyncedAt = Date.now();
      setState('ok');
      send();
    })
    .catch((error) => {
      console.error(error);
      if (link === using) setState('error', readable(error));
    });
}

function listen() {
  stopListening?.();
  const cursor = store.meta('syncCursor') ?? null;
  const from = cursor ? { s: Math.max(0, cursor.s - REWIND_SECONDS), n: 0 } : null;
  const using = link;
  stopListening = link.listen(from, (docs, position, how) => receive(using, docs, position, how), (error) => {
    if (link !== using) return;
    console.error(error);
    if (firebase.isDenied(error)) {
      halt();
      setState('denied');
      return;
    }
    // A listener that failed is finished; start a new one after a pause.
    caughtUp = false;
    setState('error', readable(error));
    retryLater(() => link === using && listen());
  });
}

// ---------- sending ----------

async function send() {
  if (!link || !caughtUp || sendingOver === link) return;
  const using = link;
  sendingOver = using;
  try {
    for (;;) {
      // Things before datapoints, so another device never meets a datapoint before its thing.
      const keys = [...store.pending().keys()].filter((key) => !unsendable.has(key)).sort((a, b) => (a[0] === b[0] ? 0 : a[0] === 't' ? -1 : 1));
      if (!keys.length || link !== using) break;
      const batch = [];
      const docs = [];
      for (const key of keys.slice(0, BATCH)) {
        const at = store.pending().get(key);
        const parsed = parseKey(key);
        const record = parsed ? (parsed.kind === 't' ? store.thing(parsed.id) : store.entry(parsed.id)) : null;
        const doc = parsed ? outgoing(key, record, at) : null;
        if (!doc || key.length > 500 || (doc.json?.length ?? 0) > MAX_RECORD_BYTES) {
          unsendable.add(key);
          continue;
        }
        batch.push([key, at]);
        docs.push(doc);
      }
      if (!docs.length) continue;
      await using.send(docs);
      // A send can wait a long time for a connection. If sync was stopped or restarted
      // meanwhile, what was sent says nothing about what the current connection has.
      if (link !== using) return;
      await store.clearPending(batch);
      info.lastSyncedAt = Date.now();
      retryDelay = FIRST_RETRY_MS;
    }
    if (link === using && info.state !== 'denied') setState('ok');
  } catch (error) {
    if (link !== using) return;
    console.error(error);
    if (firebase.isDenied(error)) {
      halt();
      setState('denied');
    } else {
      setState('error', readable(error));
      retryLater(send);
    }
  } finally {
    if (sendingOver === using) sendingOver = null;
  }
}

function sendSoon() {
  clearTimeout(pushTimer);
  pushTimer = setTimeout(send, 400);
}

// ---------- starting and stopping ----------

function halt() {
  stopListening?.();
  stopListening = null;
  link = null;
  caughtUp = false;
  clearTimeout(retryTimer);
  clearTimeout(pushTimer);
}

/** Starts syncing over `connection`. Exported so the engine can be exercised without Firebase. */
export function start(connection) {
  wire();
  halt();
  link = connection;
  unsendable.clear();
  retryDelay = FIRST_RETRY_MS;
  setState('starting');
  listen();
}

export function stop() {
  halt();
  resting = false;
  setState('off');
}

let wired = false;
let resting = false; // stopped only because the window went into the background
function wire() {
  if (wired) return;
  wired = true;
  // Anything saved on this device is sent shortly after.
  store.subscribe(() => {
    if (link && store.pending().size) sendSoon();
  });
  globalThis.addEventListener?.('online', () => {
    for (const listener of [...listeners]) listener();
    if (link) send();
    else if (store.syncUser() && info.state === 'error') resume();
  });
  globalThis.addEventListener?.('offline', () => {
    for (const listener of [...listeners]) listener();
  });
  // Sync rests while the window is in the background, for the reason given in js/store.js: a
  // background page that a phone pauses halfway through using storage blocks every other window.
  // Nothing is lost by resting: changes made elsewhere are read when the window is looked at again.
  globalThis.document?.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      if (!link) return;
      halt();
      resting = true;
    } else if (resting) {
      resting = false;
      if (store.syncUser()) resume();
    }
  });
}

/** Picks sync back up for whoever signed in on an earlier visit. */
async function resume() {
  setState('starting');
  try {
    const user = await firebase.currentUser();
    if (!store.syncUser()) return; // signed out while loading
    if (!user) {
      setState('signed-out');
      return;
    }
    if (user.uid !== store.syncUser().uid) await store.beginSync(user);
    start(firebase.connection(user.uid));
  } catch (error) {
    console.error(error);
    setState('error', readable(error));
    retryLater(() => store.syncUser() && !link && resume());
  }
}

/** Called once at start-up. Does nothing, and loads nothing, unless this device is signed in to sync. */
export function boot() {
  if (!available) return;
  wire();
  if (store.syncUser()) resume();
}

/** Gets the sign-in button ready: the Google window can only open if the library is already loaded. */
export function prepare() {
  return firebase.load();
}

export const prepared = () => firebase.loaded();

/** Signs in with Google and starts syncing. Resolves false if the person closed the window. */
export async function signIn() {
  const user = await firebase.signInWithGoogle();
  if (!user) return false;
  await store.beginSync(user);
  start(firebase.connection(user.uid));
  return true;
}

/** Stops syncing on this device. Nothing is deleted, here or online. */
export async function signOut() {
  stop();
  await store.endSync();
  try {
    await firebase.signOut();
  } catch (error) {
    console.warn('Could not tell Google about signing out:', error);
  }
}

/**
 * Resolves true once everything changed here has been sent, false if that did not
 * happen within `timeoutMs`. Used before erasing, so deletions reach other devices.
 */
export function flush(timeoutMs = 30000) {
  return new Promise((resolve) => {
    const done = (value) => {
      clearTimeout(timer);
      unsubscribe();
      unsubscribeStore();
      resolve(value);
    };
    const check = () => {
      if (!store.pending().size) done(true);
    };
    const timer = setTimeout(() => done(false), timeoutMs);
    const unsubscribe = subscribe(check);
    const unsubscribeStore = store.subscribe(check);
    send();
    check();
  });
}
