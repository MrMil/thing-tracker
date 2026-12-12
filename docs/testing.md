# Testing

Path: [docs](README.md) › **testing**
Parent: [README.md](README.md)
**Code:** `tests/`, `package.json`
**Covers:** what is verified automatically, what was verified by hand, and what has never been verified.

## What it does

`npm test` (which is `node --test`) runs five files with Node's built-in test runner:
`tests/stats.test.js`, `tests/field-types.test.js`, `tests/backup-format.test.js`,
`tests/sync-plan.test.js` and `tests/app-shell.test.js`. They cover the pure logic and the promises the app makes about itself.
Screens are checked by hand in a browser.

## Decisions

- **Node's built-in test runner, no test library.** The [hub](README.md) rule of zero dependencies applies to tests too; `node:test` and `node:assert` are enough for pure functions.
- **Logic that matters is kept free of the DOM so it can be tested this way.** `js/stats.js`, `js/field-types.js`, `js/backup-format.js` and `niceScale` in `js/charts.js` import nothing that touches `document` at load time. Keep it so: a statistic that is wrong is worse than one that is missing, because the person is looking for patterns in it.
- **The light/dark set-up is tested by reading the files**: no `prefers-color-scheme` query in the stylesheet, and the theme script in the `<head>` after the stylesheet. Both are easy to undo by accident and neither fails visibly on the developer's own device ([app-shell/look-and-feel.md](app-shell/look-and-feel.md)).
- **Promises are tested, not just code.** `tests/app-shell.test.js` fails if a script calls a network API or writes raw HTML, if the CSP is loosened, if a file is missing from the offline list, or if the page or manifest points at a missing file. These are the claims the app makes on screen ("stays on this device", "works without a connection"); a test keeps them true when someone adds a feature.
- **The rules of sync are tested without storage or network.** `js/sync-plan.js` decides what happens to each record arriving from another device (newest wins, deletions, records that come back) as a pure function, because a wrong decision there loses data quietly on a device nobody is looking at.
- **Field-type names are tested for computer words.** The owner's rule ("Whole number yes, integer no") is easy to break by accident when adding a type.
- **No automated browser tests.** They would need a browser driver, which is a dependency. Rejected for now; revisit only if screen regressions become a real cost.

## What was checked by hand (2026-12-12, in the Claude desktop app's built-in Chromium, phone and desktop widths, light and dark)

Creating a thing from an example, logging, editing a datapoint, adding a field of a different kind,
removing a field both ways (keep / delete), deleting a field for good, bringing back a safety copy,
starring a card, switching a card to its table, every statistic card with about 1,100 generated
datapoints across all ten field kinds, the Patterns page, the More page, the light/dark choice (each of the three settings on a light and on a dark device, and surviving a reload), the service worker
installing and caching every file, reading and merging a backup through `js/backup.js`.

## Sync: what was simulated (2026-12-12)

The engine (`js/sync.js`) was run in the browser against a pretend online copy (an object with the
same two functions as the Firebase connection), with the real storage and about 1,150 records:
first sign-in sending everything, a brand-new device receiving everything and sending nothing back,
a change from another device arriving, a newer change beating an older one in both directions, a
local change and a local deletion being sent, a whole thing deleted elsewhere (with its safety
copy), a send hanging with no connection followed by a restart, and "Erase everything → Everywhere"
driven through the real dialogs. The three sign-in card states were looked at on screen. The
vendored Firebase files were loaded under the page's security policy and their functions checked to
exist.

## Never verified — treat as unproven

- **Everything that touches a real Firebase project.** No project existed when sync was built. Not run: Google sign-in (the pop-up), staying signed in across visits, the Firestore listener and writes in `js/sync-firebase.js`, the access rules, the account allow-list, and whether the Content-Security-Policy's list of Google addresses is complete. The first sign-in on `localhost` is the real test of all of these; watch the console for blocked addresses.
- **Sign-in inside an installed iPhone or Android home-screen app.** Firebase's docs say nothing about it and pop-ups are known to behave differently there. If it fails, the documented alternative is signing in with Google's own library and handing the result to Firebase ([data/sync.md](data/sync.md)).
- **Two real devices at once**, including clocks that disagree.
- **The site at its real address.** Nothing has been published yet: GitHub Pages serving `thing-tracker.winkwink.pink`, its HTTPS certificate, and installing from that address are all untried ([deployment.md](deployment.md)).

- **The share sheet hand-off to Google Drive** (`sendBackupToDrive` in `js/backup.js`). It needs a real phone. The desktop fallback path (download + open Drive) was not exercised either, because it opens a new tab and downloads a file.
- **The install button on real devices.** Chrome's `beforeinstallprompt` does not fire in the embedded test browser; the iOS and Safari instruction paths were read, not run.
- **`navigator.storage.persist()` being granted.** The test browser answered "not protected" every time, so the automatic request was seen to run without error but never seen to succeed. The Firefox branch (prompt and button) was not run at all.
- **Safari and Firefox** in general. Only Chromium was used.
- **"Restore from Google Drive" on real devices.** The three sets of steps (Android, iPhone/iPad, computer) were read on screen and the hand-over from the dialog to the restore question was run with a simulated file choice. Nobody has followed the steps in a real file picker, and the Drive search link was not opened.
- **The file picker restore flow end to end** (the dialogs after choosing a file). The functions under it were run directly.

## Related

- [deployment.md](deployment.md) — the commit and push arrangement these checks feed into.
- [data/backup.md](data/backup.md) — the unverified Drive hand-off, and why it is built the way it is.
