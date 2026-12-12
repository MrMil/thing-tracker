# Backup and restore

Path: [docs](../README.md) › [data](README.md) › **backup**
Parent: [README.md](README.md)
**Code:** `js/backup-format.js`, `js/backup.js`, `js/views/more.js`
**Covers:** the backup file, sending it to Google Drive, and restoring. Not safety copies (those never leave the device: [storage.md](storage.md)).

## What it does

A backup is one JSON file: `{ app: "thing-tracker", formatVersion: 1, exportedAt, things, entries }`.
The More screen can save it as a download, hand it to Google Drive, and restore from a file. Restore
offers "add it to what is here" (merge) or "replace what is here".

## Decisions

### Google Drive without any Google integration

**Why.** Owner decision. The motive: "a json file on your phone is something that is pretty much
impossible to find", so the file should land in Drive; but "I don't want any connector or oauth or
anything like that. if it's not possible let it go". The Web Share API does this: `navigator.share`
with a file opens the phone's share sheet, where Drive is a target. No client ID, no token, no
Google code in the app, and the CSP's ban on other sites stays intact.
**Rejected.** The Drive API with OAuth: one-click and automatic, but needs a Google Cloud client ID
the owner would have to create and maintain, a sign-in inside the app, and network access to Google.
**Constrains.** The app cannot know whether the person actually chose Drive in the share sheet, so
the toast says "if you picked Drive, it is saved there". It still records `lastBackupAt`, because
the person did act on the backup.

- **The backup is offered as `.json` first and as `.txt` second.** Chrome only lets pages share an allow-list of file types, and `.json` is not on it; `navigator.canShare` returns false. The identical content in a `.txt` file is allowed. Restore therefore accepts `.txt` (`pickFile` in `js/backup.js`) and never looks at the extension, only at the content.
- **Where files cannot be shared at all (most desktop browsers), the button downloads the file and opens Drive in a new tab**, then explains the drag-and-drop step. This is the closest thing to "sends the user to google drive" without an API. It must run straight from the click: browsers only allow sharing and opening a tab in direct response to a tap, so `sendBackupToDrive` does nothing asynchronous before those calls.
- **Restoring "from Drive" is the ordinary file picker.** On phones the system picker lists Drive as a source, so no Drive-specific code is needed.
- **The button's hint text is computed, not assumed** (`canShareBackups`), because desktop Chrome has `navigator.canShare` but refuses files.

### Restore asks: add or replace

**Why.** Both are real needs. A new phone wants "replace". Someone who logged on two devices, or
restores an old backup to recover one deleted thing, wants "add" and must not lose what is on the
device. When the device is empty the question is skipped.
**Constrains.** Both paths go through `store.replaceAll`, so both write a safety copy first.

- **Merging keeps everything and lets the newer copy of a record win** (`mergeData`), compared by `updatedAt`. When a thing exists on both sides, fields that only the older copy had are appended to the newer one, so no datapoint value is left without a field to describe it.
- **A file is checked before anything is touched.** `parseBackup` refuses files that are not ours, and files from a newer `formatVersion` (an old app guessing at a new format could silently drop data). Unreadable pieces are skipped and counted, and the count is reported; a partly damaged backup should still give back what it can.
- **The file is pretty-printed JSON.** It is the person's data; if this app disappears they, or any tool, can still read it. Size is not a concern at this scale (about 300 KB for 1,100 datapoints).
- **Files over 100 MB are refused before reading**, as certainly not a backup, to avoid freezing a phone.

## Gotchas

- The share-sheet path has never been run on a real phone; see [../testing.md](../testing.md).
- `FORMAT_VERSION` must be raised when the file shape changes in a way old code cannot read, and `parseBackup` must keep reading every older version.

## Related

- [storage.md](storage.md) — safety copies, which restore relies on to be undoable.
- [data-model.md](data-model.md) — the records inside the file.
