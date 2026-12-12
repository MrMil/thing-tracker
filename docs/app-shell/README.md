# App shell

Path: [docs](../README.md) › **app-shell**
Parent: [../README.md](../README.md)

**Covers:** what surrounds the features: start-up, how screens are drawn and reached, installing the site as an app, working offline, and the visual design.
**Code:** `index.html`, `js/main.js`, `js/router.js`, `js/dom.js`, `js/install.js`, `js/theme-boot.js`, `sw.js`, `manifest.webmanifest`, `css/app.css`, `js/icons.js`, `js/ui/`, `assets/`

## Design

### Decisions

- **The app refuses to start when storage cannot be opened**, and says why (`boot` in `js/main.js`). In private browsing or with storage switched off nothing entered would be kept; an app that looked as if it worked would break the hub's promise that data is never lost without the person's say.
- **Three screens carry the tab bar (Things, Patterns, More); every deeper screen has a Back arrow instead.** The tabs are the three places a person starts from. A deeper screen is a task (log, edit, set up), and a tab bar under a half-filled form invites leaving it by accident.
- **Unexpected failures are shown, never swallowed.** Any rejected promise that nothing handled becomes a toast (`unhandledrejection` in `js/main.js`), and so does an error thrown inside a button's own code (`error`, only when it carries a real error: browsers also send that event for harmless notices).
- **A reason a screen cannot be saved is written next to its main button and stays there** (`problemLine` in `js/ui/feedback.js`; used by New thing, the log screen and the field dialog). The first version used a toast, which leaves after five seconds; the owner's first report from a real phone was "the create button didn't do anything and there was no error". The cause that time turned out to be storage ([../data/storage.md](../data/storage.md)), but a refusal that can be missed reads the same way, so refusals no longer use toasts. The part of the screen that needs attention is outlined and scrolled into view. A failed save is reported in the same place, and the button says "Creating…" from the moment it is pressed, so a press is never met with nothing.
- **Toasts are drawn above open dialogs.** A dialog sits in the browser's top layer, so a toast shown while one is open was drawn underneath it. The toast area is a `popover`, shown again for each toast, which puts it in the top layer above the dialog. Browsers without popovers keep the old behaviour. With no error reporting service (forbidden by the hub's rule on outside sites), the person in front of the screen is the only one who can ever notice a failure.
- **Dialogs, toasts and form controls are shared helpers** (`js/ui/feedback.js`, `js/ui/inputs.js`, `js/ui/parts.js`), so that a question about deleting something looks and behaves the same everywhere. The browser's own `confirm()` is not used: it cannot offer named choices such as "Keep what is recorded", and it cannot be styled or made to state consequences clearly.

## Contents

### Pages

- [`screens-and-navigation.md`](screens-and-navigation.md) — screens as functions, redrawing, addresses, Back.
- [`install-and-offline.md`](install-and-offline.md) — the install button, the manifest, the service worker.
- [`look-and-feel.md`](look-and-feel.md) — colour roles, the light/dark choice, type, the logo and icons.

## Related

- [../deployment.md](../deployment.md) — what GitHub Pages forces on addresses and file paths.
- [../data/storage.md](../data/storage.md) — the storage that start-up opens, and how other tabs announce changes.
