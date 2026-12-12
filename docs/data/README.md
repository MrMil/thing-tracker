# Data

Path: [docs](../README.md) › **data**
Parent: [../README.md](../README.md)

**Covers:** what the app remembers, where it is kept on the device, how it is protected from loss, how it leaves and re-enters the device as a backup, and how it is kept the same across devices.
**Code:** `js/store.js`, `js/backup-format.js`, `js/backup.js`, `js/prefs.js`, `js/sync.js`, `js/sync-plan.js`, `js/sync-firebase.js`, `js/sync-config.js`

## Design

### Decisions

- **One rule governs this whole area: nothing the person recorded is destroyed unless they asked for exactly that.** Owner requirement. Every destructive path in `js/store.js` therefore either is undoable on the spot (deleting one datapoint: an Undo toast) or writes a safety copy of everything first, inside the same transaction, so the copy and the deletion succeed or fail together ([storage.md](storage.md)). The only path with no safety copy is "Erase everything", which is the person asking for exactly that and requires typing ERASE. Changes arriving from another device through sync follow the same rule ([sync.md](sync.md)).
- **Recorded data and screen preferences are stored apart.** Things, datapoints, settings and safety copies are in IndexedDB (`js/store.js`). The chosen period, the compare selection, the light/dark choice and similar are in `localStorage` (`js/prefs.js`), because losing them costs nothing and they should never travel in a backup or bloat a safety copy.
- **The device's own storage is the copy the app works from, whether or not sync is on.** Sync sends and receives changes beside it; it never replaces it. This is what keeps the app instant and usable offline, and keeps one place (`js/store.js`) responsible for not losing data ([sync.md](sync.md)).
- **Anything read from a backup file is rebuilt, not stored as found.** A backup is a file from outside; `sanitizeThing`, `sanitizeEntry` and `sanitizeField` copy over only known properties with checked values. This keeps a damaged or hand-edited file from planting data the screens cannot handle.

## Contents

### Pages

- [`data-model.md`](data-model.md) — the shape of a thing, a field and a datapoint, and why removal is a flag.
- [`storage.md`](storage.md) — IndexedDB, write guarantees, protection from eviction, safety copies.
- [`backup.md`](backup.md) — the backup file, the Google Drive hand-off, restoring by adding or replacing.
- [`sync.md`](sync.md) — optional sign-in that keeps devices the same through Firebase; the merge rules; setting it up.

## Related

- [../tracking/things-and-fields.md](../tracking/things-and-fields.md) — the screens that trigger field removal and deletion.
- [../testing.md](../testing.md) — which of these guarantees are tested and which were never verified on a real device.
