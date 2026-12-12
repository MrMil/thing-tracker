import assert from 'node:assert/strict';
import { test } from 'node:test';

import { BackupError, backupFileName, buildBackup, mergeData, parseBackup } from '../js/backup-format.js';

const thing = (id, updatedAt, fields = [{ id: 'f1', name: 'Level', type: 'scale', min: 1, max: 10 }]) => ({ id, name: `Thing ${id}`, emoji: '', color: 2, fields, favorites: ['f1:overtime'], createdAt: 1000, updatedAt });
const entry = (id, thingId, updatedAt, value = 5) => ({ id, thingId, at: 5000, values: { f1: value }, createdAt: 5000, updatedAt });

test('a backup survives the round trip to a file and back', () => {
  const things = [thing('t1', 2000)];
  const entries = [entry('e1', 't1', 6000), entry('e2', 't1', 6000, 9)];
  const read = parseBackup(JSON.stringify(buildBackup(things, entries, 7000)));
  assert.equal(read.exportedAt, 7000);
  assert.equal(read.skipped, 0);
  assert.equal(read.things[0].name, 'Thing t1');
  assert.deepEqual(read.things[0].favorites, ['f1:overtime']);
  assert.deepEqual(read.entries.map((e) => e.values.f1), [5, 9]);
});

test('files that are not ours are refused with a plain message', () => {
  assert.throws(() => parseBackup('not json at all'), BackupError);
  assert.throws(() => parseBackup('{"hello":"world"}'), BackupError);
  assert.throws(() => parseBackup(JSON.stringify({ app: 'thing-tracker', formatVersion: 99, things: [], entries: [] })), /newer version/);
});

test('broken pieces of a file are skipped and counted, the rest is kept', () => {
  const data = buildBackup([thing('t1', 2000), { nonsense: true }], [entry('e1', 't1', 6000), entry('e2', 'missing-thing', 6000), entry('e3', 't1', 6000, 'eleven'), entry('e1', 't1', 6000)]);
  const read = parseBackup(JSON.stringify(data));
  assert.equal(read.things.length, 1);
  assert.deepEqual(read.entries.map((e) => e.id), ['e1']);
  assert.equal(read.skipped, 4);
});

test('adding a backup loses nothing and the newer copy wins', () => {
  const current = { things: [thing('t1', 3000)], entries: [entry('e1', 't1', 9000, 1), entry('mine', 't1', 100, 2)] };
  const incoming = { things: [thing('t1', 2000), thing('t2', 2000)], entries: [entry('e1', 't1', 8000, 7), entry('theirs', 't2', 100, 3)] };
  const merged = mergeData(current, incoming);
  assert.equal(merged.addedThings, 1);
  assert.equal(merged.addedEntries, 1);
  assert.equal(merged.updatedEntries, 0);
  assert.deepEqual(merged.entries.map((e) => e.id).sort(), ['e1', 'mine', 'theirs']);
  assert.equal(merged.entries.find((e) => e.id === 'e1').values.f1, 1, 'the device copy was newer');

  const flipped = mergeData({ things: current.things, entries: [entry('e1', 't1', 100, 1)] }, incoming);
  assert.equal(flipped.entries.find((e) => e.id === 'e1').values.f1, 7);
  assert.equal(flipped.updatedEntries, 1);
});

test('when a thing is on both sides, fields only the older copy had are kept', () => {
  const older = thing('t1', 1000, [{ id: 'f1', name: 'Level', type: 'scale' }, { id: 'old', name: 'Old one', type: 'text' }]);
  const newer = thing('t1', 2000, [{ id: 'f1', name: 'Level renamed', type: 'scale' }]);
  const merged = mergeData({ things: [newer], entries: [] }, { things: [older], entries: [] });
  assert.deepEqual(merged.things[0].fields.map((f) => f.name), ['Level renamed', 'Old one']);
});

test('backup file names carry the date', () => {
  assert.equal(backupFileName(new Date(2026, 11, 2).getTime()), 'thing-tracker-backup-2026-12-02.json');
  assert.match(backupFileName(Date.now(), 'txt'), /\.txt$/);
});
