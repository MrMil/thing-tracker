# Logging a datapoint

Path: [docs](../README.md) › [tracking](README.md) › **logging**
Parent: [README.md](README.md)
**Code:** `js/views/entry.js`, `js/ui/inputs.js`, `js/views/home.js`, `js/views/thing.js` (`historyTab`)
**Covers:** the log screen (new and edit), the home screen cards that lead to it, and History.

## What it does

Home lists every thing as a card with a Log button. Log opens a full page with one block per field,
a "Now" line that can be changed to an earlier date and time, and a Save button pinned to the
bottom. Saving returns to where the person came from and shows "Saved" with Undo. History lists a
thing's datapoints by day; tapping one opens the same page in edit mode, with Delete.

## Decisions

- **Three taps to log: Log, the value, Save.** A single tap from the home card was considered and rejected: a stray touch while scrolling would record a wrong datapoint, and there would be nowhere to set the time or fill a second field. An explicit Save is predictable; Undo covers the slip that remains.
- **The log screen is a page, not a pop-up.** The phone's Back button then does the obvious thing, there is room for large controls, and the keyboard cannot cover a dialog's buttons.
- **No field is required and nothing is pre-filled.** Someone logging pain does not always know "where". Pre-filling the last value would make a careless Save record a number nobody chose, which poisons the statistics. Save is dimmed, and explains itself in a line beside the button ([../app-shell/README.md](../app-shell/README.md)), until at least one field has a value.
- **The time defaults to "now" and is read at the moment of saving**, not when the screen opened, so a form left open for ten minutes is not ten minutes off. "Change" reveals a date-and-time picker for logging something after the fact.
- **A future time is refused.** A datapoint in the future is always a mistake, and it would stretch every chart's axis past today.
- **Each control is built for a thumb** (`js/ui/inputs.js`): a 1–10 scale is a row of buttons 56px tall, never a slider (sliders are imprecise and need a drag); faces, yes/no and choices are buttons; a whole number has − and + beside the box. Tapping a selected button again clears it, because there is no other way to un-answer a one-tap field.
- **Selected controls use the app's violet, not the thing's colour.** Four of the eight thing colours are too light to carry white text legibly; one fixed colour keeps every selected state readable. See [../app-shell/look-and-feel.md](../app-shell/look-and-feel.md).
- **Numbers are typed into text boxes with a numeric keypad** (`inputmode`), not `type="number"`: number inputs change value on scroll, reject a comma decimal in some locales, and report an empty string for invalid text so the mistake cannot be flagged.
- **Editing keeps values of removed fields.** The edit form shows only current fields, but the datapoint's other values ride along untouched, so "remove but keep what is recorded" is not undone by a later edit.
- **Deleting a datapoint asks first and then offers Undo.** Deleting is rare and permanent in effect; the two steps cost little. See [../data/storage.md](../data/storage.md) for why it makes no safety copy.
- **The home card shows the last datapoint and a 30-day trend line** of the field behind the thing's first favorite card, else its first number field. It gives the list a reason to be looked at, and reflects what the person said they care about.
- **History shows 100 datapoints at a time**, with a button for older ones. A thing logged several times a day for years would otherwise build thousands of rows on every visit.

## Gotchas

- The log screen is registered with `form: true` in `js/main.js`, so it is not redrawn when data changes underneath it. It reads the thing's fields once, when opened.
- Undo for a new datapoint deletes it; Undo for an edit saves the previous version back. Both go through the store, so they survive leaving the screen.

## Related

- [field-types.md](field-types.md) — what each control stores.
- [../app-shell/screens-and-navigation.md](../app-shell/screens-and-navigation.md) — how "return to where the person came from" works.
