# Storage

Path: [docs](../README.md) › [data](README.md) › **storage**
Parent: [README.md](README.md)
**Code:** `js/store.js`, `js/prefs.js`, `js/views/more.js` (protection row, safety copies, erase)
**Covers:** where data is kept on the device and what protects it. Not the shape of the records.

## What it does

`js/store.js` keeps five IndexedDB object stores in a database named `thing-tracker`: `things`,
`entries`, `meta` (key/value settings such as `lastBackupAt`), `copies` (safety copies) and `outbox`
(records changed here and not yet sent, used only while signed in to sync: [sync.md](sync.md)). On start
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
- **"Erase everything" also erases the safety copies and settings.** It is the one place the person asks for data to be truly gone, and it requires typing ERASE. Leaving copies behind would make the button a lie. When the device is syncing it first asks whether to erase this device only or everywhere ([sync.md](sync.md)); `store.eraseEverything` itself only ever touches this device.
- **The database is at version 2; version 2 added the `outbox` store and changed nothing else.** `onupgradeneeded` creates whichever stores are missing and never deletes or rewrites one, so an upgrade cannot lose data. Keep it that way: a migration that rewrites records needs a safety copy first.
- **Every write tells `commit` which records it touched** (`touch(kind, id)`), including records it deletes. That is the only thing sync learns from storage. A new write path that forgets to call `touch` would make changes that never reach other devices, silently.
- **The app asks the browser to protect its storage** (`navigator.storage.persist()`). Without it a browser may evict a site's data under storage pressure, and Safari clears script-written storage for sites not used for a while unless they are installed to the home screen.

### Protection is asked for automatically wherever that is silent

**Why.** Owner question on 2026-12-12: "can you make the protection automatic or does the user
have to click that button?" The first version asked once, when the first datapoint was saved, and
otherwise left a "Protect" button on the More screen. But Chrome, Edge and Safari never show the
person anything when asked: they decide by themselves, from how much the site has been used and
whether it is installed. A button there does nothing the app cannot do itself, and a single early
ask usually comes before the browser is willing. So `protectQuietly` in `js/store.js` asks on every
start and whenever the install state changes (`js/main.js`), which is when the answer is most
likely to have turned to yes.
**The exception.** Firefox answers the same request with a permission prompt. Asking on every
start would put that prompt in front of the person every time they open the app. There the app
asks once, when the first datapoint is saved (so the prompt appears when there is something to
protect), and keeps the "Protect" button for later (`protectionNeedsAnAnswer`).
**Constrains.** The app cannot grant protection, only ask; the More screen always shows the real
state from `navigator.storage.persisted()`, and where there is no button it says that the app keeps
asking and that installing is what usually tips it. Do not word anything as if the data is
protected before the browser has said so.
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
