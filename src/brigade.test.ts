import { test } from 'node:test';
import assert from 'node:assert/strict';
import { activityOf, layoutBrigade, passQueue, PASS, POSE, REST, STATIONS, castPeople, stationKind } from './brigade.ts';
import { session } from './demo.ts';
import { patternsOf, DEFAULT_JUNIOR, DEFAULT_SENIOR } from './rank.ts';

const NOW = Date.parse('2026-12-09T13:40:00');
const Z = 15 * 60_000;
const opts = { now: NOW, zombieMs: Z, people: 16, ranks: { senior: patternsOf(DEFAULT_SENIOR), junior: patternsOf(DEFAULT_JUNIOR) }, apprentices: true };

test('each state of a session is a scene in the kitchen', () => {
  const s = (state: 'permission' | 'waiting' | 'ready' | 'active' | 'idle', extra = {}) => session(NOW, 'x', 'claude', 'p', state, 1, extra);
  assert.equal(activityOf(s('active'), NOW, Z), 'cook');
  assert.equal(activityOf(s('active', { event: 'UserPromptSubmit' }), NOW, Z), 'think');
  assert.equal(activityOf(s('permission', { detail: 'Bash: rm -rf build' }), NOW, Z), 'pass');
  assert.equal(activityOf(s('permission', { detail: 'AskUserQuestion: which one?' }), NOW, Z), 'question');
  assert.equal(activityOf(s('waiting'), NOW, Z), 'question');
  assert.equal(activityOf(s('ready'), NOW, Z), 'plated');
  assert.equal(activityOf(s('idle'), NOW, Z), 'fresh');
  assert.equal(activityOf(s('waiting', { apiError: 'rate_limit' }), NOW, Z), 'smoke');
  // A permission prompt is still a claim on you, API error or not.
  assert.equal(activityOf(s('permission', { apiError: 'rate_limit' }), NOW, Z), 'pass');
  assert.equal(activityOf(s('active', { updated: NOW - Z }), NOW, Z), 'rest');
  assert.equal(activityOf(s('active', { failStreak: 3 }), NOW, Z), 'rest');
});

test('the pass queues the longest waiting first, by you', () => {
  const sessions = [
    session(NOW, 'b', 'codex', 'b', 'permission', 2),
    session(NOW, 'a', 'claude', 'a', 'waiting', 9),
    session(NOW, 'c', 'gemini', 'c', 'active', 30),
    session(NOW, 'd', 'qwen', 'd', 'permission', 5),
  ];
  assert.deepEqual(passQueue(sessions, NOW, Z).map((q) => q.session.session_id), ['a', 'd', 'b']);
  const b = layoutBrigade(sessions, opts);
  const at = (id: string) => b.cooks.find((c) => c.id === id)!;
  assert.equal(at('a').x, PASS[0]);
  assert.equal(at('d').x, PASS[1]);
  assert.equal(at('b').x, PASS[2]);
  // The first rings the bell; behind it, they hold their plates.
  assert.equal(at('a').pose, POSE.call);
  assert.equal(at('d').pose, POSE.plate);
  assert.equal(at('c').place, 'station');
});

test('stations are kept while a cook is at the pass: nobody else moves', () => {
  const a = [session(NOW, 'a', 'claude', 'a', 'active', 30), session(NOW, 'b', 'codex', 'b', 'active', 20), session(NOW, 'c', 'qwen', 'c', 'active', 10)];
  const before = layoutBrigade(a, opts);
  const after = layoutBrigade(a.map((s) => (s.session_id === 'a' ? { ...s, state: 'permission' as const } : s)), opts);
  const x = (b: typeof before, id: string) => b.cooks.find((c) => c.id === id)!.x;
  assert.equal(x(before, 'b'), x(after, 'b'));
  assert.equal(x(before, 'c'), x(after, 'c'));
  assert.equal(after.cooks.find((c) => c.id === 'a')!.station, x(before, 'a'));
  // The first station is the range: cooking there is sautéing.
  assert.equal(stationKind(x(before, 'a')), 'range');
  assert.equal(before.cooks.find((c) => c.id === 'a')!.pose, POSE.saute);
});

test('more sessions than room: stations to the ones at work, the rest a "+N"', () => {
  const many = Array.from({ length: 14 }, (_, k) => session(NOW, `s${k}`, 'claude', `p${k}`, 'active', 40 - k));
  const b = layoutBrigade(many, opts);
  assert.equal(b.cooks.length, STATIONS.length);
  assert.equal(b.overflow.station, 14 - STATIONS.length);
  const resting = Array.from({ length: 4 }, (_, k) => session(NOW, `r${k}`, 'claude', `r${k}`, 'active', 40 - k, { failStreak: 3 }));
  assert.equal(layoutBrigade(resting, opts).overflow.rest, 4 - REST.length);
});

test('apprentices for subagents, never the cook itself, two at most', () => {
  const b = layoutBrigade([session(NOW, 'a', 'claude', 'a', 'active', 5, { subagents: 5 }), session(NOW, 'b', 'claude', 'b', 'active', 4, { subagents: 1 })], opts);
  assert.equal(b.apprentices.filter((x) => x.owner === 'a').length, 2);
  assert.equal(b.apprenticesMore.a, 3);
  const people = new Set(b.cooks.map((c) => c.person));
  for (const ap of b.apprentices) assert.ok(!people.has(ap.person));
  assert.equal(new Set(b.apprentices.map((x) => x.person)).size, b.apprentices.length);
  assert.equal(layoutBrigade([session(NOW, 'a', 'claude', 'a', 'active', 5, { subagents: 3 })], { ...opts, apprentices: false }).apprentices.length, 0);
});

test('ranks by model: tall toque, cook’s toque, low cap', () => {
  const r = (model?: string) => layoutBrigade([session(NOW, 'a', 'claude', 'a', 'active', 5, model ? { model } : {})], opts).cooks[0]!.rank;
  assert.equal(r('claude-opus-5-5'), 'senior');
  assert.equal(r('gemini-3-pro'), 'senior');
  assert.equal(r('claude-sonnet-5-5'), 'normal');
  assert.equal(r(), 'normal');
  assert.equal(r('claude-haiku-5-5'), 'junior');
  assert.equal(r('qwen2.5-coder:7b'), 'junior');
});

test('each cook keeps its face while the brigade changes', () => {
  const one = castPeople(['a', 'b', 'c'], 16);
  const two = castPeople(['a', 'b', 'c', 'd'], 16);
  for (const id of ['a', 'b', 'c']) assert.equal(one.get(id), two.get(id));
  assert.equal(new Set(two.values()).size, 4);
});
