// The only file that talks to Firebase: Google sign-in, and reading and writing the
// signed-in person's records in Cloud Firestore. Everything it knows about what the
// records mean is "a key, a time, a deleted flag and some text"; the rules of sync
// are in sync-plan.js and the engine in sync.js.
//
// The Firebase library is a pinned copy inside this site (vendor/firebase) and is
// loaded only when sync is used. See docs/data/sync.md.

import { FIREBASE_CONFIG } from './sync-config.js';
import { laterCursor } from './sync-plan.js';

/** Whether this copy of the app has been given a Firebase project at all. */
export const configured = Boolean(FIREBASE_CONFIG);

let loading = null;
let sdk = null;

/** Loads the library and connects it to the project. Safe to call repeatedly. */
export function load() {
  if (!configured) return Promise.reject(new Error('Sync has not been set up for this copy of the app.'));
  loading ??= Promise.all([import('../vendor/firebase/firebase-app.js'), import('../vendor/firebase/firebase-auth.js'), import('../vendor/firebase/firebase-firestore.js')])
    .then(([core, auth, fs]) => {
      const app = core.initializeApp(FIREBASE_CONFIG);
      sdk = { auth, fs, session: auth.getAuth(app), db: fs.getFirestore(app) };
      return sdk;
    })
    .catch((error) => {
      loading = null; // so a later attempt (back online) can try again
      throw error;
    });
  return loading;
}

/** True once load() has finished, which signInWithGoogle needs. */
export const loaded = () => sdk !== null;

const describe = (user) => (user ? { uid: user.uid, email: user.email ?? '', name: user.displayName ?? '' } : null);

/** Who Firebase still has signed in on this device from an earlier visit, or null. */
export async function currentUser() {
  const { session } = await load();
  await session.authStateReady();
  return describe(session.currentUser);
}

/**
 * Opens Google's sign-in window. Call it straight from a tap, with load() already
 * finished: browsers only allow a window to open in direct response to one.
 * Resolves the person who signed in, or null if they closed the window.
 */
export async function signInWithGoogle() {
  if (!sdk) throw new Error('Sync is still getting ready. Try again in a moment.');
  const provider = new sdk.auth.GoogleAuthProvider();
  provider.setCustomParameters({ prompt: 'select_account' });
  try {
    const result = await sdk.auth.signInWithPopup(sdk.session, provider);
    return describe(result.user);
  } catch (error) {
    if (error?.code === 'auth/popup-closed-by-user' || error?.code === 'auth/cancelled-popup-request' || error?.code === 'auth/user-cancelled') return null;
    if (error?.code === 'auth/popup-blocked') throw new Error('The browser blocked the Google sign-in window. Allow pop-ups for this site and try again.');
    if (error?.code === 'auth/unauthorized-domain') throw new Error('This website address has not been allowed to sign in yet. It has to be added in the Firebase console.');
    if (error?.code === 'auth/network-request-failed') throw new Error('Signing in needs a connection. Try again when you are online.');
    throw error;
  }
}

export async function signOut() {
  const { auth, session } = await load();
  await auth.signOut(session);
}

/** Whether an error from Firestore means "this account may not use this project's data". */
export const isDenied = (error) => error?.code === 'permission-denied';

// A record's id may be any text (it can come from a backup file); a document name may not contain "/".
const documentName = (key) => `${key[0]}_${encodeURIComponent(key.slice(2))}`;

/**
 * The connection the sync engine uses for one signed-in person. Their records are
 * documents in users/<uid>/records, each { key, updatedAt, deleted, json, syncedAt },
 * where syncedAt is the moment the server stored it.
 */
export function connection(uid) {
  const { fs, db } = sdk;
  const records = fs.collection(db, 'users', uid, 'records');
  return {
    /**
     * Reports every record stored after `cursor` ({ s, n } or null for all of them), now
     * and from then on as other devices write. onDocs(docs, newCursor, { live }): `live`
     * is false while the device is offline and nothing has actually been read.
     * Returns a function that stops listening.
     */
    listen(cursor, onDocs, onError) {
      const since = cursor ? [fs.where('syncedAt', '>', new fs.Timestamp(cursor.s, cursor.n))] : [];
      const query = fs.query(records, ...since, fs.orderBy('syncedAt'));
      return fs.onSnapshot(
        query,
        { includeMetadataChanges: true },
        (snapshot) => {
          const docs = [];
          let latest = null;
          for (const change of snapshot.docChanges({ includeMetadataChanges: true })) {
            // A write of our own shows up before the server has it; wait for the stored version.
            if (change.type === 'removed' || change.doc.metadata.hasPendingWrites) continue;
            const data = change.doc.data();
            if (!data.syncedAt || typeof data.key !== 'string') continue;
            docs.push({ key: data.key, updatedAt: data.updatedAt, deleted: data.deleted === true, json: typeof data.json === 'string' ? data.json : null });
            latest = laterCursor(latest, { s: data.syncedAt.seconds, n: data.syncedAt.nanoseconds });
          }
          onDocs(docs, latest, { live: !snapshot.metadata.fromCache });
        },
        onError,
      );
    },

    /** Stores a batch of records. Resolves once the server has them; while offline it simply waits. */
    async send(docs) {
      const batch = fs.writeBatch(db);
      for (const doc of docs) {
        batch.set(fs.doc(records, documentName(doc.key)), { key: doc.key, updatedAt: doc.updatedAt, deleted: doc.deleted, json: doc.json, syncedAt: fs.serverTimestamp() });
      }
      await batch.commit();
    },
  };
}
