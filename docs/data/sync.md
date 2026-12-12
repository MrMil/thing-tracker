# Sync between devices

Path: [docs](../README.md) › [data](README.md) › **sync**
Parent: [README.md](README.md)
**Code:** `js/sync.js`, `js/sync-plan.js`, `js/sync-firebase.js`, `js/sync-config.js`, `js/store.js` (outbox, `beginSync`, `applyRemote`, `clearPending`), `js/views/more.js` (`syncCard`, `eraseEverything`), `vendor/firebase/`, `index.html` (Content-Security-Policy)
**Covers:** optional sign-in with Google that keeps the same data on every device a person uses, through Firebase. Not backups ([backup.md](backup.md)).

## What it does

When `FIREBASE_CONFIG` in `js/sync-config.js` holds a Firebase project, the More screen offers
"Sync between devices". A person signs in with Google once per device. From then on each device
sends what changes on it and receives what changes elsewhere, while still working from its own
storage, so it opens instantly and works offline. `FIREBASE_CONFIG` holds the owner's
project, `thing-tracker-d8072`, since 2026-12-12. Set it to `null` and none of this exists on screen
and no Firebase code is loaded: that is the off switch.

## Design

### Decisions

- **Why it exists.** Owner request on 2026-12-12: use Google "as the database … so their session will be shared across devices", keeping the app browser-only. This reverses three decisions of the first version, each recorded in the [hub](../README.md): no Google sign-in, no contact with any other site, no dependencies. The owner chose it knowing those costs.
- **The project's details are in the public repository on purpose.** `js/sync-config.js` holds the `firebaseConfig` values. They identify the project and are sent to every visitor's browser anyway; Firebase's docs call them safe to publish. What protects the data is the access rules, which live in the Firebase console.
- **It is optional and off until asked for.** Someone who never signs in gets exactly the first version's behaviour and guarantee: nothing leaves the device. `sync.boot()` returns before loading anything unless this device is already signed in.

### Firebase, not Google Drive

**Why.** The owner first asked for Drive as the store. A site with no server can only get Drive
access that lasts about an hour, after which Google wants the person again; the owner judged that
"a lot of friction". Firebase Authentication keeps a browser signed in indefinitely with no server
of ours (its docs: sessions "are long lived"; refresh tokens end only when the account is deleted,
disabled or changed in a major way), and its free plan needs no payment details. The owner chose it
over the alternatives on 2026-12-12.
**Rejected.** *Drive with a silent hourly re-check*: Google's docs call the mechanism "legacy
support and troubleshooting". *Drive behind a small relay server*: a second account and server code
to deploy and keep alive. *Supabase*: free projects are paused after a week without use.
*Dropbox*: its docs contradict themselves on whether a browser-only app may keep lasting access,
and it needs another account.
**Constrains.** The data of someone who syncs is in a Cloud Firestore database owned by whoever
owns the Firebase project (the owner), not in that person's own Drive. The app says so in plain
words before sign-in. The Drive backup buttons are unrelated and stay.

### The device's own storage stays the working copy

**Why.** Everything else in the app reads `js/store.js` synchronously and must keep working with
no connection. Firestore has its own offline cache, but using it as the working copy would mean
rewriting every screen around asynchronous reads and trusting a second local store with data the
hub says must never be lost.
**How.** Sync is a layer beside storage. Every write in `js/store.js` notes the records it touched
in an `outbox` store, in the same transaction as the write (`touch` in `commit`), but only while
signed in. `js/sync.js` sends what is in the outbox and applies what arrives; `js/store.js` never
imports it (a test enforces this).
**Constrains.** Firestore's own offline persistence is left off on purpose: the outbox is the
record of what is unsent, and it survives reloads. A write that has not been confirmed by the
server stays in the outbox and is sent again; sending twice is harmless.

### One document per thing and per datapoint, deletions kept as markers

**Why.** A single document holding everything would hit Firestore's 1 MiB document limit at a few
thousand datapoints and would make two devices overwrite each other. One document each means
logging a datapoint is one small write, and two devices changing different records never collide.
**How.** `users/<uid>/records/<name>` with fields `key` (`t:<id>` or `e:<id>`), `updatedAt` (the
record's own time), `deleted`, `json` (the record as text) and `syncedAt` (the server's time of
storing). The record is stored as text, not as Firestore fields, so nothing in its shape can be
refused or altered by Firestore's type rules (it forbids arrays inside arrays and undefined values).
**Deletions** are written as `deleted: true` with the time of deleting and are never removed,
because a device that was offline has to be told. They hold an id and a time, no content.

- **The most recent change wins, per record** (`planRemote` in `js/sync-plan.js`). A deletion counts as a change made when it happened, so a record edited on one device after being deleted on another comes back, and the reverse. Times are each device's own clock; a device with a badly wrong clock can win or lose unfairly. Accepted: it needs two devices changing the same record while one clock is wrong.
- **A thing's fields are not merged between devices**, unlike restoring a backup ([backup.md](backup.md)). If two devices edit the same thing's setup before syncing, the later edit wins whole. Merging would need per-field times that the records do not have.
- **Datapoints are never dropped for referring to a thing or field this device does not know.** A backup file drops such datapoints; sync keeps them, because a device is sent each change once (below) and the thing may simply arrive later. Values for unknown fields are kept untouched and ignored by the screens.
- **A device reads only what was stored since it last read** (`syncedAt > syncCursor`), with a live listener for what comes next. Reading everything on each start would cost one billed read per record per start, and the free plan allows 50,000 a day. The position is saved in the same transaction as the changes it covers. On start the listener rewinds two minutes, in case the page closed between receiving and saving.
- **Nothing is sent until the online copy has been read once** (`caughtUp`). Otherwise a device that was offline for a week would overwrite newer records with its old ones before learning they were newer.
- **Signing in queues everything on the device and reads the whole online copy** (`beginSync`), so the two are compared in full: what is only on one side is copied to the other, what is on both follows "most recent wins". A safety copy is taken first. Two devices that each have data therefore end up with the union.
- **Deletions arriving from another device get a safety copy first when they are large**: any thing, or 20 datapoints or more in one batch (`MASS_DELETE` in `js/store.js`). The hub promises nothing is lost without the person's say; they did say so, on the other device, but this device's safety net should not depend on that device's. Single datapoints do not, or the ten safety copies would churn.

### "Erase everything" asks where, when syncing

**Why.** With sync on, "everything" is ambiguous, and guessing wrong is either a privacy failure
(the online copy survives) or a disaster (every device is wiped).
**How.** *This device only* signs the device out and erases it; the online copy and other devices
are untouched. *Everywhere* first empties the data as an ordinary change, waits until that has been
sent (`sync.flush`), then signs out and erases the device. It refuses to start without a
connection. Other devices drop their data the next time they sync and each keeps its own safety
copy.
**Constrains.** After "Everywhere" the online copy still holds the deletion markers (ids and
times), and Firebase Authentication still lists the account. Removing those is done in the Firebase
console by the project owner.

- **Signing out deletes nothing**, here or online. It clears the outbox and the position; signing in again compares in full.
- **Only `js/sync-firebase.js` may load the Firebase library or know Firebase exists.** The engine talks to a "connection" with two functions (`listen`, `send`), which is how it was tested without Firebase and how the store could be replaced. A test fails if any other file loads outside code.

### The Firebase library is a copy inside the repository

**Why.** The hub's "no build step, no dependencies" rule exists so nothing can rot. Loading the
library from Google's CDN would add a second site the app cannot start sync without, and installing
it from npm needs a bundler. A pinned copy in `vendor/firebase/` (version 13.4.0) can never change
underneath the app, works offline once fetched, and keeps `script-src` almost closed.
**Cost.** Google recommends a bundler for production because the unbundled files are large (about
1 MB, 255 KB compressed). Only people who use sync download them, once.
**Constrains.** `vendor/firebase/README.md` lists the two edits made to the files. They are not in
the service worker's up-front list, so people who never sync never fetch them.

### The page may contact five Google addresses and nothing else

`index.html` allows: scripts from `https://apis.google.com` (the sign-in window's helper), requests
to `identitytoolkit.googleapis.com` and `securetoken.googleapis.com` (sign-in) and
`firestore.googleapis.com` (the data), and a frame from `*.firebaseapp.com` (the sign-in window's
return path). **Why a fixed list:** the browser still enforces that data can go nowhere else, and
`tests/app-shell.test.js` pins the list so that widening it is a visible decision. **Unverified:**
the list was assembled from the addresses found in the library, not from a working sign-in. The
first real sign-in may show a blocked address in the console; add exactly that address.

- **Sign-in uses a pop-up window.** Firebase's own guidance for a site not hosted on Firebase: the redirect method fails in browsers that block third-party storage (Safari 16.1+, Firefox 109+, Chrome 115+). A pop-up must open in direct response to a tap, so the More screen loads the library as soon as it is shown and enables the button only when it is ready.
- **Anyone with a Google account may sync; each person can reach only their own records.** Owner decision on 2026-12-12 ("I want anyone to be able to use this"). It reverses the first plan, a list of named accounts in the rules, which existed to keep strangers from using up the project's free allowance; the owner wants the app open to everyone, so that reason no longer decides it. The cost is accepted: everyone shares one free allowance (1 GiB, 50,000 reads and 20,000 writes a day), and nothing stops one person from storing a great deal. If the allowance runs out, sync stops for everyone until it resets the next day; devices keep working from their own storage and send what they queued afterwards. The rules could be tightened to check the shape and size of each record if this is ever abused; they are kept to the standard one-line form because rules are the one part that cannot be tested from this repository.
- **The app says before sign-in that whoever runs the site can see synced data.** The project's owner can read every record in the Firebase console. With strangers invited, "only your account can reach it" would be untrue, so the card says other people who use the app cannot reach it and whoever runs the site can.

## Setting it up (owner, once)

Menu names are as Firebase's own docs gave them on 2026-12-12; the console is renamed often.

1. At console.firebase.google.com create a project. The AI assistance and Google Analytics steps are optional and not needed.
2. On the project's overview page click the Web icon, give the app a nickname, and click Register app. Copy the `firebaseConfig` object it shows into `js/sync-config.js`. If the Web icon is not there, use the gear icon → Project settings → General → Your apps.
3. Security → Authentication → Sign-in method tab → enable Google → Save.
4. Authentication → Settings → Authorized domains → add `thing-tracker.winkwink.pink` (the list can be changed later: [../deployment.md](../deployment.md)).
5. Databases & Storage → Firestore → Create database → choose a location (it cannot be changed later) → Production mode → Create. Only one database per project is free.
6. Firestore → Rules tab: replace everything with the rules below, and Publish. Changes can take up to a minute to apply.

```
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    match /users/{uid}/records/{record} {
      allow read, write: if request.auth != null && request.auth.uid == uid;
    }
  }
}
```

The `firebaseConfig` values identify the project and are public by design (Firebase's docs: "safe
to include them in your code"); the rules are what protect the data.

## Gotchas

- **Nothing here has run against a real Firebase project.** See [../testing.md](../testing.md) for what was simulated and what is unproven, above all sign-in inside an iPhone home-screen app.
- Signing in and being allowed to read are separate. If the rules refuse an account (rules not published, or changed by mistake), sign-in still succeeds and the first read is refused; the More screen then says the online copy refused the account (`denied`). Seen for real on 2026-12-12, before the rules above were published.
- If Google ends the session (account changed or removed), the device shows "sign in again" and keeps queuing changes meanwhile.
- A record over about 900 KB is not sent (`MAX_RECORD_BYTES`) and the More screen says how many were held back.
- Sync rests while the window is in the background and picks up from its saved position when the window is looked at again ([storage.md](storage.md) has the reason). Two windows that are both visible both sync. That is safe (everything is idempotent and `clearPending` checks times) but sends some records twice.
- The free plan's limits (1 GiB, 50,000 reads and 20,000 writes a day) are far above this use, but a first sign-in or an "erase everywhere" costs one write per record.

## Related

- [storage.md](storage.md) — the outbox and the rest of the device's storage.
- [backup.md](backup.md) — backups remain the only copy that sync cannot change.
- [../app-shell/install-and-offline.md](../app-shell/install-and-offline.md) — why the library is not stored for offline use up front.
