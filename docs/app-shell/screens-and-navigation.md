# Screens and navigation

Path: [docs](../README.md) › [app-shell](README.md) › **screens-and-navigation**
Parent: [README.md](README.md)
**Code:** `js/main.js`, `js/router.js`, `js/dom.js`, `js/views/`
**Covers:** how a screen is built and redrawn, how addresses map to screens, and how Back works.

## What it does

| Address | Screen | Code |
|---|---|---|
| `#/` | Things (home) | `homeView` |
| `#/new` | New thing | `newThingView` |
| `#/thing/<id>` and `#/thing/<id>/history`, `/setup` | A thing: Statistics, History, Setup | `thingView` |
| `#/log/<thing id>` | Log a datapoint | `entryView` |
| `#/entry/<datapoint id>` | Edit a datapoint | `entryView` |
| `#/patterns` | Patterns | `patternsView` |
| `#/more` | More (backup, install, safety copies) | `moreView` |

A screen is a function `(params, rerender) => element`. `render` in `js/main.js` finds the function
for the current address, calls it, and replaces the contents of `#app` with what it returns.

## Decisions

- **A screen is rebuilt from scratch on every change; nothing is patched in place.** With no framework (hub decision) the alternative is hand-written update code for every screen, which is where stale-screen bugs live. The data is small and in memory, so a full redraw is instant. `render` keeps the scroll position when the address has not changed, so a redraw after starring a card does not jump.
- **Screens redraw when stored data changes** (`store.subscribe`), including changes made in another tab or window, so two open copies never show different data.
- **Screens marked `form: true` are exempt from that redraw** (new thing, log, edit). They hold half-typed input in the DOM; a redraw triggered by another tab saving would wipe it.
- **A screen keeps its own passing state in a closure and redraws itself** by calling the `rerender` it was given or by rebuilding a part of itself. There is no shared state container, because nothing passing is shared between screens; what must outlive a screen is in `js/prefs.js` or in the address.
- **Addresses live after the `#`.** GitHub Pages serves only real files; a path such as `/thing/123` would be a 404 on reload ([../deployment.md](../deployment.md)). With the hash, every screen survives a reload and can be bookmarked.
- **A thing's open tab is part of the address** (`thing/:id/:tab?`), so Back from a datapoint opened from History returns to History, not to Statistics. Switching between a thing's tabs replaces the address instead of adding to history, so Back leaves the thing in one step rather than walking back through every tab that was looked at.
- **An unknown address goes to the home screen** rather than showing an error: stale links to deleted things are the common case, and there is nothing useful to say about them.

### Back knows whether there is anywhere to go back to

**Why.** After saving a datapoint the app returns "to where the person came from"
([../tracking/logging.md](../tracking/logging.md)). `history.back()` alone is wrong when the app
was opened directly on a deep address (a home-screen shortcut, a reload, a bookmark): it would leave
the app or do nothing.
**How.** Every screen opened from inside the app is pushed with `history.state.depth` one higher
than the screen before it. `goBack(fallback)` goes back when depth is above zero and otherwise
replaces the address with the fallback. The number lives in the browser's own history entry, so it
stays correct across reloads and the browser's Back and Forward buttons.
**Rejected.** A counter in a variable: it was the first implementation and drifted as soon as the
browser's Back button was used, because the page cannot tell Back from Forward.
**Constrains.** In-app links must go through `navigate()`. `js/main.js` intercepts clicks on
`a[href^="#/"]` for this; a new way of changing the address (setting `location.hash` directly)
would leave depth at zero and break Back.

- **Leaving a form after a destructive step uses `replace`**, so Back cannot return to a screen for something that no longer exists (a deleted thing or datapoint).

## Gotchas

- `navigate()` calls the redraw itself; `hashchange` only fires for Back, Forward and hand-edited addresses. Pushing state does not raise `hashchange`.
- Changing a file and then following a hash link does not reload scripts. During development, reload the page.
- Views must not keep references to elements across redraws: after `render` the old tree is gone.

## Related

- [../tracking/logging.md](../tracking/logging.md) — the flow that depends on `goBack`.
- [install-and-offline.md](install-and-offline.md) — why a reload always gets the newest files.
