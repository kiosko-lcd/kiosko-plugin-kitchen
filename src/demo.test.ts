import { test } from 'node:test';
import assert from 'node:assert/strict';
import { demoSessions } from './demo.ts';

const NOW = Date.parse('2026-12-09T13:40:00');

test('the sample kitchen is made up: no real folders, people or addresses', () => {
  for (const locale of ['en', 'es', 'zh-Hans']) {
    const all = JSON.stringify(demoSessions(NOW, locale));
    assert.doesNotMatch(all, /loksly|\/datos|\/home\/(?!chef\/src\/)|@gmail|kiosko-plugin/i);
    for (const s of demoSessions(NOW, locale)) {
      assert.match(s.session_id, /^demo-/);
      assert.ok(!s.pr || s.pr.url.startsWith('https://example.com/'));
    }
  }
  // Mainland China: agents offered there.
  assert.ok(!demoSessions(NOW, 'zh-Hans').some((s) => ['claude', 'gemini', 'agy'].includes(s.provider)));
});

test('the sample shows every state: the pass, a question, smoke, a plate, a break, apprentices', () => {
  const s = demoSessions(NOW);
  assert.ok(s.some((x) => x.state === 'permission'));
  assert.ok(s.some((x) => x.apiError));
  assert.ok(s.some((x) => x.state === 'ready' && x.pr));
  assert.ok(s.some((x) => (x.failStreak ?? 0) >= 3));
  assert.ok(s.some((x) => typeof x.subagents === 'number' && x.subagents > 0));
});
