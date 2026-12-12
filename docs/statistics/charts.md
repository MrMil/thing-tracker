# Charts

Path: [docs](../README.md) › [statistics](README.md) › **charts**
Parent: [README.md](README.md)
**Code:** `js/charts.js`, `css/app.css` (the "charts" section and the `--series-*` variables)
**Covers:** how charts are drawn: the forms, colour, axes, and reading values. Not which chart a field gets ([cards.md](cards.md)).

## What it does

Four forms, all hand-drawn SVG: `lineChart` (a value over time), `columnChart` (upright bars or
dots for a handful of categories or a run of days), `rankedBars` (horizontal bars with the figures
written beside them, built from HTML), `scatterChart` (one field against another), plus `sparkline`
for the home cards. Each is wrapped in `responsive()`, which redraws at the real width.

## Decisions

- **No chart library.** The [hub](../README.md) rule of zero dependencies. Four forms at this size are a few hundred lines; a library would be the largest thing in the app and the first thing to break.
- **Charts redraw at their real pixel width instead of scaling a fixed drawing.** A scaled SVG shrinks its text on a phone and stretches it on a desktop. `responsive()` reserves the chart's height before the first draw, so the page does not jump when a chart arrives and the scroll position survives a redraw.
- **Every chart is one series in one colour: the thing's colour.** The reader always knows which thing they are looking at, and nothing depends on telling hues apart. Colour is never passed to a chart; marks use the CSS variable `--mark`, set by an ancestor's `data-color` attribute. That keeps light/dark handling in one place (`css/app.css`).
- **The eight colours are a fixed, validated set with separate light and dark values.** They come from the reference palette of the data-visualisation guidelines used for this build and were checked with its validator against this app's surfaces (white, and `#191919` in dark): lightness band, chroma floor, colour-blind separation and normal-vision separation pass in both modes. In light mode orange, aqua, yellow and pink fall below 3:1 contrast against white; the required relief is that every chart has visible labels and a table view ([cards.md](cards.md)). Do not add a ninth colour or re-tint one without re-validating.
- **Text is never drawn in a series colour.** Axis labels, values and tooltips use the text colours; a light hue such as yellow is unreadable as text.
- **Two measures are never drawn on one chart with two scales.** Aligning two unrelated axes invents a visual correlation. The Patterns page stacks two charts on one time axis instead ([patterns.md](patterns.md)).

### Bars only where the bottom of the axis means "none"

**Why.** A bar's length is read as an amount. That is honest for added-up fields (zero cups is
zero) and for fixed scales (the bar grows from the scale's lowest value). It is misleading for
averaged measurements such as weight: from zero, a 63 kg and a 64 kg bar look identical; from 62,
one looks twice the other. So `marksFor` in `js/views/stat-cards.js` draws dots on a fitted axis
for those, and for clock times.
**Constrains.** `columnChart` with `marks: 'bar'` forces the axis to include zero unless a fixed
`domain` is given. Do not pass a fitted domain to a bar chart.

- **Mark sizes follow one spec**: lines 2px, bars at most 24px thick with a 4px rounded top and a square foot on the baseline, dots at least 8px across with a 2px ring in the surface colour so they stay distinct where they overlap a line or each other, gridlines solid hairlines, the area under a line a 10% wash.
- **Dots are drawn on a line only up to 45 points.** Past that they merge into a caterpillar; the crosshair still reads any point.
- **Value labels sit on bars only when the longest one fits its own band.** Otherwise neighbours collide ("7h 51m" over seven weekdays on a phone); the values are still on the axis, in the tooltip and in the table.
- **Axis ticks are round numbers** (`niceScale`): steps of 1, 2 or 5 times a power of ten, whole numbers for counts, and clock-friendly steps (5, 15, 30, 60 minutes…) for lengths of time and clock times. A scale field always shows its full range, however the data falls, so a chart of 2s and 3s does not look dramatic.
- **Reading a value: the pointer only has to be nearest to a mark, and the arrow keys do the same.** `attachCursor` gives every chart a crosshair or highlight plus a tooltip, snapping to the nearest point; the chart is focusable and ←/→ step through the same points. On touch the readout stays after the finger lifts (it would otherwise vanish the instant it appeared) and clears when the person taps elsewhere.
- **`touch-action: pan-y` on charts.** A finger moving up or down scrolls the page as usual; moving sideways scrubs the chart.
- **In the scatter chart, days with identical values share one larger dot** (area grows with the count). Scales produce many exact repeats, and stacked same-size dots would hide how common a combination is.
- **`rankedBars` has no tooltip** because the name, count and percentage are printed on every row.

## Gotchas

- `niceScale` adds `+ 0` when tidying ticks: without it a tick of negative zero prints as "-0". There is a test for this.
- Gaps in logging are bridged by the line. The dots (or the table) show which days have data.
- A chart drawn inside a hidden element has zero width and draws nothing until it is shown; `ResizeObserver` then draws it.

## Related

- [cards.md](cards.md) — which form each statistic uses.
- [../app-shell/look-and-feel.md](../app-shell/look-and-feel.md) — the rest of the colour system these variables belong to.
