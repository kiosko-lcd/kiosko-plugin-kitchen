import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createCanvas, loadImage } from '@napi-rs/canvas';
import { renderWidget, widgetState } from '@kiosko/sdk/testing';
import { createBaseContext, themeById } from '@kiosko/sdk';
import plugin, { kitchen, rush, rushSkips } from './index.ts';
import { preloadArt } from './art.ts';
import { demoSessions, DEMO_WEATHER } from './demo.ts';
import { keptSizes } from './scene.ts';
import { session } from './demo.ts';

const NOW = Date.parse('2026-12-09T13:40:00');
const sourcesOf = (sessions = demoSessions(NOW)) => ({ 'agents/sessions': { sessions, zombieMs: 15 * 60_000 }, 'weather/current': DEMO_WEATHER });

before(async () => {
  await preloadArt({ loadImage }, 'all');
});

test('a bar, a medium panel and a small screen, in five languages', () => {
  for (const locale of ['en', 'es', 'de', 'zh-Hant', 'zh-Hans']) {
    for (const size of [{ w: 1920, h: 462 }, { w: 800, h: 480 }, { w: 320, h: 240 }, { w: 172, h: 320 }]) {
      const r = renderWidget(kitchen, { size, locale, now: NOW, sources: sourcesOf() });
      assert.equal(r.error, undefined, `${locale} ${size.w}×${size.h}`);
      assert.equal(r.outside, 0);
    }
  }
});

test('the bar shows the orders on the rail with their wait, oldest first', () => {
  const r = renderWidget(kitchen, { size: { w: 1920, h: 462 }, locale: 'es', now: NOW, sources: sourcesOf() });
  const i7 = r.texts.indexOf('7 min'), i3 = r.texts.indexOf('3 min');
  assert.ok(i7 >= 0 && i3 >= 0, r.texts.join(' | '));
  assert.ok(r.texts.includes('¡Servicio!'));
  assert.ok(r.texts.includes('¡Pregunta!'));
  assert.ok(r.texts.includes('menu-app'));
});

test('a small screen and e-ink: the order waiting longest, as a ticket', () => {
  const small = renderWidget(kitchen, { size: { w: 172, h: 320 }, locale: 'en', now: NOW, sources: sourcesOf() });
  assert.ok(small.texts.some((t) => t.startsWith('menu-app')), small.texts.join(' | '));
  assert.ok(small.texts.some((t) => /waiting 7 min/.test(t)));
  const ink = renderWidget(kitchen, { size: { w: 800, h: 480 }, theme: 'ink', locale: 'de', now: NOW, sources: sourcesOf() });
  assert.ok(ink.texts.some((t) => /wartet seit 7 Min/i.test(t)), ink.texts.join(' | '));
  const empty = renderWidget(kitchen, { size: { w: 172, h: 320 }, locale: 'es', now: NOW, sources: sourcesOf([]) });
  assert.ok(empty.texts.includes('Nada en el pase'));
});

test('urgent while something waits at the pass; idle with nobody in', () => {
  assert.equal(widgetState(kitchen, 'urgent', { now: NOW, sources: sourcesOf() }), true);
  const working = [session(Date.now(), 'a', 'claude', 'a', 'active', 2)];
  assert.equal(widgetState(kitchen, 'urgent', { sources: sourcesOf(working) }), false);
  assert.equal(widgetState(kitchen, 'idle', { sources: sourcesOf([]) }), true);
  assert.equal(widgetState(kitchen, 'idle', { sources: sourcesOf(working) }), false);
});

test('at rest it paints once a minute and keeps the composed kitchen, a canvas per size', () => {
  renderWidget(kitchen, { size: { w: 1920, h: 462 }, now: NOW, sources: sourcesOf() });
  renderWidget(kitchen, { size: { w: 1920, h: 462 }, now: NOW + 60_000, sources: sourcesOf() });
  renderWidget(kitchen, { size: { w: 800, h: 480 }, now: NOW, sources: sourcesOf() });
  assert.ok(keptSizes().length <= 2);
  const redraw = kitchen.redraw as (c: unknown) => unknown;
  assert.equal(redraw({ options: {}, now: NOW }), 'minute');
  // No animation when nothing moves.
  const plan = kitchen.animation!({ trigger: 'idle', options: {}, sources: sourcesOf([session(NOW, 'a', 'claude', 'a', 'ready', 2)]), data: undefined, now: NOW, rnd: Math.random } as never);
  assert.equal(plan, null);
});

test('a cook going to the pass walks there', () => {
  const before = [session(NOW, 'a', 'claude', 'a', 'active', 5)];
  const after = [session(NOW, 'a', 'claude', 'a', 'permission', 0)];
  const plan = kitchen.animation!({ trigger: 'data', options: {}, sources: sourcesOf(after), prev: { sources: sourcesOf(before), data: undefined }, data: undefined, now: NOW, rnd: Math.random } as never);
  assert.equal(plan?.id, 'walk');
});

test('the rush: the real kitchen of the moment, never while something waits for you', async () => {
  const o = { ...Object.fromEntries(Object.entries((rush.options as { props: Record<string, { default?: unknown }> }).props).map(([k, f]) => [k, f.default])), labels: 'agent', service: 'clock', projects: [], agents: [], seconds: 36, showEmpty: false } as never;
  assert.equal(rushSkips(sourcesOf(), o, NOW), true);
  const working = demoSessions(NOW).filter((s) => s.state !== 'permission' && s.state !== 'waiting');
  assert.equal(rushSkips(sourcesOf(working), o, NOW), false);
  assert.equal(rushSkips(sourcesOf([]), o, NOW), true);
  const base = createBaseContext({ now: NOW, locale: 'es' });
  const api = { createCanvas: (w: number, h: number) => createCanvas(w, h), loadImage } as never;
  const player = await rush.prepare({ ...base, options: o, width: 1920, height: 462, seed: 1, theme: themeById('midnight'), canvas: api, sources: { ...sourcesOf(working), 'kitchen/service': { served: 3, withPr: 1, waitedMs: 600_000 } } } as never);
  assert.ok(player);
  assert.equal(player.frames, 36 * 6);
  const c = createCanvas(1920, 462);
  for (const i of [0, 100, player.frames - 1]) await player.draw(c.getContext('2d') as never, i);
  const none = await rush.prepare({ ...base, options: o, width: 1920, height: 462, seed: 1, theme: themeById('midnight'), canvas: api, sources: sourcesOf() } as never);
  assert.equal(none, null);
});

test('the plugin declares what it reads', () => {
  assert.deepEqual([...plugin.permissions!.sources!].sort(), ['agents/sessions', 'calls/active', 'weather/current']);
  const pkg = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8')) as { version: string };
  assert.equal(plugin.version, pkg.version);
});

test('the waiter stays in the dining room and behind those in front: in every frame of the rush and of an «oído»', async () => {
  const { layoutBrigade, DINING_EDGE } = await import('./brigade.ts');
  const { figuresOf, figureRect } = await import('./scene.ts');
  const { patternsOf, DEFAULT_JUNIOR, DEFAULT_SENIOR } = await import('./rank.ts');
  const brigade = layoutBrigade(demoSessions(NOW), { now: NOW, zombieMs: 15 * 60_000, people: 16, ranks: { senior: patternsOf(DEFAULT_SENIOR), junior: patternsOf(DEFAULT_JUNIOR) }, apprentices: true });
  const motions = [
    ...Array.from({ length: 48 }, (_, i) => ({ kind: 'rush' as const, t: 0.3, i, fps: 6, calls: [] })),
    ...Array.from({ length: 20 }, (_, i) => ({ kind: 'oido' as const, t: i / 19, i })),
  ];
  for (const motion of motions) {
    const figures = figuresOf({ brigade, motion, lighting: 'day', chef: 'calm', oido: [] });
    // Back to front: nobody painted after someone who stands in front of them.
    for (let k = 1; k < figures.length; k++) assert.ok(figures[k]!.floor >= figures[k - 1]!.floor, `${motion.kind} ${motion.i}: ${figures[k]!.id} after ${figures[k - 1]!.id}`);
    const waiter = figures.find((f) => f.id === '~waiter')!;
    const chef = figures.findIndex((f) => f.id === '~chef');
    assert.ok(figures.indexOf(waiter) < chef, `${motion.kind} ${motion.i}: the waiter painted over you`);
    const r = figureRect({ s: 1, ox: 0, oy: 0, part: false }, waiter);
    assert.ok(r.x >= DINING_EDGE, `${motion.kind} ${motion.i}: the waiter reaches x=${r.x}, into the pillar or the pass (from ${DINING_EDGE})`);
  }
});
