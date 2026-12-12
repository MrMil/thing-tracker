// The control each kind of field shows when logging a datapoint. Built for thumbs:
// anything that can be a single tap is a single tap.

import { minutesToInput } from '../dates.js';
import { h } from '../dom.js';
import { FACES, cleanValue } from '../field-types.js';
import { icon } from '../icons.js';

/** Buttons where one is picked; tapping the picked one again clears it. */
function pickOne(className, items, initial, onChange) {
  let value = initial;
  const buttons = items.map((item) =>
    h(
      `button.${className}`,
      {
        type: 'button',
        'aria-pressed': String(item.value === value),
        'aria-label': item.aria ?? null,
        onclick: () => {
          value = value === item.value ? undefined : item.value;
          buttons.forEach((b, i) => b.setAttribute('aria-pressed', String(items[i].value === value)));
          onChange(value);
        },
      },
      item.content,
    ),
  );
  return buttons;
}

function scaleInput(field, initial, onChange) {
  const items = [];
  for (let n = field.min; n <= field.max; n++) items.push({ value: n, content: String(n) });
  return h(
    'div',
    h('div.scale-row', { style: { '--count': items.length } }, pickOne('scale-btn', items, initial, onChange)),
    field.lowLabel || field.highLabel ? h('div.scale-ends', h('span', field.lowLabel), h('span', field.highLabel)) : null,
  );
}

function facesInput(field, initial, onChange) {
  const items = FACES.map((f) => ({ value: f.value, aria: f.label, content: [h('span.face-emoji', f.emoji), h('span.face-label', f.label)] }));
  return h('div.faces-row', pickOne('face-btn', items, initial, onChange));
}

function yesNoInput(field, initial, onChange) {
  const items = [
    { value: true, content: 'Yes' },
    { value: false, content: 'No' },
  ];
  return h('div.yesno-row', pickOne('big-choice', items, initial, onChange));
}

function optionsFor(field, picked) {
  // A choice removed from the field still shows while editing a datapoint that used it.
  return (field.options || []).filter((o) => !o.removed || picked.includes(o.id));
}

function choiceInput(field, initial, onChange) {
  const items = optionsFor(field, initial ? [initial] : []).map((o) => ({ value: o.id, content: o.label }));
  if (!items.length) return h('p.muted', 'This field has no choices yet. Add some in Setup.');
  return h('div.chips', pickOne('chip', items, initial, onChange));
}

function multiInput(field, initial, onChange) {
  const picked = new Set(initial ?? []);
  const options = optionsFor(field, [...picked]);
  if (!options.length) return h('p.muted', 'This field has no choices yet. Add some in Setup.');
  return h(
    'div.chips',
    options.map((o) => {
      const button = h(
        'button.chip.check',
        {
          type: 'button',
          'aria-pressed': String(picked.has(o.id)),
          onclick: () => {
            if (picked.has(o.id)) picked.delete(o.id);
            else picked.add(o.id);
            button.setAttribute('aria-pressed', String(picked.has(o.id)));
            onChange(picked.size ? activeOrder(field, picked) : undefined);
          },
        },
        h('span.chip-tick', icon('check', 14)),
        o.label,
      );
      return button;
    }),
  );
}

const activeOrder = (field, picked) => (field.options || []).filter((o) => picked.has(o.id)).map((o) => o.id);

function wholeInput(field, initial, onChange) {
  const input = h('input.number-input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', value: initial ?? '', 'aria-label': field.name, placeholder: '0' });
  const read = () => cleanValue(field, input.value);
  const report = () => {
    const value = read();
    input.setAttribute('aria-invalid', String(input.value.trim() !== '' && value === undefined));
    onChange(value);
  };
  const bump = (by) => {
    input.value = String(Math.max(0, (read() ?? 0) + by));
    report();
  };
  input.addEventListener('input', report);
  return h(
    'div.stepper',
    h('button.step-btn', { type: 'button', 'aria-label': 'One less', onclick: () => bump(-1) }, '−'),
    input,
    h('button.step-btn', { type: 'button', 'aria-label': 'One more', onclick: () => bump(1) }, '+'),
    field.unit ? h('span.unit', field.unit) : null,
  );
}

function decimalInput(field, initial, onChange) {
  const input = h('input.number-input.wide', { type: 'text', inputmode: 'decimal', autocomplete: 'off', value: initial ?? '', 'aria-label': field.name, placeholder: '0.0' });
  input.addEventListener('input', () => {
    const value = cleanValue(field, input.value);
    input.setAttribute('aria-invalid', String(input.value.trim() !== '' && value === undefined));
    onChange(value);
  });
  return h('div.stepper', input, field.unit ? h('span.unit', field.unit) : null);
}

function durationInput(field, initial, onChange) {
  const hasValue = initial !== undefined && initial !== null;
  const hours = h('input.number-input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', value: hasValue ? Math.floor(initial / 60) : '', 'aria-label': `${field.name}: hours`, placeholder: '0' });
  const minutes = h('input.number-input', { type: 'text', inputmode: 'numeric', autocomplete: 'off', value: hasValue ? initial % 60 : '', 'aria-label': `${field.name}: minutes`, placeholder: '0' });
  const report = () => {
    const hText = hours.value.trim();
    const mText = minutes.value.trim();
    if (!hText && !mText) {
      onChange(undefined);
      return;
    }
    const hNum = hText ? Number(hText) : 0;
    const mNum = mText ? Number(mText) : 0;
    const ok = Number.isInteger(hNum) && Number.isInteger(mNum) && hNum >= 0 && mNum >= 0 && mNum < 60;
    hours.setAttribute('aria-invalid', String(!(Number.isInteger(hNum) && hNum >= 0)));
    minutes.setAttribute('aria-invalid', String(!(Number.isInteger(mNum) && mNum >= 0 && mNum < 60)));
    onChange(ok ? cleanValue(field, hNum * 60 + mNum) : undefined);
  };
  hours.addEventListener('input', report);
  minutes.addEventListener('input', report);
  return h('div.stepper', hours, h('span.unit', 'hours'), minutes, h('span.unit', 'minutes'));
}

function timeInput(field, initial, onChange) {
  const input = h('input.time-input', { type: 'time', value: initial !== undefined && initial !== null ? minutesToInput(initial) : '', 'aria-label': field.name });
  input.addEventListener('input', () => {
    const [hh, mm] = input.value.split(':').map(Number);
    onChange(input.value ? cleanValue(field, hh * 60 + mm) : undefined);
  });
  return h('div.stepper', input);
}

function textInput(field, initial, onChange) {
  const area = h('textarea.text-input', { rows: 3, 'aria-label': field.name, placeholder: 'Write anything…' });
  area.value = initial ?? '';
  area.addEventListener('input', () => onChange(cleanValue(field, area.value)));
  return area;
}

const BUILDERS = {
  scale: scaleInput,
  faces: facesInput,
  yesno: yesNoInput,
  choice: choiceInput,
  multi: multiInput,
  whole: wholeInput,
  decimal: decimalInput,
  duration: durationInput,
  time: timeInput,
  text: textInput,
};

/** The control for one field. `onChange` gets a value ready to store, or undefined when the field is empty. */
export function fieldInput(field, initial, onChange) {
  return BUILDERS[field.type](field, initial, onChange);
}
