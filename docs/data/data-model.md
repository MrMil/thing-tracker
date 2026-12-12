# Data model

Path: [docs](../README.md) › [data](README.md) › **data-model**
Parent: [README.md](README.md)
**Code:** `js/store.js` (`newThing`, `saveThing`, `saveEntry`), `js/field-types.js` (`newField`, `newOption`), `js/backup-format.js` (`sanitizeThing`, `sanitizeEntry`)
**Covers:** the shape of stored records and the reasons for it. Not how they are written to disk.

## What it does

```
thing  { id, name, emoji, color (1-8), fields: [field], favorites: [card key], createdAt, updatedAt }
field  { id, name, type, removed, ...settings for the type (min, max, lowLabel, highLabel, unit, daily, options) }
option { id, label, removed }                      (choices of a "choice" or "multi" field)
entry  { id, thingId, at, values: { [field id]: value }, createdAt, updatedAt }
```

`at` is when the datapoint is *for* (the person may back-date it); `createdAt`/`updatedAt` are when it was saved.
All times are epoch milliseconds. `favorites` holds statistic card keys ([../statistics/cards.md](../statistics/cards.md)).

## Decisions

- **A datapoint has a date and time, and a thing can have any number per day.** Owner decision ("Any time, many a day") over one-per-day. Statistics decide per field how to fold a day's datapoints together ([../tracking/field-types.md](../tracking/field-types.md)).
- **Values are keyed by field id, not by name or position.** Fields can be renamed, reordered, removed and brought back at any time (brief: "add fields to the thing or remove fields from a thing at every point in time"); ids keep old datapoints attached through all of that.
- **A removed field stays in `fields` with `removed: true`.** When removing a field the person is asked whether to keep or delete what was recorded (owner decision, changed mid-build: first "keep, can bring back", then "ask the user when they delete the field what they want to do with the data"). "Keep" is this flag: values stay in the datapoints, still show in History, and the field can be brought back. "Delete" removes the field object and strips its values (`deleteFieldForever` in `js/store.js`).
- **Choices work the same way: stored by id, removed by flag.** Renaming a choice then fixes every old datapoint for free, and a removed choice still has a label to show in history. A choice removed before it was ever saved is simply dropped (`fieldDialog` in `js/views/thing-editor.js`).
- **A field's type cannot change after creation.** Existing values would stop making sense (a "7" on a scale is not a duration). The editor says so and tells the person to remove the field and add a new one. A scale's range is likewise fixed at creation, because recorded values outside a narrowed range would fall off its charts; its end labels stay editable.
- **A datapoint with no values is not stored.** It carries no information and would inflate "how often you logged". The log screen refuses to save one; deleting a field for good deletes datapoints it leaves empty; `sanitizeEntry` drops them on import.
- **Lengths of time and clock times are stored as minutes** (a whole number), so they average and chart like any other number. Display converts back.
- **Ids are random UUIDs.** Two devices that both restore and extend the same backup, or that sync, must never mint the same id, or merging ([backup.md](backup.md)) would overwrite one datapoint with another.
- **`updatedAt` is stamped by the store on every save.** Merging a backup and syncing between devices both use it to decide which copy of a record is newer ([sync.md](sync.md)).

## Gotchas

- `store.saveThing`/`saveEntry` clone what they are given and replace the stored object. Never mutate an object obtained from `store.things()` or `store.entriesOf()`: memory would change without the disk.
- A thing's `fields` array includes removed fields. Filter with `!f.removed` for anything shown as current.

## Related

- [storage.md](storage.md) — how these records are written and protected.
- [../tracking/field-types.md](../tracking/field-types.md) — what `value` looks like for each kind of field.
