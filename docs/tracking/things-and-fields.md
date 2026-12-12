# Things and fields

Path: [docs](../README.md) › [tracking](README.md) › **things-and-fields**
Parent: [README.md](README.md)
**Code:** `js/views/thing-editor.js`, `js/views/new-thing.js`, `js/views/thing.js` (`setupTab`), `js/store.js` (`deleteThing`, `deleteFieldForever`)
**Covers:** creating a thing, changing its name, picture, colour and fields, and removing or deleting fields and things.

## What it does

One editor (`thingEditor`) serves two situations. For a new thing it edits a draft held in memory
that is saved once, on Create. For an existing thing (the Setup tab) every change is saved
immediately. Fields are added and edited in a dialog (`fieldDialog`).

## Decisions

- **Existing things save every change at once; new things save on Create.** In Setup there is no moment that means "I am done", and a forgotten Save button would lose work. A new thing, though, must not appear on the home screen half-made, so it stays a draft until it has a name and at least one field.
- **A thing must have at least one field to be created.** A thing with nothing to fill in cannot be logged; refusing it at creation is kinder than an empty log screen later.
- **Examples are offered, but a blank start is the main button.** The examples (`TEMPLATES`) get someone logging in under a minute and show what fields are for. They are editable drafts, not presets. They are deliberately varied; see "tracks things, never symptoms" in the [hub](../README.md).

### Removing a field asks what to do with what was recorded

**Why.** Owner decision, made in two steps on 2026-12-12: first "keep, can bring back", then "ask
the user when they delete the field what they want to do with the data". Both outcomes are
legitimate: a field that stopped being useful should leave the form without taking history with it,
and a field added by mistake should be able to go completely.
**How.** The dialog offers "Keep what is recorded" (the field gets `removed: true`, moves to a
"Removed fields" list, and can be brought back or deleted later) and "Delete what is recorded"
(`store.deleteFieldForever`, which takes a safety copy first). If nothing was ever recorded for the
field the question is pointless, so it is a plain confirmation.
**Constrains.** Anything listing a thing's current fields must filter on `!f.removed`. Statistics
ignore removed fields; History still shows their values.

- **Deleting a thing takes its datapoints with it, after a confirmation that states how many, and always leaves a safety copy.** See [../data/storage.md](../data/storage.md).
- **A field's kind is chosen once.** Reason and consequences in [../data/data-model.md](../data/data-model.md). The dialog shows the kind as text when editing and explains why it cannot change.
- **Fields are reordered with up and down buttons, not drag and drop.** Drag and drop needs a library or a lot of touch-handling code to work on phones, and fields are reordered rarely.
- **The picture is one of forty emoji, or none.** Emoji need no image files, look right on every device, and a short curated grid is faster than a system emoji keyboard. With none, the badge shows the thing's first letter.
- **Eight colours, the chart palette's eight.** A thing's colour is the colour of its charts, and the palette has exactly eight validated slots ([../statistics/charts.md](../statistics/charts.md)). New things step through them so neighbours on the home screen differ.
- **The name box of an existing thing saves when focus leaves it**, not per keystroke: each save redraws the screen, which would steal focus mid-word. An empty name is refused and the old one restored.

## Gotchas

- `thingEditor` never mutates the thing it is given, with one exception: `liveName` (new-thing draft) writes each keystroke into the draft so that nothing typed is lost when another control triggers a redraw.
- In `fieldDialog`, choosing a different kind rebuilds the field from that kind's defaults, keeping only its id and name.

## Related

- [field-types.md](field-types.md) — the kinds offered in the dialog.
- [../data/data-model.md](../data/data-model.md) — the `removed` flag and why ids, not names, tie values to fields.
