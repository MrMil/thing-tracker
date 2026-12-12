# Patterns (comparing two fields)

Path: [docs](../README.md) › [statistics](README.md) › **patterns**
Parent: [README.md](README.md)
**Code:** `js/views/patterns.js`, `js/stats.js` (`pairByDay`, `pearson`, `describeLink`)
**Covers:** the Patterns tab: choosing two fields, the verdict in words, the two stacked charts and the scatter.

## What it does

The person picks two fields (from the same thing or different things), a period, and "the same day"
or "the day after". Each field is reduced to one value per day; days where both have a value are
paired; the page states in a sentence whether the two rise and fall together, then shows both over
time and a dot per day.

## Decisions

- **It exists because of the first user's stated goal**: track mood and pain "and see if a pattern emerges". A pattern between two things is the one a person cannot see by looking at each chart alone. Owner confirmed scope with "All of it".
- **The answer is a sentence, with the number second.** "On days when Pain: Level was higher, Mood tended to be lower" is what the person wants to know; a correlation coefficient means nothing to most people. The strength is given afterwards as "0.75 on a scale from 0 (none) to 1 (perfect)".
- **Any field that can sit on a number line can be compared** (`isComparable`): all number kinds, plus yes/no counted as 1 and 0. Choices and notes cannot, and are not offered.
- **Fields are compared by day**, using each field's own daily value (total or average, per [../tracking/field-types.md](../tracking/field-types.md)). Datapoints of two things are never logged at the same instant, so the day is the smallest unit on which they can meet.
- **"The day after" pairs the first field with the second field on the following day.** Many real patterns are delayed: a short night shows in the next day's mood. One day of lag is offered and no more; each extra option is another chance to find a link by coincidence.

### Words are withheld until there are 7 paired days, and the thresholds are fixed

**Why.** With three or four days almost any two fields correlate strongly by chance, and the page
would announce patterns that are noise. Below `MIN_PAIRS` (7) it says how many days it has and how
many it needs. Above it, strength is the size of Pearson's r: under 0.2 "no clear link", under 0.4
"slight", under 0.7 "moderate", otherwise "strong". These are conventional rough bands, chosen so
that "strong" is rare and means something.
**Rejected.** Significance testing (p-values): more correct in a statistics course, unreadable
here, and seven days is too few for it to add much.
**Constrains.** Every verdict ends with "A link does not prove that one causes the other". Keep it:
this page will be read by someone looking for causes.

- **The two series are drawn one above the other on a shared time axis, never overlaid.** They usually have different scales (1–10 against hours); see "never two scales on one chart" in [charts.md](charts.md).
- **The scatter is drawn in neutral grey, not either thing's colour**, because a dot belongs to both fields equally.
- **The scatter appears from 3 paired days**, earlier than the verdict: seeing a few dots is harmless, and it shows the person the page is working while they collect more.
- **The selection and the lag are remembered** (`js/prefs.js`), so returning to Patterns shows the comparison last looked at. If a remembered field no longer exists, the first two available are used.
- **With fewer than two comparable fields the page explains what it needs** instead of showing empty pickers.

## Gotchas

- `pearson` returns null when one side never changes (no variance); `describeLink` reports that as `flat`, not as "no link".
- For "the day after", the last day of the period has no partner inside it and is simply unpaired.

## Related

- [cards.md](cards.md) — single-field statistics; `renderCard` and `axisOptions` are shared with this page.
- [charts.md](charts.md) — `lineChart` and `scatterChart`.
