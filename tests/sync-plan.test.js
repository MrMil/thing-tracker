import assert from 'node:assert/strict';
import { test } from 'node:test';

import { laterCursor, outgoing, parseKey, planRemote } from '../js/sync-plan.js';

const thing = (over = {}) => ({
  id: 'mood',
  name: 'Mood',
  emoji: '🙂',
  color: 1,
  fields: [{ id: 'level', name: 'Level', type: 'scale', min: 1, max: 10 }],
  favorites: [],
  createdAt: 1000,
  updatedAt: 1000,
  ...over,
});
const entry = (over = {}) => ({ id: 'e1', thingId: 'mood', at: 5000, values: { level: 7 }, createdAt: 5000, updatedAt: 5000, ...over });
const local = (things = [], entries = []) => ({ things: new Map(things.map((t) => [t.id, t])), entries: new Map(entries.map((e) => [e.id, e])) });
const sent = (key, record, at) => outgoing(key, record, at);

test('keys name a thing or a datapoint and nothing else', () => {
  assert.deepEqual(parseKey('t:abc'), { kind: 't', id: 'abc' });
  assert.deepEqual(parseKey('e:a:b'), { kind: 'e', id: 'a:b' });
  assert.equal(parseKey('x:abc'), null);
  assert.equal(parseKey('t:'), null);
});

test('a deletion is sent as a marker carrying the time of deleting', () => {
  assert.deepEqual(outgoing('e:e1', null, 9000), { key: 'e:e1', updatedAt: 9000, deleted: true, json: null });
  const doc = outgoing('e:e1', entry(), 9000);
  assert.equal(doc.deleted, false);
  assert.equal(doc.updatedAt, 5000, 'the record’s own time, not the time it was queued');
  assert.deepEqual(JSON.parse(doc.json), entry());
});

test('records this device has never seen are taken, things before their datapoints', () => {
  const docs = [sent('e:e1', entry()), sent('t:mood', thing())];
  const plan = planRemote(docs, local(), new Map());
  assert.equal(plan.putThings.length, 1);
  assert.deepEqual(plan.putEntries, [entry()]);
  assert.deepEqual(plan.settled.sort(), ['e:e1', 't:mood']);
  assert.equal(plan.skipped, 0);
});

test('the most recent change wins, in both directions', () => {
  const mine = entry({ values: { level: 3 }, updatedAt: 6000 });
  const newer = planRemote([sent('e:e1', entry({ values: { level: 9 }, updatedAt: 7000 }))], local([thing()], [mine]), new Map());
  assert.equal(newer.putEntries[0].values.level, 9);
  assert.deepEqual(newer.settled, ['e:e1']);

  const older = planRemote([sent('e:e1', entry({ values: { level: 9 }, updatedAt: 5500 }))], local([thing()], [mine]), new Map([['e:e1', 6000]]));
  assert.deepEqual(older.putEntries, []);
  assert.deepEqual(older.settled, [], 'ours is newer, so it still has to be sent');
  assert.deepEqual(older.requeue, [], 'and it is already queued');
});

test('a record that is newer here but was not queued gets queued', () => {
  const mine = entry({ updatedAt: 6000 });
  const plan = planRemote([sent('e:e1', entry({ updatedAt: 5500 }))], local([thing()], [mine]), new Map());
  assert.deepEqual(plan.requeue, [['e:e1', 6000]]);
});

test('our own change coming back changes nothing and stops being queued', () => {
  const mine = entry();
  const plan = planRemote([sent('e:e1', mine)], local([thing()], [mine]), new Map([['e:e1', 5000]]));
  assert.deepEqual(plan.putEntries, []);
  assert.deepEqual(plan.settled, ['e:e1']);
});

test('a deletion made elsewhere removes the record here', () => {
  const plan = planRemote([sent('e:e1', null, 8000), sent('t:mood', null, 8000)], local([thing()], [entry()]), new Map());
  assert.deepEqual(plan.dropEntries, ['e1']);
  assert.deepEqual(plan.dropThings, ['mood']);
});

test('a record changed here after it was deleted elsewhere comes back', () => {
  const mine = entry({ updatedAt: 9000 });
  const plan = planRemote([sent('e:e1', null, 8000)], local([thing()], [mine]), new Map());
  assert.deepEqual(plan.dropEntries, []);
  assert.deepEqual(plan.requeue, [['e:e1', 9000]]);
});

test('a record deleted here stays deleted unless it was changed elsewhere afterwards', () => {
  const deletedHere = new Map([['e:e1', 8000]]);
  const stale = planRemote([sent('e:e1', entry({ updatedAt: 7000 }))], local([thing()]), deletedHere);
  assert.deepEqual(stale.putEntries, []);
  assert.deepEqual(stale.settled, [], 'our deletion is still to be sent');

  const revived = planRemote([sent('e:e1', entry({ updatedAt: 8500 }))], local([thing()]), deletedHere);
  assert.equal(revived.putEntries.length, 1);
  assert.deepEqual(revived.settled, ['e:e1']);
});

test('a datapoint is kept even when its thing or one of its fields is unknown here', () => {
  const orphan = planRemote([sent('e:e1', entry({ thingId: 'elsewhere' }))], local(), new Map());
  assert.equal(orphan.putEntries.length, 1, 'its thing may arrive later; it will not be sent twice');

  const extraField = planRemote([sent('e:e1', entry({ values: { level: 7, added: 'x' } }))], local([thing()]), new Map());
  assert.deepEqual(extraField.putEntries[0].values, { level: 7, added: 'x' });
});

test('values are checked against the newest version of the thing in the same batch', () => {
  const grown = thing({ updatedAt: 2000, fields: [...thing().fields, { id: 'note', name: 'Note', type: 'text' }] });
  const plan = planRemote([sent('e:e1', entry({ values: { level: 99, note: 'hello' } })), sent('t:mood', grown)], local([thing()]), new Map());
  assert.deepEqual(plan.putEntries[0].values, { note: 'hello' }, 'a 1–10 scale cannot hold 99');
});

test('unreadable records are counted and skipped, never applied', () => {
  const docs = [
    { key: 'e:e1', updatedAt: 5000, deleted: false, json: '{not json' },
    { key: 'q:zzz', updatedAt: 5000, deleted: false, json: '{}' },
    { key: 'e:e2', updatedAt: Number.NaN, deleted: false, json: '{}' },
    { key: 'e:e3', updatedAt: 5000, deleted: false, json: JSON.stringify(entry({ id: 'different' })) },
    null,
  ];
  const plan = planRemote(docs, local([thing()]), new Map());
  assert.equal(plan.skipped, 5);
  assert.deepEqual(plan.putEntries, []);
  assert.deepEqual(plan.settled, []);
});

test('positions in the online copy compare by seconds, then nanoseconds', () => {
  assert.equal(laterCursor(null, null), null);
  assert.deepEqual(laterCursor(null, { s: 1, n: 2 }), { s: 1, n: 2 });
  assert.deepEqual(laterCursor({ s: 5, n: 0 }, { s: 4, n: 999 }), { s: 5, n: 0 });
  assert.deepEqual(laterCursor({ s: 5, n: 1 }, { s: 5, n: 2 }), { s: 5, n: 2 });
});
