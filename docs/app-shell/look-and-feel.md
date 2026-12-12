# Look and feel

Path: [docs](../README.md) › [app-shell](README.md) › **look-and-feel**
Parent: [README.md](README.md)
**Code:** `css/app.css`, `js/theme-boot.js`, `js/views/more.js` (`chooseTheme`), `assets/`, `favicon.ico`, `js/icons.js`, `CREDITS.md`
**Covers:** the colour system, dark mode, type, layout, the logo and the icons.

## What it does

One stylesheet. Colours are named roles declared once at the top of `css/app.css` (`--page`,
`--surface`, `--text`, `--brand`, `--series-1`…`--series-8`, and so on); every rule below uses
roles, never raw colours. Dark mode redefines the roles. The More screen has an "Appearance"
choice: Same as device, Light, Dark.

## Decisions

- **Owner requirement:** "Make it look nice." The interpretation: calm, soft and uncluttered, because the app is opened several times a day for a few seconds and what is logged can be personal. Rounded cards on a warm off-white page, generous touch targets, one accent colour.
- **Designed for a phone first**, in a single column capped at 720px. The owner's own framing of backups ("a json file on your phone") shows where it will be used; on a desktop the same column is centred rather than stretched, because wide statistic cards are harder to read, not easier.
### Light or dark is the person's choice, and follows the device until they make one

**Why.** Owner request on 2026-12-12, after seeing the first version: "can you add a dark mode in
the options and keep it as a preference?" This reverses the first version's decision, which was
that dark mode follows the device and has no switch (reason then: the device setting already says
what the person wants, and a switch is one more setting). That reason stopped holding once the
owner asked for the switch: people do want one app dark on a light phone, or the reverse.
**How.** The choice is `theme` in `js/prefs.js`: `light`, `dark`, or absent for "Same as device",
which stays the default so nobody's app changes look until they ask. `js/theme-boot.js` resolves it
to `data-theme="light"` or `"dark"` on `<html>`, and the dark roles hang off
`:root[data-theme='dark']`. With "Same as device" it keeps listening, so the app still turns dark
with the phone in the evening.
**Rejected.** Keeping the `prefers-color-scheme` media query and adding an override on top: the
dark roles would have to be written twice (once in the query, once for the override), and the two
copies would drift. One attribute, set by script, keeps one copy. The cost is that colours depend on
a script having run, which is acceptable because nothing in this app works without scripts.
**Constrains.** `css/app.css` must not contain a `prefers-color-scheme` query: it would override
someone who chose Light on a dark device. `tests/app-shell.test.js` fails if one appears.

- **The theme script is an ordinary script in the `<head>`, not part of the modules.** Modules run after the page is first drawn; a person who chose Dark on a light device would see a white flash on every start. It is same-origin and in its own file, so the Content-Security-Policy is unchanged.
- **The choice is kept in `localStorage`, with the other screen preferences, not with the recorded data.** It has to be read before the first paint, and IndexedDB cannot be read synchronously. It also describes this screen rather than the person's data: it does not travel in backups, and "Erase everything" leaves it alone ([../data/README.md](../data/README.md)).
- **The phone's status-bar colour follows the look in use.** `js/theme-boot.js` copies the page colour from the stylesheet into the `theme-color` meta tag, which is why the script is placed after the stylesheet link: it reads `--page` from it instead of repeating the two colours.
- **Changing the choice applies at once and in every open tab** (a `thing-tracker-theme` event in the same tab, the browser's `storage` event in others), through the same code path as start-up, so what is seen after tapping is exactly what will be seen after a reload.
- **Dark values are chosen, not inverted.** Each of the eight chart colours has its own dark-mode step, validated against the dark card surface (`#191919`); see [../statistics/charts.md](../statistics/charts.md).

### One violet for everything "selected"; the thing's colour only for its badge and its charts

**Why.** A thing's colour identifies it, so it is tempting to tint its whole form. But four of the
eight colours (orange, aqua, yellow, pink) are too light to carry white text, and a selected "7" on
a yellow button is unreadable. One fixed brand violet (`#5a3fd6`, lighter `#9887ef` in dark mode
with dark text on it) keeps every selected state legible and makes "selected" look the same on
every screen.
**Constrains.** Buttons, pills, selected scale values, chips and focus rings use `--brand`. The
thing's colour appears as the badge behind its emoji and as `--mark` in charts, never behind text.

- **Destructive actions are red and nothing else is.** Red means "this removes something" and is kept for that, so it never gets ignored. It is also why statistics never colour a change red or green ([../statistics/README.md](../statistics/README.md)).
- **System fonts only, with the rounded system face for headings and big figures** where the device has one (`ui-rounded`). The hub forbids loading anything from another site, so no web font; the rounded face gives the friendliness a custom font would, at no cost.
- **Emoji identify things** instead of an icon picker. They are already on every device, need no assets, and people have strong associations with them.
- **The controls used for logging are 44px tall or more** (compact secondary controls such as the period pills are 38px), and the layout honours safe-area insets, so the tab bar and Save button clear the home indicator on phones without a physical button. Logging is done one-handed and often; a missed tap there costs more than anywhere else.
- **Motion is small and is switched off under `prefers-reduced-motion`.**
- **The focus ring is always visible for keyboard use** (`:focus-visible`), never removed for looks.

### Logo and icons come from Lucide

**Why.** The brief asked for "a free to use image for a logo" used as the favicon too. The mark is
Lucide's `chart-spline` (a smooth line rising across two axes, which is what the app is for), in
white on a violet rounded square. Lucide is ISC-licensed: free for any use, with the licence text
kept alongside, which `CREDITS.md` does. The interface icons are the same set, so the logo and the
interface share one line style.
**How.** `assets/logo.svg` is the source. The PNG sizes and `favicon.ico` were rendered from it
once during the build; there is no script in the repository that regenerates them. `js/icons.js`
holds the path data of the 29 icons in use, copied from Lucide v0.460.0.
**Constrains.** Changing the logo means re-rendering `assets/icon-192.png`, `icon-512.png`,
`icon-maskable-512.png` (the mark at about half the width on a full-bleed violet square),
`apple-touch-icon.png` (180px) and `favicon.ico` (32 and 48px) by hand. Adding an icon means
adding its paths to `js/icons.js` from the same Lucide version and keeping `CREDITS.md` true.

## Gotchas

- Inline `style` attributes are blocked by the Content-Security-Policy. Set styles through classes, or through `element.style` as `js/dom.js` does.
- Colours are repeated by hand in two places outside the stylesheet: the starting value of `theme-color` in `index.html` (the light page colour, replaced at start-up), and `manifest.webmanifest`, which carries the light page colour as `background_color` and the brand violet as `theme_color`. The manifest cannot follow the person's choice, so the installed app's splash screen is always light. Change these together with the roles in `css/app.css`.
- `js/theme-boot.js` reads the `thing-tracker.prefs` key directly because it cannot import `js/prefs.js`. If that key or the `theme` name changes, change both.

## Related

- [../statistics/charts.md](../statistics/charts.md) — the chart colours and how they were validated.
- [../tracking/logging.md](../tracking/logging.md) — the form whose selected states this page governs.
