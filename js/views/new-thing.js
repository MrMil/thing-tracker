// Creating a thing. The thing is a draft in memory until "Create" is pressed.

import { h } from '../dom.js';
import { newField, newOption } from '../field-types.js';
import { icon } from '../icons.js';
import { goBack, navigate } from '../router.js';
import * as store from '../store.js';
import { problemLine, toast } from '../ui/feedback.js';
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
  const problem = problemLine();
  // Says what is missing next to the button, and points at the part of the screen that needs it.
  const pointAt = (selector, message) => {
    problem.show(message);
    const part = page.querySelector(selector);
    part?.setAttribute('aria-invalid', 'true');
    part?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  };
  const create = async () => {
    const name = draft.name.trim();
    if (!name) {
      pointAt('.name-input', 'Give it a name first.');
      return;
    }
    if (!draft.fields.some((f) => !f.removed)) {
      pointAt('.fields-card', 'Add at least one field first, so there is something to fill in. Tap “Add a field”.');
      return;
    }
    // The button answers the press at once, so a slow save never looks like a dead button.
    createButton.disabled = true;
    createLabel.textContent = 'Creating…';
    try {
      const saved = await store.saveThing({ ...draft, name });
      draft = null;
      navigate(`thing/${saved.id}`, { replace: true });
      toast(`“${saved.name}” is ready. Tap Log to add the first datapoint.`);
    } catch (error) {
      createButton.disabled = false;
      createLabel.textContent = 'Create';
      problem.show(error?.message ? `It could not be created: ${error.message}` : 'It could not be created. Try once more.');
      console.error(error);
    }
  };
  const createLabel = h('span', 'Create');
  const createButton = h('button.btn.primary.big', { type: 'button', onclick: create }, icon('check', 20), createLabel);
  const page = h(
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
      problem.el,
      h('button.btn', { type: 'button', onclick: () => { draft = null; goBack(''); } }, 'Cancel'),
      createButton,
    ),
  );
  // Typing a name answers the complaint about the name. (Adding a field redraws the whole screen.)
  page.addEventListener('input', () => {
    problem.clear();
    page.querySelector('[aria-invalid]')?.removeAttribute('aria-invalid');
  });
  return page;
}
