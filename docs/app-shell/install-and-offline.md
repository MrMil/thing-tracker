# Installing and offline use

Path: [docs](../README.md) › [app-shell](README.md) › **install-and-offline**
Parent: [README.md](README.md)
**Code:** `js/install.js`, `manifest.webmanifest`, `sw.js`, `js/views/more.js` (`install`), `js/views/home.js` (`installNudge`), `index.html`
**Covers:** the "Install" button, what makes the site installable, and the service worker that makes it work without a connection.

## What it does

The More screen has an "Install as an app" row. Where the browser allows it (Chrome, Edge, Android)
the button opens the browser's real install prompt. Elsewhere the button is labelled "How to" and
opens the exact steps for that browser. Once installed, the row says so. The home screen offers
the same once, after three datapoints.

## Decisions

- **Owner requirement:** "The site should be installable as an app, if it's possible with a button on the site that does it".
- **Where a button cannot install, it explains, per browser** (`installSteps`). Only Chromium browsers give a page the `beforeinstallprompt` event; Safari on iPhone, iPad and Mac never does, and that is where the first user is most likely to be. A button that only appears in Chrome would silently not exist for her. The steps name the real menu items ("Add to Home Screen", "Add to Dock…").
- **The browser's own install banner is suppressed** (`preventDefault` on `beforeinstallprompt`) and the event is kept for our button, so installing is offered at a place and time of the person's choosing, not as an interruption on first visit.
- **The home-screen nudge waits for three datapoints and can be dismissed for good** (`installNudgeDismissed` in stored settings). Asking someone to install an app they have not yet used is noise; asking again after "No thanks" is nagging. A due backup reminder takes the slot first, because losing data is worse than not installing.
- **Installing is encouraged for a second reason: storage protection.** Browsers grant "never evict this site's data" far more readily to an installed app ([../data/storage.md](../data/storage.md)). The More screen says so next to the protection status.
- **Which device this is comes from one function, `platform()` in `js/install.js`**, also used by the Drive restore steps ([../data/backup.md](../data/backup.md)). It looks for Android before iPad, because the iPad test (a Mac that reports touch points) is a guess and the Android one is not.
- **Firefox on a computer is told plainly that it cannot install**, and to back up before moving to another browser, because data does not travel between browsers.
- **`start_url`, `scope` and `id` in the manifest are all `./`.** The site must install correctly both at the root of its own address and under `/thing-tracker/`, where GitHub Pages serves it without that address; absolute paths would break one of the two ([../deployment.md](../deployment.md)).
- **A separate "maskable" icon** carries the logo with extra margin. Android crops icons to its own shape; the ordinary icon would lose its corners and the edge of the mark.

### The service worker asks the network first and has no version number

**Why.** Offline support exists so the installed app opens anywhere. The common design (serve from
cache, update in the background, bump a version to invalidate) needs something to bump the version
on every change. With no build step that would be a hand edit an agent will one day forget, and the
result is users stuck on an old copy. So `sw.js` always tries the network first, stores what it
gets, and falls back to the stored copy when offline or when the network takes longer than 4
seconds. A new deploy is picked up on the next online load with nothing to remember.
**Rejected.** Cache-first with a version constant: faster by a few hundred milliseconds, and a
permanent staleness risk. Hashing file contents into the cache name: needs a build step.
**Constrains.** Requests are made with `cache: 'no-cache'`, so the browser revalidates with the
server instead of trusting its own HTTP cache (GitHub Pages sends a 10-minute cache lifetime, which
would otherwise delay updates). Only same-origin GET requests are handled. `APP_FILES` must list
every file the app loads so the first visit stores all of them; `tests/app-shell.test.js` compares
the list with the files on disk and fails on any difference.

- **After the 4-second wait the stored copy is shown, and the slow request is left to finish and update the store.** A screen that never appears is worse than one that is a deploy behind.
- **A file is handed to the page before it is stored for offline use, not after** (`remember` in `sw.js`). The first version waited for the copy to be stored, so a slow or stuck cache held up every page load even with a working connection. Found while chasing the owner's blank screen on 2026-12-12; not shown to be its cause.
- **`skipWaiting` and `clients.claim` are used**, so a changed `sw.js` takes over at once. There is no "update available" prompt because there is nothing to choose: files are fetched fresh on every online load anyway.
- **The Firebase library is not in `APP_FILES`.** Most people never turn sync on, and it is about 1 MB. Someone who does gets it stored the ordinary way, the first time it is fetched, so sync still starts offline afterwards. A test keeps it out of the list.
- **The service worker never touches the person's data.** Datapoints are in IndexedDB; the cache holds only the app's own files. Clearing the cache loses nothing.

## Gotchas

- The install prompt is only offered by browsers over HTTPS or on `localhost`, with a valid manifest and a registered service worker. If "Install" never appears in Chrome, check those three first.
- The preview browser used during the build never fires `beforeinstallprompt`; the one-tap path is unverified on a real device ([../testing.md](../testing.md)).
- `isInstalled` checks `display-mode: standalone` and Safari's `navigator.standalone`. An app installed from another browser profile is not detectable, so the row may still offer to install.

## Related

- [../deployment.md](../deployment.md) — the hosting this has to work under.
- [../data/storage.md](../data/storage.md) — storage protection, which installing helps to obtain.
- [look-and-feel.md](look-and-feel.md) — where the icons come from.
