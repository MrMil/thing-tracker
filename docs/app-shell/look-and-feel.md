# Look and feel

Path: [docs](../README.md) › [app-shell](README.md) › **look-and-feel**
Parent: [README.md](README.md)
**Code:** `css/app.css`, `assets/`, `favicon.ico`, `js/icons.js`, `CREDITS.md`
**Covers:** the colour system, dark mode, type, layout, the logo and the icons.

## What it does

One stylesheet. Colours are named roles declared once at the top of `css/app.css` (`--page`,
`--surface`, `--text`, `--brand`, `--series-1`…`--series-8`, and so on); every rule below uses
roles, never raw colours. Dark mode redefines the roles.

## Decisions

- **Owner requirement:** "Make it look nice." The interpretation: calm, soft and uncluttered, because the app is opened several times a day for a few seconds and what is logged can be personal. Rounded cards on a warm off-white page, generous touch targets, one accent colour.
- **Designed for a phone first**, in a single column capped at 720px. The owner's own framing of backups ("a json file on your phone") shows where it will be used; on a desktop the same column is centred rather than stretched, because wide statistic cards are harder to read, not easier.
- **Dark mode follows the device and has no switch.** A switch is one more setting to find and one more stored preference; the device setting already says what the person wants at this hour. Roles are swapped inside one `prefers-color-scheme` block, so no rule is written twice.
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
- Colours are repeated by hand outside the stylesheet: `theme-color` in `index.html` is the page colour for light and for dark (so the phone's status bar blends into the page), and `manifest.webmanifest` carries the page colour as `background_color` and the brand violet as `theme_color`. Change them together with the roles in `css/app.css`.

## Related

- [../statistics/charts.md](../statistics/charts.md) — the chart colours and how they were validated.
- [../tracking/logging.md](../tracking/logging.md) — the form whose selected states this page governs.
