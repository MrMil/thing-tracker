# Tracking

Path: [docs](../README.md) › **tracking**
Parent: [../README.md](../README.md)

**Covers:** defining what to track (things and their fields), the kinds of field, and logging a datapoint.
**Code:** `js/views/home.js`, `js/views/new-thing.js`, `js/views/thing-editor.js`, `js/views/entry.js`, `js/views/thing.js` (History and Setup tabs), `js/ui/inputs.js`, `js/field-types.js`

## Design

### Decisions

- **Logging is the feature everything else yields to.** The brief: adding a datapoint "is the main feature the users will be using so this needs to be the most intuitive". Whenever setup convenience and logging speed pull apart, logging wins: the home screen is a list of Log buttons, the log screen has no required fields, and every field kind that can be answered with one tap is.
- **One thing is logged at a time.** Owner decision ("Pick a thing, fill its form") over a single check-in page for all things, and over offering both. The home screen lists things, each with its own Log button.
- **A field kind is defined in exactly one place**, `js/field-types.js` (name, example, validation, formatting), with its input control in `js/ui/inputs.js`. Screens ask these two files and never switch on a type themselves except to choose statistics. Adding a kind should not mean hunting through screens.

## Contents

### Pages

- [`logging.md`](logging.md) — the log screen, editing and deleting a datapoint, the home screen that leads to it.
- [`things-and-fields.md`](things-and-fields.md) — creating a thing, editing its fields, removing and deleting fields and things.
- [`field-types.md`](field-types.md) — the ten kinds of field, their names, and how each folds a day's datapoints.

## Related

- [../data/data-model.md](../data/data-model.md) — the records these screens create.
- [../statistics/cards.md](../statistics/cards.md) — what becomes of the datapoints once logged.
