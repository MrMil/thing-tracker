# Firebase JavaScript SDK 13.4.0 (vendored)

These three files are Google's Firebase JavaScript SDK, version 13.4.0, copied from
`https://www.gstatic.com/firebasejs/13.4.0/` and used under the Apache License 2.0.
Copyright Google LLC. The licence text is in `LICENSE` beside this file, taken from
https://github.com/firebase/firebase-js-sdk; see also `CREDITS.md`.

They are loaded only when someone signs in to sync (`js/sync-firebase.js`).

Two changes were made to the files as downloaded, and nothing else:

1. In `firebase-auth.js` and `firebase-firestore.js`, the import of
   `https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js` was changed to
   `./firebase-app.js`, so the app loads nothing from another site.
2. The trailing `//# sourceMappingURL=` comment was removed from each file, because
   the map files are not included.

To move to another version: download the same three files for that version, apply the
same two changes, and update the version number here, in `CREDITS.md` and in
`docs/data/sync.md`. Why this is done by hand: `docs/data/sync.md`.
