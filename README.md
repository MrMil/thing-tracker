# Thing Tracker

<img src="assets/logo.svg" width="72" height="72" alt="" />

A small website for tracking anything over time. Make a **thing** (mood, sleep, coffee, reading,
anything), give it **fields** (a 1–10 scale, yes or no, a whole number, a length of time…), log a
**datapoint** whenever you like, and read the statistics: how it moves over time, by weekday, by
time of day, and whether two things rise and fall together.

- Everything stays on the device unless you sign in to sync. The page can contact nothing but itself and, for sync, Google's Firebase.
- Nothing is deleted unless you ask, and anything you delete can be brought back from a safety copy.
- Back up to a file, hand a backup to Google Drive with one button, restore from Drive or from a file.
- Optional sync: sign in with Google once per device and every device shows the same data.
- Installs as an app on phones and computers and works without a connection.

Live site, once GitHub Pages is switched on: <https://thing-tracker.winkwink.pink/>

## Running it

There is nothing to install or build.

```bash
npm start
```

serves the folder at <http://127.0.0.1:4173> (it runs `python3 -m http.server`; any static file
server works).

```bash
npm test
```

runs the tests with Node's built-in runner (checked on Node 26).

## Publishing

The repository is the website. One-time setup on GitHub: **Settings → Pages → Build and deployment
→ Source: Deploy from a branch → Branch: `main`, folder `/ (root)` → Save**. After that every push
to `main` is live a minute or so later.

## Sync

Sync uses the Firebase project named in `js/sync-config.js`; set that to `null` to switch sync off.
The project's one-time setup is in [docs/data/sync.md](docs/data/sync.md).

## Credits

Logo mark and interface icons are from [Lucide](https://lucide.dev) (ISC License). Sync uses a copy
of the [Firebase JavaScript SDK](https://github.com/firebase/firebase-js-sdk) (Apache License 2.0).
See [CREDITS.md](CREDITS.md).

<!-- META-DOCS:BEGIN -->
## Documentation

The design of this project, and the reasoning behind it, lives in [`docs/`](docs/README.md) — a
recursive tree that mirrors the system part by part, down to individual behaviours, with every
decision recorded alongside the reason it was made. Start at the hub and navigate down.

These docs are written for LLM coding agents. Design changes are documented in the same commit that
makes them; see [`docs/CONVENTIONS.md`](docs/CONVENTIONS.md).
<!-- META-DOCS:END -->
