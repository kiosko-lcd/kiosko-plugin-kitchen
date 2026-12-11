/**
 * The kitchen's pictures (assets/, made by scripts/prepare-art.py from the
 * generated art): the kitchen with the dining room by day, in the evening
 * and closed, the mask of the street window's sky, the sixteen cooks in
 * their seven poses (a file each), you (the head chef) and the waiter.
 *
 * They are decoded with the panel's canvas (`ctx.canvas.loadImage`) the
 * first time a frame asks for them: until they are there the widget paints
 * the dark bands only and asks to be painted again in half a second (see
 * `redraw`). Only what is painted now is held: one kitchen of 1920×462
 * (3.5 MB) and the cooks on duty (about 60 KB each); a cook not painted for
 * half an hour, or another light, is let go.
 */
import { readFileSync } from 'node:fs';
import type { CanvasApi, Image } from '@kiosko/sdk';
import meta from '../assets/art.json' with { type: 'json' };
import type { Lighting } from './service.ts';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** A sprite: where it is in its file, and the middle and width of the top of its head (from its left). */
export interface Sprite extends Rect {
  hx: number;
  hw: number;
}

export interface ArtMeta {
  width: number;
  height: number;
  kitchens: Record<Lighting, { band: [string, string] }>;
  window: Rect;
  cooks: Sprite[][];
  chef: Sprite[];
  waiter: Sprite[];
}

export const ART = meta as unknown as ArtMeta;
export const PEOPLE = ART.cooks.length;
export const LIGHTINGS: readonly Lighting[] = ['day', 'evening', 'closed'];

/** What a frame needs decoded. */
export interface Needs {
  lighting: Lighting;
  window: boolean;
  cooks: readonly number[];
  chef: boolean;
  waiter: boolean;
}

const cache = new Map<string, Image | null>();
const pending = new Map<string, Promise<void>>();
let api: Pick<CanvasApi, 'loadImage'> | null = null;
/** Keep everything once decoded (tests and scripts that paint every light). */
let keepAll = false;
const lastUsed = new Map<number, number>();
const COOK_IDLE_MS = 30 * 60_000;

/** The canvas the pictures are decoded with (the panel's, `ctx.canvas`). */
export function useArtCanvas(a: Pick<CanvasApi, 'loadImage'>): void {
  api = a;
}

function load(name: string): Promise<void> {
  let p = pending.get(name);
  if (p) return p;
  const a = api;
  if (!a) return Promise.resolve();
  let mine: Promise<void> | undefined = undefined;
  mine = (async () => {
    let img: Image | null = null;
    try {
      const i = await a.loadImage(readFileSync(new URL(`../assets/${name}`, import.meta.url)));
      img = i.width > 0 ? i : null;
    } catch {
      img = null;
    }
    if (pending.get(name) === mine) cache.set(name, img);
  })();
  p = mine;
  pending.set(name, mine);
  return p;
}

function get(name: string): Image | null {
  const img = cache.get(name);
  if (img !== undefined) return img;
  void load(name);
  return null;
}

const kitchenName = (l: Lighting) => `kitchen-${l}.png`;
const cookName = (p: number) => `cook-${String(p).padStart(2, '0')}.png`;

export function namesOf(n: Needs): string[] {
  return [kitchenName(n.lighting), ...(n.window ? ['window.png'] : []), ...n.cooks.map(cookName), ...(n.chef ? ['chef.png'] : []), ...(n.waiter ? ['waiter.png'] : [])];
}

function keepOnly(n: Needs, now = Date.now()): void {
  for (const p of n.cooks) lastUsed.set(p, now);
  if (keepAll) return;
  const wanted = new Set(namesOf(n));
  for (const key of [...cache.keys(), ...pending.keys()]) {
    if (wanted.has(key) || key === 'chef.png' || key === 'waiter.png' || key === 'window.png') continue;
    if (key.startsWith('cook-')) {
      const p = Number(key.slice(5, 7));
      if (now - (lastUsed.get(p) ?? 0) < COOK_IDLE_MS) continue;
      lastUsed.delete(p);
    }
    cache.delete(key);
    pending.delete(key);
  }
}

/** Whether a frame with these needs can be painted now (if not, starts decoding what is missing); lets go of the rest. */
export function artReady(n: Needs): boolean {
  keepOnly(n);
  let ok = true;
  for (const name of namesOf(n)) {
    if (cache.get(name) === undefined) {
      void load(name);
      ok = false;
    }
  }
  return ok;
}

/** Decodes what a frame needs and waits for it (`fetch`, an interlude's `prepare`); `'all'` decodes everything and keeps it (tests, scripts). */
export async function preloadArt(a: Pick<CanvasApi, 'loadImage'>, what: Needs | 'all'): Promise<void> {
  api ??= a;
  if (what === 'all') {
    keepAll = true;
    await Promise.all([...LIGHTINGS.map(kitchenName), 'window.png', 'chef.png', 'waiter.png', ...ART.cooks.map((_, i) => cookName(i))].map(load));
    return;
  }
  keepOnly(what);
  await Promise.all(namesOf(what).map(load));
}

export function kitchenPicture(l: Lighting): Image | null {
  return get(kitchenName(l));
}

export function windowMask(): Image | null {
  return get('window.png');
}

export type Who = { kind: 'cook'; person: number } | { kind: 'chef' } | { kind: 'waiter' };

/** Where someone's pose is drawn from: its picture (null while decoding) and its sprite. */
export function spriteOf(who: Who, pose: number): { picture: Image | null; sprite: Sprite } | null {
  if (who.kind === 'cook') {
    const sprite = ART.cooks[who.person]?.[pose];
    return sprite ? { picture: get(cookName(who.person)), sprite } : null;
  }
  const sprite = (who.kind === 'chef' ? ART.chef : ART.waiter)[pose];
  return sprite ? { picture: get(`${who.kind}.png`), sprite } : null;
}

/** The pictures decoded now (tests: what is held). */
export function heldPictures(): string[] {
  return [...cache.entries()].filter(([, v]) => v).map(([k]) => k).sort();
}

/** Forgets every picture (tests). */
export function forgetPictures(): void {
  cache.clear();
  pending.clear();
  lastUsed.clear();
  keepAll = false;
}
