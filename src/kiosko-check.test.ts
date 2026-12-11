// Every widget paints with its demo data at several sizes, in every theme and
// language, without throwing; and its taps answer as Kiosko expects.
// `kiosko plugins check` shows the rest (spills, slow paints, conventions).
import { before, test } from 'node:test';
import assert from 'node:assert/strict';
import { loadImage } from '@napi-rs/canvas';
import { checkPlugin, checkTaps } from '@kiosko/sdk/testing';
import plugin from './index.ts';
import { preloadArt } from './art.ts';

before(async () => {
  await preloadArt({ loadImage }, 'all');
});

test('every widget paints with its demo data, at every size, theme and language, without throwing or spilling', () => {
  assert.deepEqual(checkPlugin(plugin, { extraSizes: [{ w: 320, h: 240 }, { w: 172, h: 320 }, { w: 800, h: 480 }] }).filter((i) => /threw|outside|nothing/.test(i.problem)), []);
});

test('taps: no throws, small plain views its render can paint', async () => {
  assert.deepEqual(await checkTaps(plugin), []);
});
