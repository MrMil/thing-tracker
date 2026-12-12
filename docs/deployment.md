# Deployment

Path: [docs](README.md) › **deployment**
Parent: [README.md](README.md)
**Code:** `index.html`, `CNAME`, `.nojekyll`, `manifest.webmanifest`, `sw.js`, `.claude/launch.json`
**Covers:** how the site gets onto GitHub Pages and what hosting there forces on the code. Not the offline cache itself.

## What it does

The repository root *is* the website. GitHub Pages serves the `main` branch as-is at
`https://thing-tracker.winkwink.pink/`, the address named in `CNAME`. There is no build and no workflow. Locally,
`npm start` (or the `thing-tracker` entry in `.claude/launch.json`) serves the same files with
Python's built-in web server on port 4173.

## Decisions

- **Hosted on GitHub Pages.** Owner requirement in the brief.
- **The site's address is `thing-tracker.winkwink.pink`.** Owner decision on 2026-12-12, before the site was first published ("i own winkwink.pink"); why this address rather than the default `mrmil.github.io/thing-tracker/` was not said. `CNAME` in the repository root holds the address. GitHub writes that same file itself, as a commit on `main`, when the address is entered in the repository's settings; it is kept here from the start so that the owner's copy and GitHub's do not drift apart. Unverified: that GitHub adds no commit when the file is already there. If it does, `git pull` before the next push.
- **Treat the address as permanent once anyone uses the site.** A browser keeps a site's storage, its installed app and its sync sign-in per address. Moving the site deletes nothing, but the new address opens empty on every device, and what was recorded stays behind at the old one. Moving would mean, on each device, a backup at the old address and a restore at the new one (or signing in to sync at the new one), while the old address still works. That is why the address was settled before first use and not after.
- **Deployed from the branch root, with no GitHub Actions workflow.** Follows from "no build step" in the [hub](README.md): with nothing to build, a workflow would only add a pipeline that can break on its own (action versions get retired). Rejected: a workflow publishing only an app sub-folder; it would keep `docs/` and `tests/` off the site, but they are harmless there and the repository is public anyway.
- **`.nojekyll` is present.** Without it Pages runs the files through Jekyll, which is slower and silently drops paths starting with an underscore. Nothing here needs Jekyll.
- **Every URL in the app is relative** (`./`, `css/app.css`, `start_url: "./"`). The site now sits at the root of its own address, but GitHub Pages serves a repository under `/thing-tracker/` whenever the custom address is not in force (before it is set up, on a fork, or if it is ever dropped), and there an absolute `/css/app.css` would 404. Relative URLs work in both places. `tests/app-shell.test.js` checks the manifest's `start_url`.
- **Screen addresses live after the `#`.** Pages serves only real files and has no rewrite rule for app routes; a path like `/thing/123` would 404 on reload. See [app-shell/screens-and-navigation.md](app-shell/screens-and-navigation.md).
- **The site's own address has to be allowed in the Firebase project for sync to work** (Authentication → Settings → Authorized domains: `thing-tracker.winkwink.pink`). Google sign-in refuses to return to an address that is not listed. `localhost` is allowed by default, which is why sync can be tried locally first. It is a list that can be edited at any time, so Firebase does not tie the site to one address; what does is the browser's storage (above). See [data/sync.md](data/sync.md).
- **`vendor/` is served like everything else.** It holds the copy of the Firebase library that sync loads; nothing needs installing ([data/sync.md](data/sync.md)).
- **The owner pushes; agents do not.** The owner's SSH key is passphrase-protected on purpose, and the `gh` CLI is not installed. An agent finishes work as uncommitted changes, says a commit is due, commits only when the owner authorises that commit, and never pushes. Turning Pages on and pointing the address at it are one-time steps only the owner can do (below).

## Setting up the address (owner, once)

1. Push `main`.
2. On GitHub: repository Settings → Pages → Deploy from a branch → `main`, `/ (root)`. Then under "Custom domain" enter `thing-tracker.winkwink.pink` and Save.
3. Where the DNS of `winkwink.pink` is managed: add a `CNAME` record named `thing-tracker` pointing to `mrmil.github.io` (no repository name after it).
4. Back in Settings → Pages, tick "Enforce HTTPS" once it can be ticked. GitHub's docs say that can take up to 24 hours.

Step 2 comes before step 3 because GitHub's docs ask for that order: a DNS record pointing at GitHub
for an address no repository has claimed could be claimed by someone else's. They also recommend
verifying the domain in the account's own Pages settings first, for the same reason; optional.
HTTPS is not optional for this app: without it browsers refuse the service worker, installing, and
Google sign-in.

## Gotchas

- Adding a file the app loads? Add it to `APP_FILES` in `sw.js`, or `tests/app-shell.test.js` fails. See [app-shell/install-and-offline.md](app-shell/install-and-offline.md).
- Pages caches files for ten minutes. A change can take that long to appear even though the service worker always asks the server first.

## Related

- [app-shell/install-and-offline.md](app-shell/install-and-offline.md) — the service worker that makes the deployed site work offline and update itself.
- [testing.md](testing.md) — the checks to run before saying a change is ready to commit.
- [data/sync.md](data/sync.md) — the one part of the app that needs something set up outside this repository.
