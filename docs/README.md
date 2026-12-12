# Documentation Hub

**Audience: LLM coding agents working in this repository. Not human onboarding material.**
Optimise for a reader with no memory of previous sessions, who can read files fast, and who needs
to know *why* the code is the way it is before changing it.

This tree mirrors the system as a recursive hub-and-spoke: every directory is a part of the system,
its `README.md` indexes what is inside it, and the nesting goes as deep as the system does. Each
page explains its piece and records the reason behind every choice made there. The code is the
source of truth for what happens. These docs are the source of truth for why.

## How to use this tree

1. Start here and navigate down, one index at a time, to the page covering what you are about to change. Never guess paths.
2. **Read every `README.md` on the way down.** Decisions recorded at a level apply to everything beneath it. The reason a leaf behaves as it does may be recorded two levels up.
3. Before finishing work, run the documentation pass in [CONVENTIONS.md](CONVENTIONS.md#the-documentation-pass).

## Design

Thing Tracker is a static website, installable as an app, where a person defines "things" to track,
logs datapoints for them, and reads statistics. The owner (Ofer) commissioned it for his wife and
does not read or maintain the code; agents do. The requirements came from a written brief plus two
rounds of questions on 2026-12-12, and from the owner's requests after seeing the first version the
same day; where a decision below says "owner decision", that is its source.

### Decisions

- **The app tracks "things", never "symptoms".** The first user wants to track mood and pain, but the owner corrected an early draft: "the app is called thing tracker, it tracks things, not symptoms". Nothing in names, copy, examples or statistics may assume health data. The starter examples in `js/views/new-thing.js` are deliberately mixed (Reading, Coffee, Water next to Mood and Pain) for this reason.
- **Vocabulary is fixed: thing, field, datapoint.** These are the owner's words. A *thing* is what is tracked, a *field* is one question answered each time, a *datapoint* is one logging. In code a datapoint is an `entry` (shorter, and `datapoint` collides with chart points); the screen never says "entry".
- **No computer words on screen.** Owner requirement: "Whole number yes, integer no". Applies to every label, not only field types. `tests/field-types.test.js` enforces it for type names.
- **English only, left to right.** Owner decision. No translation layer exists; do not add one speculatively.
- **All data stays on the device unless the person signs in to sync, and the page is forbidden from talking to any site but itself and the Google addresses sync needs.** The brief required local storage only; the owner later asked for sync across devices and accepted that it sends data to Google ([data/sync.md](data/sync.md)). The Content-Security-Policy in `index.html` turns the limit from a promise into something the browser enforces, `tests/app-shell.test.js` pins the list of outside addresses and fails if any script under `js/` calls a network API, and only `js/sync-firebase.js` may load the Firebase library. Consequence: no analytics, no web fonts, no CDN, no error reporting service, ever, and nothing may be sent anywhere for someone who has not signed in.
- **Data is never deleted except by an explicit act of the person.** Owner requirement ("make sure it never gets deleted unless the user wants to"). This shapes storage, field removal, restore, safety copies and sync (a deletion made on one device is such an act, and is carried to the others); the mechanics are in [data/](data/README.md).
- **Backups use no Google sign-in or API; sync does.** Owner decision for backups: Drive backup must be "a button and it sends the user to google drive", with no OAuth or connector ([data/backup.md](data/backup.md)). Later the same day the owner asked for sync across devices, learned it cannot be done without a sign-in, and chose Firebase with Google sign-in for it. The first rule still holds for backup and restore: do not route them through the sign-in.

### No build step, and one dependency kept as a copy

**Why.** The owner never touches the code and explicitly left the stack to the implementer. The most
likely failure over years is rot: a toolchain or dependency that no longer installs. Plain HTML, CSS
and JavaScript modules have nothing to rot, GitHub Pages can serve the repository as it is, and an
agent can change the app with no install step. The app is small enough (four chart forms, a dozen
screens) that a framework would be more code than it saves.
**Rejected.** React + Vite with a chart library, built by GitHub Actions: more moving parts, a
deploy pipeline that can break without any change to the app, and a dependency tree to keep alive.
**The one exception.** Sync needs Google's Firebase library; no reasonable amount of hand-written
code replaces a sign-in and a database client. It is a pinned copy in `vendor/firebase/`, loaded only
by people who sync, so the reasoning above still holds: nothing to install, nothing that can change
underneath the app ([data/sync.md](data/sync.md)). Do not add a second dependency on the strength of
this one.
**Constrains.** No npm packages, no bundler, no TypeScript, no JSX. Charts are hand-drawn SVG
([statistics/charts.md](statistics/charts.md)). `package.json` exists only to mark the code as ES
modules for the tests and to name two scripts; it must keep an empty dependency list. Screens are
plain functions that return DOM nodes ([app-shell/screens-and-navigation.md](app-shell/screens-and-navigation.md)).

### User text is never inserted as HTML

**Why.** Thing names, field names, choices and notes are typed by the person or arrive in a backup
file. `js/dom.js` builds every element with text nodes, so no such string can become markup.
**Constrains.** Do not use `innerHTML` and friends anywhere; `tests/app-shell.test.js` fails if a
script does. The CSP also forbids inline scripts and inline `style` attributes, which is why
`js/dom.js` sets styles through the CSSOM.

## Areas

- [`data/`](data/README.md) — what is stored, where, how it is kept safe, how it leaves and re-enters the device, and sync between devices.
- [`tracking/`](tracking/README.md) — defining things and fields, the kinds of field, and logging a datapoint.
- [`statistics/`](statistics/README.md) — the statistic cards, the charts they draw, and comparing two fields.
- [`app-shell/`](app-shell/README.md) — screens and navigation, installing and offline use, the visual design.

## Files

- [CONVENTIONS.md](CONVENTIONS.md) — the rules for writing and maintaining these docs. Read before adding anything here.
- [deployment.md](deployment.md) — how the site reaches GitHub Pages and what that forces on the code.
- [testing.md](testing.md) — what is tested automatically, what is only checked by hand, and what has never been verified.

## Invariants

These hold at every depth. If you find one broken, fix it before continuing your task.

- Every directory under `docs/` contains a `README.md` listing every subdirectory and every `.md` file beside it, each with a one-line description.
- Every page and every index links to its parent, carries its breadcrumb path, and links to at least one related page.
- No statement of a design choice appears anywhere in this tree without its reason.
- Every decision is recorded at the lowest level that contains everything it governs.
- No code change ships without the corresponding documentation change in the same commit.
