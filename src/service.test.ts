import { test } from 'node:test';
import assert from 'node:assert/strict';
import { asTally, lightingOf, mealAt, tallyNext } from './service.ts';
import { session } from './demo.ts';

const Z = 15 * 60_000;

test('the dining room by the clock', () => {
  assert.equal(mealAt(8 * 60), 'breakfast');
  assert.equal(mealAt(14 * 60), 'lunch');
  assert.equal(mealAt(18 * 60), 'afternoon');
  assert.equal(mealAt(21 * 60 + 30), 'dinner');
  assert.equal(mealAt(2 * 60), 'closed');
  assert.equal(lightingOf('dinner'), 'evening');
  assert.equal(lightingOf('closed'), 'closed');
  assert.equal(lightingOf('breakfast'), 'day');
});

test('the tally counts plates out, pull requests and the time they waited for you', () => {
  const t0 = Date.parse('2026-12-09T13:00:00');
  let t = tallyNext(null, [session(t0, 'a', 'claude', 'a', 'permission', 0), session(t0, 'b', 'codex', 'b', 'active', 0)], t0, Z);
  assert.equal(t.served, 0);
  const t1 = t0 + 7 * 60_000;
  t = tallyNext(t, [session(t1, 'a', 'claude', 'a', 'active', 0), session(t1, 'b', 'codex', 'b', 'ready', 0, { pr: { url: 'https://example.com/p/1', number: 1, repo: 'x/y' } })], t1, Z);
  assert.equal(t.waitedMs, 7 * 60_000);
  assert.equal(t.served, 1);
  assert.equal(t.withPr, 1);
  // The same ready turn seen again is not another plate.
  t = tallyNext(t, [session(t1, 'b', 'codex', 'b', 'ready', 0)], t1 + 60_000, Z);
  assert.equal(t.served, 1);
  // A new day starts from zero.
  const next = Date.parse('2026-12-10T09:00:00');
  t = tallyNext(t, [], next, Z);
  assert.deepEqual([t.served, t.withPr, t.waitedMs], [0, 0, 0]);
  assert.deepEqual(asTally(JSON.parse(JSON.stringify(t))), t);
  assert.equal(asTally({ nonsense: true }), null);
});
