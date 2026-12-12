import assert from 'node:assert/strict';
import { test } from 'node:test';

import { TYPE_ORDER, cleanValue, formatStat, formatValue, newField, numericValue, sanitizeField, typeExample, typeLabel } from '../js/field-types.js';

test('every kind of field has a plain-words name and example', () => {
  const jargon = /\b(integer|int|float|double|decimal|boolean|bool|string|enum|array|null|number type)\b/i;
  assert.equal(TYPE_ORDER.length, 10);
  for (const type of TYPE_ORDER) {
    assert.ok(typeLabel(type).length > 2, type);
    assert.ok(typeExample(type).length > 5, type);
    assert.doesNotMatch(typeLabel(type), jargon);
    assert.doesNotMatch(typeExample(type), jargon);
  }
});

test('values are checked against their field', () => {
  const scale = newField('scale');
  assert.equal(cleanValue(scale, 7), 7);
  assert.equal(cleanValue(scale, '7'), 7);
  assert.equal(cleanValue(scale, 11), undefined);
  assert.equal(cleanValue(scale, 0), undefined);
  assert.equal(cleanValue(scale, 2.5), undefined);

  assert.equal(cleanValue(newField('faces'), 6), undefined);
  assert.equal(cleanValue(newField('whole'), '12'), 12);
  assert.equal(cleanValue(newField('whole'), '1.5'), undefined);
  assert.equal(cleanValue(newField('whole'), ''), undefined);
  assert.equal(cleanValue(newField('decimal'), '62,5'), 62.5);
  assert.equal(cleanValue(newField('decimal'), 'abc'), undefined);
  assert.equal(cleanValue(newField('duration'), 450), 450);
  assert.equal(cleanValue(newField('duration'), -5), undefined);
  assert.equal(cleanValue(newField('time'), 1440), undefined);
  assert.equal(cleanValue(newField('yesno'), false), false);
  assert.equal(cleanValue(newField('yesno'), 'yes'), undefined);
  assert.equal(cleanValue(newField('text'), '  hi  '), 'hi');
  assert.equal(cleanValue(newField('text'), '   '), undefined);

  const choice = { ...newField('choice'), options: [{ id: 'a', label: 'A' }, { id: 'b', label: 'B', removed: true }] };
  assert.equal(cleanValue(choice, 'a'), 'a');
  assert.equal(cleanValue(choice, 'b'), 'b', 'a removed choice is still a valid stored value');
  assert.equal(cleanValue(choice, 'zzz'), undefined);
  const multi = { ...choice, type: 'multi' };
  assert.deepEqual(cleanValue(multi, ['a', 'zzz', 'a']), ['a']);
  assert.equal(cleanValue(multi, []), undefined);
});

test('values read the way people say them', () => {
  assert.equal(formatValue(newField('duration'), 450), '7h 30m');
  assert.equal(formatValue(newField('duration'), 45), '45m');
  assert.equal(formatValue(newField('yesno'), true), 'Yes');
  assert.equal(formatValue({ ...newField('whole'), unit: 'cups' }, 3), '3 cups');
  assert.match(formatValue(newField('faces'), 4), /Good/);
  const choice = { ...newField('choice'), options: [{ id: 'a', label: 'Walk' }] };
  assert.equal(formatValue(choice, 'a'), 'Walk');
  assert.equal(formatValue(choice, 'gone'), '(deleted choice)');
  assert.equal(formatStat(newField('yesno'), 0.5), '50%');
  assert.equal(formatStat(newField('scale'), null), '–');
});

test('only numbers and yes/no can be put on a number line', () => {
  assert.equal(numericValue(newField('yesno'), true), 1);
  assert.equal(numericValue(newField('scale'), 4), 4);
  assert.equal(numericValue(newField('text'), 'x'), null);
  assert.equal(numericValue(newField('scale'), undefined), null);
});

test('fields from a file are rebuilt, not trusted', () => {
  assert.equal(sanitizeField({ id: 'x', type: 'made-up' }), null);
  assert.equal(sanitizeField({ type: 'scale' }), null);
  const scale = sanitizeField({ id: 'x', type: 'scale', name: '  Level ', min: -5, max: 900, evil: '<script>' });
  assert.deepEqual([scale.name, scale.min, scale.max, 'evil' in scale], ['Level', 1, 10, false]);
  const choice = sanitizeField({ id: 'c', type: 'choice', options: [{ id: 'a', label: 'A' }, { id: 'a', label: 'dup' }, null, { label: 'no id' }] });
  assert.deepEqual(choice.options, [{ id: 'a', label: 'A', removed: false }]);
});
