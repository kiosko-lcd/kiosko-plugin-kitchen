/**
 * The pictures of the README and the store (docs/), with the sample kitchen
 * (made-up sessions): the bar of 1920×462 at lunch, at dinner and on the
 * night shift, and the smaller screens (800×480, 320×240, an ESP32's
 * 172×320 and an e-ink panel's 400×300).
 *
 *   node scripts/screenshots.ts
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
import { demoSessions, DEMO_WEATHER } from '../src/demo.ts';
import { paint, prepare } from './paint.ts';

await prepare();
const out = new URL('../docs/', import.meta.url);
mkdirSync(out, { recursive: true });
const sources = (now: number) => ({ 'agents/sessions': { sessions: demoSessions(now), zombieMs: 15 * 60_000 }, 'weather/current': DEMO_WEATHER });
const LUNCH = Date.parse('2026-12-09T13:40:00');
const save = (name: string, c: { toBuffer(t: 'image/png'): Buffer }) => writeFileSync(new URL(name, out), c.toBuffer('image/png'));

save('kitchen.png', paint({ width: 1920, height: 462, now: LUNCH, sources: sources(LUNCH), locale: 'en', motion: { kind: 'work', t: 0.5, i: 2 } }));
save('kitchen-es-dinner.png', paint({ width: 1920, height: 462, now: LUNCH, sources: sources(LUNCH), locale: 'es', options: { service: 'dinner' }, motion: { kind: 'work', t: 0.5, i: 4 } }));
save('kitchen-night.png', paint({ width: 1920, height: 462, now: LUNCH, sources: sources(LUNCH), locale: 'de', options: { service: 'closed' } }));
// The smaller screens side by side.
const shots = [[800, 480, 'midnight', 'en'], [320, 240, 'midnight', 'es'], [172, 320, 'midnight', 'zh-Hant'], [400, 300, 'ink', 'de']] as const;
const W = shots.reduce((a, [w]) => a + w + 16, 16);
const sheet = createCanvas(W, 512);
const g = sheet.getContext('2d');
g.fillStyle = '#20242c';
g.fillRect(0, 0, W, 512);
let x = 16;
for (const [w, h, theme, locale] of shots) {
  g.drawImage(paint({ width: w, height: h, now: LUNCH, sources: sources(LUNCH), theme, locale }), x, 16);
  x += w + 16;
}
save('screens.png', sheet);
console.log('docs: kitchen.png, kitchen-es-dinner.png, kitchen-night.png, screens.png');
