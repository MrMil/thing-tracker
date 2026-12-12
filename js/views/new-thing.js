// Creating a thing. The thing is a draft in memory until "Create" is pressed.

import { h } from '../dom.js';
import { newField, newOption } from '../field-types.js';
import { icon } from '../icons.js';
import { goBack, navigate } from '../router.js';
import * as store from '../store.js';
import { toast, toastError } from '../ui/feedback.js';
import { pageHeader } from '../ui/parts.js';
import { thingEditor } from './thing-editor.js';

const field = (type, name, extra = {}) => ({ type, name, ...extra });

/** Ready-made starting points. Deliberately varied: this app tracks any thing, not one kind of thing. */
export const TEMPLATES = [
  { name: 'Mood', emoji: '😊', color: 4, fields: [field('faces', 'Mood'), field('text', 'Note')] },
  { name: 'Sleep', emoji: '😴', color: 7, fields: [field('duration', 'Time asleep'), field('scale', 'Quality', { lowLabel: 'Terrible', highLabel: 'Great' })] },
  { name: 'Exercise', emoji: '🏃', color: 6, fields: [field('choice', 'Kind', { options: ['Walk', 'Run', 'Bike', 'Gym', 'Other'] }), field('duration', 'How long')] },
  { name: 'Pain', emoji: '🤕', color: 8, fields: [field('scale', 'Level', { lowLabel: 'Barely there', highLabel: 'Worst' }), field('multi', 'Where', { options: ['Head', 'Neck', 'Back', 'Stomach', 'Joints'] })] },
  { name: 'Water', emoji: '💧', color: 1, fields: [field('whole', 'Glasses', { unit: 'glasses' })] },
  { name: 'Reading', emoji: '📚', color: 3, fields: [field('whole', 'Pages', { unit: 'pages' })] },
  { name: 'Weight', emoji: '⚖️', color: 5, fields: [field('decimal', 'Weight', { unit: 'kg' })] },
  { name: 'Coffee', emoji: '☕', color: 2, fields: [field('whole', 'Cups', { unit: 'cups' })] },
];

let draft = null;

/** Begins a new draft, blank or from a template. */
export function startDraft(template) {
  draft = store.newThing();
  // Spread new things across the colours so the home screen is easy to scan.
  draft.color = (store.things().length % 8) + 1;
  if (!template) return;
  draft.name = template.name;
  draft.emoji = template.emoji;
  draft.color = template.color;
  draft.fields = template.fields.map(({ type, name, options, ...extra }) => ({
    ...newField(type),
    name,
    ...extra,
    ...(options ? { options: options.map(newOption) } : {}),
  }));
}

export function newThingView(params, rerender) {
  if (!draft) startDraft(null);
  const create = async () => {
    const name = draft.name.trim();
    if (!name) {
      toast('Give it a name first.');
      return;
    }
    if (!draft.fields.some((f) => !f.removed)) {
      toast('Add at least one field, so there is something to fill in.');
      return;
    }
    try {
      const saved = await store.saveThing({ ...draft, name });
      draft = null;
      navigate(`thing/${saved.id}`, { replace: true });
      toast(`“${saved.name}” is ready. Tap Log to add the first datapoint.`);
    } catch (error) {
      toastError(error);
    }
  };
  return h(
    'div.page',
    { dataset: { color: draft.color } },
    pageHeader({ title: 'New thing' }),
    thingEditor(draft, {
      liveName: true,
      save: (next) => {
        // The name box writes straight into the draft; keep whatever was typed since this copy was made.
        draft = { ...next, name: draft.name };
        rerender();
      },
    }),
    h(
      'div.save-bar',
      h('button.btn', { type: 'button', onclick: () => { draft = null; goBack(''); } }, 'Cancel'),
      h('button.btn.primary.big', { type: 'button', onclick: create }, icon('check', 20), 'Create'),
    ),
  );
}
