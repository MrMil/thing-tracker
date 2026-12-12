# Statistics

Path: [docs](../README.md) › **statistics**
Parent: [../README.md](../README.md)

**Covers:** everything the app computes and draws from datapoints: the statistic cards on a thing's page, the charts, and the Patterns page that compares two fields.
**Code:** `js/stats.js`, `js/charts.js`, `js/views/stat-cards.js`, `js/views/patterns.js`, `js/views/thing.js` (`statsTab`, `rangePicker`)

## Design

### Decisions

- **The point of the statistics is to let a pattern show itself.** The first user's words: "see if a pattern emerges". Owner decision on scope: "All of it. whatever tracking you can think of". So each field gets every view that could reveal a regularity (over time, by weekday, by time of day, how values are spread), and two fields can be compared.
- **Statistics describe; they never judge.** The app cannot know whether higher is better (mood) or worse (pain), and it tracks arbitrary things. Changes are worded "higher"/"lower" with a neutral ▲/▼, never coloured green or red, and never called good or bad.
- **Computation is separated from drawing.** `js/stats.js` is pure arithmetic over arrays (tested in `tests/stats.test.js`); `js/charts.js` draws what it is given; the cards in `js/views/` join them. A wrong number is the worst bug this app can have, and this split is what makes the numbers testable.
- **One period picker scopes everything under it** (`rangePicker`): 7 days, 30 days, 90 days, 1 year, All. It is one row above the cards, never per card, so every number on the page describes the same stretch of time. The choice is remembered (`js/prefs.js`) and shared with the Patterns page, because someone comparing fields is usually still thinking about the period they were just looking at.
- **A period is whole days ending today**, in the device's time zone (`rangeBounds`). Rolling 24-hour windows would cut the first day in half and make daily figures at the edge wrong.

## Contents

### Pages

- [`cards.md`](cards.md) — which statistics each kind of field gets, the figures on them, and favorites.
- [`charts.md`](charts.md) — the four chart forms, colour, axes, reading values by pointer and keyboard.
- [`patterns.md`](patterns.md) — comparing two fields: the plain-words verdict, same day or the day after.

## Related

- [../tracking/field-types.md](../tracking/field-types.md) — "added up" versus "averaged", which changes what nearly every statistic means.
- [../testing.md](../testing.md) — what in this area is covered by tests.
