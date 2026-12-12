// Setting up a thing: its name, look and fields. Used both for a brand-new thing
// (a draft that is saved once) and for an existing one (every change saves straight away).

import { COLOR_COUNT } from '../backup-format.js';
import { h } from '../dom.js';
import { TYPE_ORDER, canAddUp, hasOptions, newField, newOption, typeExample, typeLabel } from '../field-types.js';
import { icon } from '../icons.js';
import { chooseDialog, confirmDialog, modal, toast } from '../ui/feedback.js';
import { plural } from '../ui/parts.js';

export const EMOJIS = [
  '😊', '😴', '💪', '🏃', '🚶', '🧘', '💧', '☕', '🍎', '🍽️',
  '💊', '🩺', '❤️', '🧠', '🤕', '🌡️', '⚖️', '📚', '✍️', '🎵',
  '🎨', '💼', '💰', '🧹', '🌱', '🐶', '🐱', '🚗', '📱', '🎮',
  '🛏️', '🌙', '☀️', '⭐', '🎯', '📌', '🙏', '🚭', '🍺', '🦷',
];

const COLOR_NAMES = ['Blue', 'Orange', 'Aqua', 'Yellow', 'Pink', 'Green', 'Violet', 'Red'];

function describeField(field) {
  const bits = [typeLabel(field.type)];
  if (field.type === 'scale') bits[0] = `Scale from ${field.min} to ${field.max}`;
  if (field.unit) bits.push(`in ${field.unit}`);
  if (hasOptions(field)) bits.push(field.options.filter((o) => !o.removed).map((o) => o.label).join(', '));
  if (canAddUp(field)) bits.push(field.daily === 'sum' ? 'added up per day' : 'averaged per day');
  return bits.filter(Boolean).join(' · ');
}

// ---------- the field dialog ----------

function optionsEditor(field) {
  const rows = h('div.option-rows');
  const addRow = (option, focus = false) => {
    const input = h('input.text', { type: 'text', value: option.label, maxlength: 60, placeholder: 'A choice', 'aria-label': 'Choice' });
    input.addEventListener('input', () => (option.label = input.value));
    const row = h(
      'div.option-row',
      input,
      h(
        'button.icon-btn',
        {
          type: 'button',
          'aria-label': 'Remove this choice',
          onclick: () => {
            option.removed = true;
            row.remove();
          },
        },
        icon('x', 18),
      ),
    );
    rows.appendChild(row);
    if (focus) input.focus();
  };
  field.options.filter((o) => !o.removed).forEach((o) => addRow(o));
  if (!field.options.some((o) => !o.removed)) {
    for (let i = 0; i < 2; i++) {
      const option = newOption('');
      field.options.push(option);
      addRow(option);
    }
  }
  return h(
    'div.form-row',
    h('span.label', 'Choices'),
    rows,
    h(
      'button.btn.small',
      {
        type: 'button',
        onclick: () => {
          const option = newOption('');
          field.options.push(option);
          addRow(option, true);
        },
      },
      icon('plus', 16),
      'Add a choice',
    ),
  );
}

function segmented(label, items, value, onPick) {
  const buttons = items.map((item) =>
    h(
      'button.seg',
      {
        type: 'button',
        'aria-pressed': String(item.value === value),
        onclick: () => {
          buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(items[i].value === item.value)));
          onPick(item.value);
        },
      },
      item.label,
    ),
  );
  return h('div.form-row', h('span.label', label), h('div.segmented', buttons));
}

function typeOptions(field, isNew) {
  const parts = [];
  const textRow = (label, key, placeholder, max = 30) => {
    const input = h('input.text', { type: 'text', value: field[key] ?? '', maxlength: max, placeholder });
    input.addEventListener('input', () => (field[key] = input.value.trim()));
    return h('label.form-row', h('span.label', label), input);
  };
  if (field.type === 'scale') {
    if (isNew) {
      const select = (key, choices) => {
        const el = h('select.select', { 'aria-label': key === 'min' ? 'Lowest number' : 'Highest number' }, choices.map((n) => h('option', { value: n, selected: n === field[key] }, String(n))));
        el.addEventListener('change', () => (field[key] = Number(el.value)));
        return el;
      };
      parts.push(h('div.form-row', h('span.label', 'Numbers go'), h('div.inline', 'from', select('min', [0, 1]), 'to', select('max', [3, 4, 5, 6, 7, 8, 9, 10]))));
    }
    parts.push(textRow('What the lowest number means (optional)', 'lowLabel', 'e.g. None'));
    parts.push(textRow('What the highest number means (optional)', 'highLabel', 'e.g. A lot'));
  }
  if (field.type === 'whole' || field.type === 'decimal') parts.push(textRow('Measured in (optional)', 'unit', 'e.g. cups, km, kg', 20));
  if (canAddUp(field)) {
    parts.push(
      segmented(
        'Several datapoints in one day are',
        [
          { value: 'sum', label: 'Added up' },
          { value: 'mean', label: 'Averaged' },
        ],
        field.daily,
        (v) => (field.daily = v),
      ),
    );
  }
  if (hasOptions(field)) parts.push(optionsEditor(field));
  return parts;
}

/** Add or edit one field. Resolves the finished field, or null when cancelled. */
export function fieldDialog(original) {
  const isNew = !original;
  let field = isNew ? newField('scale') : structuredClone(original);
  return modal((close) => {
    const name = h('input.text', { type: 'text', value: field.name, maxlength: 80, placeholder: 'e.g. Level, Hours, How it went' });
    name.addEventListener('input', () => {
      field.name = name.value;
      name.removeAttribute('aria-invalid');
      error.hidden = true;
    });
    const options = h('div.type-options', typeOptions(field, isNew));
    const error = h('p.form-error.problem-line', { role: 'alert', hidden: true });

    const typeCards = TYPE_ORDER.map((type) =>
      h(
        'button.type-card',
        {
          type: 'button',
          'aria-pressed': String(type === field.type),
          onclick: () => {
            field = { ...newField(type), id: field.id, name: field.name };
            typeCards.forEach((card, i) => card.setAttribute('aria-pressed', String(TYPE_ORDER[i] === type)));
            options.replaceChildren(...typeOptions(field, isNew));
          },
        },
        h('strong', typeLabel(type)),
        h('span', typeExample(type)),
      ),
    );

    const submit = () => {
      const result = structuredClone(field);
      result.name = result.name.trim();
      let problem = '';
      if (!result.name) problem = 'Give the field a name.';
      if (hasOptions(result)) {
        result.options = result.options
          .map((o) => ({ ...o, label: o.label.trim() }))
          // A blank choice, or one removed before it was ever saved, simply goes. A saved one is kept, hidden, for old datapoints.
          .filter((o) => o.label && (!o.removed || original?.options?.some((old) => old.id === o.id)));
        const live = result.options.filter((o) => !o.removed).length;
        if (!problem && live < (result.type === 'choice' ? 2 : 1)) problem = result.type === 'choice' ? 'Add at least two choices.' : 'Add at least one choice.';
      }
      if (result.type === 'scale' && result.max <= result.min) problem = 'The highest number must be above the lowest.';
      if (problem) {
        error.textContent = problem;
        error.hidden = false;
        if (!result.name) {
          name.setAttribute('aria-invalid', 'true');
          name.scrollIntoView({ block: 'center', behavior: 'smooth' });
        }
        return;
      }
      close(result);
    };

    return {
      title: isNew ? 'Add a field' : 'Edit field',
      body: [
        h('label.form-row', h('span.label', 'What is it called?'), name),
        isNew
          ? h('div.form-row', h('span.label', 'What kind of answer?'), h('div.type-grid', typeCards))
          : h('p.muted', `Kind of answer: ${typeLabel(field.type)}. This cannot change once a field exists, because what is already recorded would stop making sense. To switch, remove this field and add a new one.`),
        options,
      ],
      // The problem is shown beside the buttons, which never scroll out of view; the list above can.
      actions: [
        error,
        h('button.btn', { type: 'button', onclick: () => close(null) }, 'Cancel'),
        h('button.btn.primary', { type: 'button', onclick: submit }, isNew ? 'Add field' : 'Save'),
      ],
    };
  });
}

function emojiDialog(currentEmoji) {
  return modal((close) => ({
    title: 'Pick a picture',
    body: h(
      'div.emoji-grid',
      h('button.emoji-btn.none', { type: 'button', 'aria-pressed': String(!currentEmoji), onclick: () => close('') }, 'None'),
      EMOJIS.map((e) => h('button.emoji-btn', { type: 'button', 'aria-pressed': String(e === currentEmoji), onclick: () => close(e) }, e)),
    ),
  }));
}

// ---------- the editor ----------

/**
 * thing: the thing as it stands. save(next): persist the changed copy (the caller re-renders).
 * countValues(fieldId): how many recorded values a field has (0 for a new thing).
 * deleteField(fieldId): delete a field and its recorded values for good.
 */
export function thingEditor(thing, { save, countValues = () => 0, deleteField = null, liveName = false }) {
  const update = (changes) => save({ ...structuredClone(thing), ...changes });
  const live = thing.fields.filter((f) => !f.removed);
  const removed = thing.fields.filter((f) => f.removed);

  const name = h('input.text.name-input', { type: 'text', value: thing.name, maxlength: 80, placeholder: 'e.g. Mood, Sleep, Reading', 'aria-label': 'Name' });
  // A draft keeps up with every keystroke; a saved thing is written once typing is finished.
  if (liveName) name.addEventListener('input', () => (thing.name = name.value));
  else {
    name.addEventListener('change', () => {
      const value = name.value.trim();
      if (!value) {
        name.value = thing.name;
        toast('A thing needs a name.');
      } else if (value !== thing.name) update({ name: value });
    });
  }

  const emojiButton = h(
    'button.badge.big.as-button',
    {
      type: 'button',
      dataset: { color: thing.color },
      'aria-label': 'Change picture',
      onclick: async () => {
        const picked = await emojiDialog(thing.emoji);
        if (picked !== null && picked !== thing.emoji) update({ emoji: picked });
      },
    },
    thing.emoji || icon('plus', 20),
  );

  const swatches = h(
    'div.swatches',
    { role: 'group', 'aria-label': 'Color' },
    Array.from({ length: COLOR_COUNT }, (_, i) =>
      h('button.swatch', {
        type: 'button',
        dataset: { color: i + 1 },
        'aria-label': COLOR_NAMES[i],
        'aria-pressed': String(thing.color === i + 1),
        onclick: () => thing.color !== i + 1 && update({ color: i + 1 }),
      }),
    ),
  );

  const replaceField = (next) => update({ fields: thing.fields.map((f) => (f.id === next.id ? next : f)) });

  const move = (field, by) => {
    const order = live.map((f) => f.id);
    const from = order.indexOf(field.id);
    const to = from + by;
    if (to < 0 || to >= order.length) return;
    const fields = [...thing.fields];
    const a = fields.findIndex((f) => f.id === order[from]);
    const b = fields.findIndex((f) => f.id === order[to]);
    [fields[a], fields[b]] = [fields[b], fields[a]];
    update({ fields });
  };

  const deleteForGood = async (field, count) => {
    if (deleteField) await deleteField(field.id);
    else update({ fields: thing.fields.filter((f) => f.id !== field.id) });
    toast(count ? `“${field.name}” and its ${plural(count, 'recorded value')} were deleted. A safety copy is under More.` : `“${field.name}” was removed.`);
  };

  const removeField = async (field) => {
    const count = countValues(field.id);
    if (!count) {
      const ok = await confirmDialog({ title: `Remove “${field.name}”?`, message: 'Nothing has been recorded for it yet, so nothing is lost.', confirm: 'Remove', danger: true });
      if (ok) await deleteForGood(field, 0);
      return;
    }
    const choice = await chooseDialog({
      title: `Remove “${field.name}”?`,
      message: `It will no longer be asked when you log ${thing.name || 'this thing'}. What should happen to the ${plural(count, 'value')} already recorded for it?`,
      options: [
        { value: 'keep', label: 'Keep what is recorded', hint: 'The values stay stored and still show in History. You can bring the field back any time.' },
        { value: 'delete', label: 'Delete what is recorded', hint: `The ${plural(count, 'recorded value')} ${count === 1 ? 'is' : 'are'} deleted along with the field. A safety copy is kept under More in case you change your mind.`, danger: true },
      ],
    });
    if (choice === 'keep') {
      replaceField({ ...field, removed: true });
      toast(`“${field.name}” was removed. Its recorded values are kept.`);
    } else if (choice === 'delete') {
      await deleteForGood(field, count);
    }
  };

  const fieldRow = (field, index) =>
    h(
      'li.field-row',
      h('div.field-row-text', h('strong', field.name), h('span.muted.small', describeField(field))),
      h(
        'div.field-row-actions',
        h('button.icon-btn', { type: 'button', 'aria-label': `Move ${field.name} up`, disabled: index === 0, onclick: () => move(field, -1) }, icon('arrow-up', 18)),
        h('button.icon-btn', { type: 'button', 'aria-label': `Move ${field.name} down`, disabled: index === live.length - 1, onclick: () => move(field, 1) }, icon('arrow-down', 18)),
        h(
          'button.icon-btn',
          {
            type: 'button',
            'aria-label': `Edit ${field.name}`,
            onclick: async () => {
              const next = await fieldDialog(field);
              if (next) replaceField(next);
            },
          },
          icon('pencil', 18),
        ),
        h('button.icon-btn.danger', { type: 'button', 'aria-label': `Remove ${field.name}`, onclick: () => removeField(field) }, icon('trash-2', 18)),
      ),
    );

  const removedRow = (field) => {
    const count = countValues(field.id);
    return h(
      'li.field-row',
      h('div.field-row-text', h('strong', field.name), h('span.muted.small', `${typeLabel(field.type)} · ${plural(count, 'recorded value')} kept`)),
      h(
        'div.field-row-actions',
        h('button.btn.small', { type: 'button', onclick: () => replaceField({ ...field, removed: false }) }, icon('rotate-ccw', 16), 'Bring back'),
        h(
          'button.btn.small.danger-quiet',
          {
            type: 'button',
            onclick: async () => {
              const ok = await confirmDialog({
                title: `Delete “${field.name}” for good?`,
                message: `The field and its ${plural(count, 'recorded value')} will be deleted. A safety copy is kept under More in case you change your mind.`,
                confirm: 'Delete for good',
                danger: true,
              });
              if (ok) await deleteForGood(field, count);
            },
          },
          'Delete for good',
        ),
      ),
    );
  };

  return h(
    'div.editor',
    h('section.card', h('div.identity', emojiButton, h('div.identity-name', h('span.label', 'Name'), name)), h('span.label', 'Color'), swatches),
    h(
      'section.card.fields-card',
      h('h2', 'Fields'),
      h('p.muted', 'A field is one thing you fill in each time you log. Add as many as you like, and change them whenever you want.'),
      live.length ? h('ul.field-list', live.map(fieldRow)) : h('p.muted.callout', 'No fields yet. Add the first one below.'),
      h(
        'button.btn.primary',
        {
          type: 'button',
          onclick: async () => {
            const field = await fieldDialog(null);
            if (field) update({ fields: [...thing.fields, field] });
          },
        },
        icon('plus', 18),
        'Add a field',
      ),
    ),
    removed.length
      ? h('section.card', h('h2', 'Removed fields'), h('p.muted', 'These are no longer asked when you log. What was recorded for them is still stored.'), h('ul.field-list', removed.map(removedRow)))
      : null,
  );
}
