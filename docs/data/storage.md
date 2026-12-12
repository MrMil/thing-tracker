# Storage

Path: [docs](../README.md) › [data](README.md) › **storage**
Parent: [README.md](README.md)
**Code:** `js/store.js`, `js/prefs.js`, `js/views/more.js` (protection row, safety copies, erase)
**Covers:** where data is kept on the device and what protects it. Not the shape of the records.

## What it does

`js/store.js` keeps four IndexedDB object stores in a database named `thing-tracker`: `things`,
`entries`, `meta` (key/value settings such as `lastBackupAt`) and `copies` (safety copies). On start
it loads everything into memory; screens read synchronously from memory and re-render when the
store announces a change. Every write goes through `commit()`.

## Decisions

### IndexedDB, not localStorage or cookies

**Why.** The brief left the mechanism open ("local storage or cookies or whatever"). IndexedDB has
room for years of datapoints, writes are transactional (a crash cannot leave half a restore), and
it is the storage that `navigator.storage.persist()` protects.
**Rejected.** `localStorage`: about 5 MB, synchronous, and a whole-state rewrite on every save.
Cookies: tiny, and sent to the server on every request, which would break "never leaves the device".
**Constrains.** If IndexedDB cannot be opened the app stops with an explanation (`boot()` in
`js/main.js`) rather than run without saving. There is deliberately no in-memory fallback: letting
someone log datapoints that vanish on reload is the exact failure this app exists to prevent.

### Memory is updated only after the disk write succeeded

**Why.** If memory led the disk, a failed write would show data on screen that is not stored.
`commit()` resolves on the transaction's `complete` event, opened with `durability: 'strict'` so the
browser flushes to disk before reporting success; only then do the callers touch `state`.
**Constrains.** Every new write path must follow the same order: `await commit(...)`, then update
`state`, then `changed()`.

### Safety copies

**Why.** "Never deleted unless the user wants to" has to survive mistakes: the wrong thing deleted,
a restore that replaced more than expected. Before deleting a thing, deleting a field's values,
replacing or merging data, `putSafetyCopy` stores a full copy of things and datapoints *in the same
transaction* as the change, so there is never a deletion without its copy.
**Rejected.** A per-item recycle bin: more states for every screen to handle, and it would not cover
a bad restore.
**Constrains.** Only the ten newest copies are kept (`MAX_SAFETY_COPIES`). Pruning old copies is not
"deleting data": each is a duplicate of a past state, and without a cap they would grow without
bound. The More screen says ten are kept.

- **Deleting a single datapoint makes no safety copy.** It asks for confirmation and then offers Undo for nine seconds; a full copy per deleted datapoint would push the useful copies out of the ten.
- **"Erase everything" also erases the safety copies and settings.** It is the one place the person asks for data to be truly gone, and it requires typing ERASE. Leaving copies behind would make the button a lie.
- **The app asks the browser to protect its storage** (`askForProtection` → `navigator.storage.persist()`) when the very first datapoint is saved, and offers a "Protect" button on the More screen. Without it a browser may evict a site's data under storage pressure, and Safari clears script-written storage for sites not used for a while unless they are installed to the home screen. First datapoint, not first visit: browsers grant more readily after engagement and Firefox shows a permission prompt, which would be noise before there is anything to protect.
- **The app cannot force protection, so it also nudges for backups.** `backupIsDue` in `js/backup.js`: once there are 10 datapoints and no backup, or 14 days after the last backup if anything changed since. "Later" snoozes it for 7 days. The numbers are judgment calls: early enough to matter, rare enough not to be dismissed by reflex.
- **Other open tabs are told when data changes** (`BroadcastChannel`), and re-read from disk. Two tabs each holding their own memory copy would otherwise overwrite each other's view.
- **Screen preferences live in `localStorage`** (`js/prefs.js`), see the [hub](README.md).

## Gotchas

- `commit()` stamps `meta.changedAt` on every data change; the backup nudge compares it with `lastBackupAt`. Writes that are not data changes (`setMeta`) pass `dataChanged: false`.
- `safetyCopies()` reads full copies to count them; fine at ten, not something to call in a loop.
- The database has one version. Adding a store or index needs a `DB_VERSION` bump and an `onupgradeneeded` branch that leaves existing stores untouched.

## Related

- [data-model.md](data-model.md) — what is in the stores.
- [backup.md](backup.md) — the protection that works even when the device is lost.
- [../app-shell/install-and-offline.md](../app-shell/install-and-offline.md) — installing is what makes browsers grant storage protection.
