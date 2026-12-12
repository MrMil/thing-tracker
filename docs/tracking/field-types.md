# Field types

Path: [docs](../README.md) › [tracking](README.md) › **field-types**
Parent: [README.md](README.md)
**Code:** `js/field-types.js`, `js/ui/inputs.js`
**Covers:** the kinds of field, what each stores, what it is called on screen, and how several datapoints in one day are folded together.

## What it does

| key | Name on screen | Stored value | Statistics treat it as |
|---|---|---|---|
| `scale` | 1–10 scale | whole number within the field's `min`..`max` | number, averaged per day |
| `faces` | Faces | 1–5 | number, averaged per day |
| `yesno` | Yes or no | `true` / `false` | counted; share of yes |
| `choice` | Multiple choice | one option id | counted |
| `multi` | Checklist | array of option ids | counted |
| `whole` | Whole number | whole number | number, added up per day by default |
| `decimal` | Number with a fraction | number, 3 decimal places | number, averaged per day by default |
| `duration` | Length of time | minutes | number, added up per day by default |
| `time` | Time of day | minutes after midnight, 0–1439 | number on a circle, averaged per day |
| `text` | Note | text | listed |

## Decisions

- **The brief named four kinds (multiple choice, 1–10, whole number, fraction) and asked for more.** The six added each answer a question the four cannot: *Faces* (a feeling is easier to pick as a face than a number), *Yes or no* (did it happen), *Checklist* (several can be true at once, which multiple choice cannot record), *Length of time* and *Time of day* (typing "7.5" for seven and a half hours, or a bedtime as a number, is where people make mistakes), *Note* (context that explains an outlier later).
- **Names are everyday words.** Owner rule, see the [hub](../README.md). "Number with a fraction" uses the brief's own word instead of "decimal"; the key in code stays `decimal`. A test rejects computer words in names and examples.
- **Kinds are offered with the one-tap ones first** (`TYPE_ORDER`), because they are the fastest to log and the right default for most things.
- **The scale's range can be set when the field is created** (from 0 or 1, up to 3–10), with optional words for each end. "1–10" was the brief's example, but 0–10 and 1–5 are just as common, and end labels ("Barely there" … "Worst") remove doubt about which way the scale runs.

### Fields that are amounts are added up per day; fields that are levels are averaged

**Why.** Datapoints can be logged many times a day. Three glasses of water logged as 1, 1, 1 mean
3 for the day; three pain readings of 2, 4, 6 mean about 4. Averaging the water gives 1 every day
and adding the pain gives nonsense. So `whole` and `duration` default to "added up", `decimal` to
"averaged" (it is most often a measurement such as weight), and the person can switch any of the
three in the field dialog ("Several datapoints in one day are: Added up / Averaged"). Scales, faces
and clock times are always averaged: adding them never means anything.
**Constrains.** Everything downstream asks `addsUp(field)`: statistic tiles change wording
("Average day", "Total"), charts of added-up fields start at zero, and the 7-day chart shows daily
totals instead of single datapoints. See [../statistics/cards.md](../statistics/cards.md).

- **Clock times are averaged on a circle** (`circularMean` in `js/stats.js`). The plain average of 23:30 and 00:30 is noon, which is exactly wrong for bedtimes. `fieldPoints` then lays the values on one continuous stretch centred on the typical time, so charts and "earliest/latest" do not jump at midnight.
- **A decimal accepts a comma as the decimal mark.** Much of the world types "62,5", and the numeric keypad on those phones offers only a comma.
- **The stepper's − stops at zero, but a negative number can still be typed.** Counts are almost never negative, so the button should not overshoot; forbidding negatives outright would break temperatures.
- **A choice that was removed still validates and still has a label**, so old datapoints keep showing what was picked ([../data/data-model.md](../data/data-model.md)).

## Gotchas

- Adding a kind means: an entry in `TYPES` and `TYPE_ORDER`, a builder in `js/ui/inputs.js`, a decision in `buildCards` (`js/views/stat-cards.js`) about which cards it gets, and import handling in `sanitizeField`. The tests assert there are exactly ten; update that number deliberately.
- `formatStat` formats a computed number (an average); `formatValue` formats a stored value. A yes/no average is a share, shown as a percentage.

## Related

- [logging.md](logging.md) — the control each kind shows.
- [../statistics/cards.md](../statistics/cards.md) — which statistics each kind gets.
