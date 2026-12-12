// Logging a datapoint, and editing one. This is the screen people use every day,
// so it is a full page (room for big controls, and the phone's Back button just works).

import { formatDayTime, fromLocalInput, toLocalInput } from '../dates.js';
import { h } from '../dom.js';
import { typeLabel } from '../field-types.js';
import { icon } from '../icons.js';
import { goBack, navigate } from '../router.js';
import * as store from '../store.js';
import { confirmDialog, problemLine, toast, toastError } from '../ui/feedback.js';
import { fieldInput } from '../ui/inputs.js';
import { emptyState, pageHeader, thingBadge } from '../ui/parts.js';

export function entryView({ thingId, entryId }) {
  const existing = entryId ? store.entry(entryId) : null;
  const thing = store.thing(existing ? existing.thingId : thingId);
  if (!thing || (entryId && !existing)) {
    return h('div.page', pageHeader({ title: 'Not found' }), emptyState({ title: 'That is no longer here', text: 'It may have been deleted.' }));
  }
  const backTo = `thing/${thing.id}`;
  const fields = thing.fields.filter((f) => !f.removed);
  // Values of removed fields ride along untouched when an old datapoint is edited.
  const values = { ...(existing?.values ?? {}) };
  let at = existing?.at ?? null; // null means "now, at the moment Save is pressed"

  const saveButton = h('button.btn.primary.big', { type: 'button' }, existing ? 'Save changes' : 'Save');
  const hasAnything = () => fields.some((f) => values[f.id] !== undefined);
  const problem = problemLine();
  const refreshSave = () => {
    saveButton.classList.toggle('waiting', !hasAnything());
    problem.clear();
  };

  // ----- when -----
  const whenLabel = h('span');
  const whenInput = h('input.when-input', { type: 'datetime-local', 'aria-label': 'Date and time', max: toLocalInput(Date.now() + 60000) });
  const whenChange = h('button.link-btn', { type: 'button' }, 'Change');
  const renderWhen = () => {
    whenLabel.textContent = at === null ? 'Now' : formatDayTime(at);
  };
  whenInput.hidden = true;
  whenChange.addEventListener('click', () => {
    whenInput.hidden = false;
    whenInput.value = toLocalInput(at ?? Date.now());
    whenChange.hidden = true;
    whenInput.focus();
  });
  whenInput.addEventListener('input', () => {
    const picked = fromLocalInput(whenInput.value);
    if (picked !== null) {
      at = picked;
      renderWhen();
    }
  });
  renderWhen();

  // ----- save / delete -----
  async function save() {
    problem.clear();
    if (!hasAnything()) {
      problem.show('Fill in at least one field first.');
      return;
    }
    const when = at ?? Date.now();
    if (when > Date.now() + 60000) {
      problem.show('That time is in the future. Pick now or earlier.');
      return;
    }
    saveButton.disabled = true;
    try {
      const isFirstEver = store.allEntries().length === 0;
      const saved = await store.saveEntry({ ...(existing ?? {}), thingId: thing.id, at: when, values });
      // The first real datapoint is the moment there is something worth protecting.
      if (isFirstEver) store.askForProtection();
      goBack(backTo);
      toast(existing ? 'Changes saved' : `Saved to ${thing.name}`, {
        action: 'Undo',
        onAction: () => (existing ? store.saveEntry(existing) : store.deleteEntry(saved.id)).catch(toastError),
      });
    } catch (error) {
      saveButton.disabled = false;
      problem.show(error?.message ? `It could not be saved: ${error.message}` : 'It could not be saved. Try once more.');
      console.error(error);
    }
  }
  saveButton.addEventListener('click', save);

  async function remove() {
    const ok = await confirmDialog({
      title: 'Delete this datapoint?',
      message: `The datapoint from ${formatDayTime(existing.at)} will be deleted.`,
      confirm: 'Delete',
      danger: true,
    });
    if (!ok) return;
    try {
      const removed = await store.deleteEntry(existing.id);
      goBack(backTo);
      toast('Datapoint deleted', { action: 'Undo', onAction: () => store.saveEntry(removed).catch(toastError) });
    } catch (error) {
      toastError(error);
    }
  }

  const fieldBlocks = fields.map((field) =>
    h(
      'section.field-block',
      h('div.field-title', h('h2', field.name), fields.length > 1 ? null : h('span.muted.small', typeLabel(field.type))),
      fieldInput(field, values[field.id], (value) => {
        if (value === undefined) delete values[field.id];
        else values[field.id] = value;
        refreshSave();
      }),
    ),
  );
  refreshSave();

  return h(
    'div.page.entry-page',
    { dataset: { color: thing.color } },
    pageHeader({ title: existing ? `Edit ${thing.name}` : thing.name, backTo, badge: thingBadge(thing) }),
    h('div.when-row', icon('clock', 18), whenLabel, whenChange, whenInput),
    fields.length
      ? fieldBlocks
      : emptyState({
          title: 'Nothing to fill in yet',
          text: 'This thing has no fields. Add one and it will show up here.',
          action: h('button.btn.primary', { type: 'button', onclick: () => navigate(`thing/${thing.id}/setup`) }, 'Add a field'),
        }),
    fields.length
      ? h(
          'div.save-bar',
          problem.el,
          existing ? h('button.btn.danger-quiet', { type: 'button', onclick: remove }, icon('trash-2', 18), 'Delete') : null,
          saveButton,
        )
      : null,
  );
}
