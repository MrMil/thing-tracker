# Statistic cards

Path: [docs](../README.md) › [statistics](README.md) › **cards**
Parent: [README.md](README.md)
**Code:** `js/views/stat-cards.js`, `js/views/thing.js` (`statsTab`), `js/stats.js`
**Covers:** the cards on a thing's Statistics tab: which exist for which kind of field, the figures on them, favorites, the table view.

## What it does

`buildCards` returns the cards for a thing, grouped by field, plus one group about logging itself.
Each card has a stable key, a title, a subtitle saying what is plotted, a body, and usually a table
of the same numbers.

| Field kind | Cards (key suffix) |
|---|---|
| scale, faces | over time (`overtime`), how often each value came up (`spread`), by weekday (`weekday`), by time of day (`daypart`) |
| whole, decimal, length of time | over time, by weekday, by time of day |
| time of day | over time, by weekday |
| yes or no | yes and no with streaks (`counts`), share of yes over time, by weekday, by time of day |
| multiple choice, checklist | how often each was picked (`counts`) |
| note | latest notes (`notes`) |
| the thing itself | how often you logged (`thing:activity`) |

## Decisions

### Favorites

**Why.** Owner decision: "the user can pick a favorite for a thing and it's at the top of the
tracking page for that thing". With everything computed for every field, the page is long; the star
is how a person says which card is theirs.
**How.** A thing stores `favorites`, a list of card keys. Starred cards are drawn first under
"Favorites" in the order they were starred, and are not repeated in their field's group. Any number
can be starred. The home card's trend line follows the first favorite ([../tracking/logging.md](../tracking/logging.md)).
**Constrains.** A card key is `<field id>:<kind>` (or `thing:<kind>`) and must stay stable:
renaming or reordering fields must not unstar anything, which is why keys use ids. Deleting a field
for good removes its keys (`deleteFieldForever`). A key whose card no longer exists is skipped.

- **The over-time card leads with four figures, then the change, then the chart.** Average, lowest, highest and most recent answer the questions asked first; the chart is for looking. For added-up fields the figures are per day ("Average day", "Lowest day", "Highest day") plus "Total", because the average of single datapoints is meaningless there ([../tracking/field-types.md](../tracking/field-types.md)). For clock times the words are "Usual time", "Earliest", "Latest".
- **"Change" compares the period's average with the equally long period just before it** (`previousRange`). It is omitted for "All", which has no before. When the earlier period is empty the card says so instead of showing a change from nothing.
- **How fine the over-time chart is depends on the period.** Up to 7 days: every datapoint (for averaged fields). Up to about three months: one point per day. Up to two years: per week. Beyond: per month. A year of daily points is a hairball; a week of weekly points is one dot. The subtitle always says which ("Each day's average"), so the reader knows what a point is.
- **Yes/no over time is grouped by week once the period passes 14 days.** A day's share of yes is 0% or 100%, which draws as a zigzag; a week's share is a number worth reading.
- **Weekday columns follow the device's first day of the week** (`firstDayOfWeek`: Sunday in some regions, Monday in others). A week chart that starts on the wrong day reads as broken to the person looking at it.
- **Time of day is four parts**: morning 5–12, afternoon 12–17, evening 17–22, night 22–5. Coarse on purpose: with a few datapoints a day, hourly columns would be mostly empty. Not offered for clock-time fields, where "time of day by time of day" means nothing.
- **Streaks use all of history, not the chosen period.** "Days in a row now" is about today, and "longest run" is a record; cutting them at the period's edge would make both wrong. The tiles say "all time". A current run may end yesterday: it is not broken until today is over.
- **Checklist percentages are out of the datapoints that answered the field**, so they can sum past 100; the card says so.
- **Removed fields get no cards.** They are out of the person's way by their own choice; their values remain in History.
- **Every chart can be switched to a table of the same numbers.** Four of the eight colours are too light to meet 3:1 contrast on white (see [charts.md](charts.md)); the table is the fully readable twin, and it is also the only way to copy numbers out.
- **A card with nothing in the period still appears, saying so.** Cards that come and go with the period would shift the page and break starred positions.

## Gotchas

- Cards receive all of a thing's datapoints and cut to the period themselves, because the change line and streaks look outside it. Do not pre-filter in `statsTab`.
- `fieldPoints` centres clock times on their typical time using the points it is given. The change line wraps the difference of two such averages back into ±12 hours.

## Related

- [charts.md](charts.md) — how the bodies of these cards are drawn, and when bars are allowed.
- [patterns.md](patterns.md) — the comparison of two fields, which reuses `renderCard` and `axisOptions`.
