# Deployment

Path: [docs](README.md) › **deployment**
Parent: [README.md](README.md)
**Code:** `index.html`, `.nojekyll`, `manifest.webmanifest`, `sw.js`, `.claude/launch.json`
**Covers:** how the site gets onto GitHub Pages and what hosting there forces on the code. Not the offline cache itself.

## What it does

The repository root *is* the website. GitHub Pages serves the `main` branch as-is at
`https://mrmil.github.io/thing-tracker/`. There is no build and no workflow. Locally,
`npm start` (or the `thing-tracker` entry in `.claude/launch.json`) serves the same files with
Python's built-in web server on port 4173.

## Decisions

- **Hosted on GitHub Pages.** Owner requirement in the brief.
- **Deployed from the branch root, with no GitHub Actions workflow.** Follows from "no build step" in the [hub](README.md): with nothing to build, a workflow would only add a pipeline that can break on its own (action versions get retired). Rejected: a workflow publishing only an app sub-folder; it would keep `docs/` and `tests/` off the site, but they are harmless there and the repository is public anyway.
- **`.nojekyll` is present.** Without it Pages runs the files through Jekyll, which is slower and silently drops paths starting with an underscore. Nothing here needs Jekyll.
- **Every URL in the app is relative** (`./`, `css/app.css`, `start_url: "./"`). The site lives under `/thing-tracker/`, not at the domain root, so an absolute `/css/app.css` would 404. `tests/app-shell.test.js` checks the manifest's `start_url`.
- **Screen addresses live after the `#`.** Pages serves only real files and has no rewrite rule for app routes; a path like `/thing/123` would 404 on reload. See [app-shell/screens-and-navigation.md](app-shell/screens-and-navigation.md).
- **The owner pushes; agents do not.** The owner's SSH key is passphrase-protected on purpose, and the `gh` CLI is not installed. An agent finishes work as uncommitted changes, says a commit is due, commits only when the owner authorises that commit, and never pushes. Turning Pages on (Settings → Pages → Deploy from a branch → `main`, `/ (root)`) is a one-time step only the owner can do.

## Gotchas

- Adding a file the app loads? Add it to `APP_FILES` in `sw.js`, or `tests/app-shell.test.js` fails. See [app-shell/install-and-offline.md](app-shell/install-and-offline.md).
- Pages caches files for ten minutes. A change can take that long to appear even though the service worker always asks the server first.

## Related

- [app-shell/install-and-offline.md](app-shell/install-and-offline.md) — the service worker that makes the deployed site work offline and update itself.
- [testing.md](testing.md) — the checks to run before saying a change is ready to commit.
