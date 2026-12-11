/**
 * Paints the kitchen outside Kiosko, for the pictures in docs/ and the demo
 * video: the scene with made-up sessions, any size, motion and language.
 */
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { createCanvas, GlobalFonts, loadImage } from '@napi-rs/canvas';
import * as kit from '@loksly/lcd-canvas-kit';
import { createBaseContext, themeById } from '@kiosko/sdk';
import { preloadArt } from '../src/art.ts';
import { useCanvas } from '../src/canvas.ts';
import { frameInput } from '../src/index.ts';
import { paintScene, type Motion, type SceneInput, type Summary } from '../src/scene.ts';

const api = { createCanvas: (w: number, h: number) => createCanvas(w, h), loadImage } as never;
let ready = false;

export async function prepare(): Promise<void> {
  if (ready) return;
  // The panel's fonts (DejaVu Sans Condensed and Mono), under the names Kiosko gives them.
  const ttf = join(dirname(createRequire(import.meta.url).resolve('dejavu-fonts-ttf/package.json')), 'ttf');
  for (const [file, name] of [['DejaVuSansCondensed.ttf', 'KioskoSans'], ['DejaVuSansCondensed-Bold.ttf', 'KioskoSansBold'], ['DejaVuSansMono.ttf', 'KioskoMono'], ['DejaVuSansMono-Bold.ttf', 'KioskoMonoBold']] as const) GlobalFonts.registerFromPath(join(ttf, file), name);
  useCanvas(api);
  await preloadArt({ loadImage } as never, 'all');
  ready = true;
}

export interface Shot {
  width: number;
  height: number;
  now: number;
  sources: Record<string, unknown>;
  options?: Record<string, unknown>;
  locale?: string;
  theme?: string;
  motion?: Motion;
  summary?: Summary | null;
  view?: { id: string } | null;
  /** Changes to the scene's input after it is made (the video's script). */
  patch?: (input: SceneInput) => SceneInput;
}

export const DEFAULTS = { labels: 'agent', you: '', service: 'clock', showApprentices: true, showDishes: true, showWeather: true, showCalls: true, projects: [], agents: [], senior: 'opus, fable, pro, ultra, max', junior: 'haiku, mini, nano, lite, small, ollama, local, llama*, gemma*, phi*, *:*b', seconds: 36, showEmpty: false };

export function paint(s: Shot) {
  const canvas = createCanvas(s.width, s.height);
  const g = canvas.getContext('2d');
  const base = createBaseContext({ now: s.now, locale: s.locale ?? 'en' });
  const theme = themeById(s.theme ?? 'midnight');
  g.fillStyle = theme.colors.bg;
  g.fillRect(0, 0, s.width, s.height);
  let input = frameInput({ options: { ...DEFAULTS, ...s.options }, sources: s.sources, now: s.now, theme, kit, t: base.t, plural: base.plural, fmt: base.fmt, view: s.view ?? null });
  input = { ...input, motion: s.motion, summary: s.summary ?? null };
  if (s.patch) input = s.patch(input);
  paintScene(g as never, { x: 0, y: 0, w: s.width, h: s.height }, input);
  return canvas;
}
