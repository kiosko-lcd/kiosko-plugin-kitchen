/**
 * Paints the kitchen: the picture of the moment's service (composed once per
 * size, light and sky, and kept), then what changes: flames on the range,
 * smoke from a pan, plates under the lamps, the bell, the orders on the
 * rail, dirty plates and a spike of done orders, the cooks with their toques,
 * the apprentices, you, the waiter, and their labels.
 *
 * Wide tiles (a bar) see the whole kitchen; a medium tile sees the pass and
 * the range around it; a small tile, or an e-ink screen, the order that
 * waits longest as a ticket (see `paintTicket`).
 *
 * No flashes (WCAG 2.3.1): flames and smoke move, but nothing in them
 * changes its brightness much from one frame to the next.
 */
import type { Canvas, Formatters, Graphics, Localized, PluralForms, Theme } from '@kiosko/sdk';
import type * as Kit from '@loksly/lcd-canvas-kit';
import { lookOf } from './agents.ts';
import { ART, kitchenPicture, spriteOf, windowMask, type Needs, type Rect, type Who } from './art.ts';
import {
  APPRENTICE,
  BELL,
  BURNERS,
  CHEF,
  CHEF_POSE,
  COUNTER_TOP,
  FLOOR,
  LAMPS,
  LAMP_Y,
  OVERFLOW_AT,
  POSE,
  RAIL,
  SINK,
  SPIKE,
  STATIONS,
  WAITER,
  WAITER_POSE,
  WORLD,
  stationKind,
  type Activity,
  type Brigade,
  type Cook,
  type Pose,
} from './brigade.ts';
import { createCanvas } from './canvas.ts';
import { hashString } from './hash.ts';
import type { Lighting, Meal } from './service.ts';
import { subagentsOf, type SessionView } from './types.ts';
import { skyKey, type Sky } from './weather.ts';
import { ACTIVITY, COOKING, DISHES_OUT, MEAL, MORE_WAITING, PLATED, WITH_PR, WORDS } from './words.ts';

export type LabelMode = 'agent' | 'state' | 'none';
export type ChefState = 'calm' | 'phone';

export interface Leaver {
  id: string;
  x: number;
  pose: Pose;
  person: number;
}

/** What moves, frame by frame, in an animation (none: the still picture). */
export type Motion =
  | { kind: 'work'; t: number; i: number }
  | { kind: 'walk'; t: number; i: number; from: Record<string, { x: number; pose: Pose }>; gone: Leaver[] }
  | { kind: 'oido'; t: number; i: number }
  | { kind: 'rush'; t: number; i: number; fps: number; calls: string[] };

export interface Summary {
  served: number;
  withPr: number;
  waitedMs: number;
}

export interface SceneInput {
  brigade: Brigade;
  lighting: Lighting;
  meal: Meal;
  sky: Sky;
  labels: LabelMode;
  youName: string;
  chef: ChefState;
  /** Dirty plates by the sink and orders on the spike: the brigade's cost and tokens. */
  dishes: boolean;
  /** Cooks whose plate went to the dining room with a pull request a moment ago. */
  oido: string[];
  /** The service so far (the rush's last seconds). */
  summary?: Summary | null;
  now: number;
  theme: Theme;
  kit: typeof Kit;
  t: (text: Localized) => string;
  plural: (n: number, forms: Record<string, PluralForms>) => string;
  fmt: Formatters;
  motion?: Motion | undefined;
  view?: { id: string } | null;
}

// ---------- Geometry ----------

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** From the kitchen picture to the panel: `panel = o + world * s`. */
export interface Transform {
  s: number;
  ox: number;
  oy: number;
  /** A part of the kitchen only (a medium tile). */
  part: boolean;
}

/** The right edge of what a medium tile shows: just past you. */
const PART_RIGHT = 1660;
/** At least this much of the kitchen in a medium tile. */
const PART_SPAN = 720;

/** Wide enough for the whole kitchen? */
export function isWide(box: Pick<Box, 'w' | 'h'>): boolean {
  return box.w >= 480 && box.w / box.h >= 2;
}

/** Too small for the scene (a little screen, an ESP32's): the order that waits longest, as a ticket. */
export function isSmall(box: Pick<Box, 'w' | 'h'>): boolean {
  return !isWide(box) && (box.w < 300 || box.h < 170);
}

export function transformFor(box: Box): Transform {
  if (isWide(box)) {
    const s = Math.min(box.w / WORLD.w, box.h / WORLD.h);
    return { s, ox: Math.round(box.x + (box.w - WORLD.w * s) / 2), oy: Math.round(box.y + (box.h - WORLD.h * s) / 2), part: false };
  }
  const s = Math.max(box.h / WORLD.h, box.w / PART_SPAN);
  const vw = box.w / s;
  const x0 = Math.max(0, Math.min(WORLD.w - vw, PART_RIGHT - vw));
  const vh = box.h / s;
  // Taller than the picture's share: keep the floor in, crop the ceiling.
  const y0 = Math.max(0, Math.min(WORLD.h - vh, (WORLD.h - vh) * 0.8));
  return { s, ox: Math.round(box.x - x0 * s), oy: Math.round(box.y - y0 * s), part: true };
}

// ---------- Helpers ----------

export function alpha(color: string, a: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(color.trim());
  if (!m) return color;
  const n = parseInt(m[1]!, 16);
  return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
}

function roundRect(g: Graphics, x: number, y: number, w: number, h: number, r: number): void {
  const k = Math.max(0, Math.min(r, w / 2, h / 2));
  g.beginPath();
  g.moveTo(x + k, y);
  g.arcTo(x + w, y, x + w, y + h, k);
  g.arcTo(x + w, y + h, x, y + h, k);
  g.arcTo(x, y + h, x, y, k);
  g.arcTo(x, y, x + w, y, k);
  g.closePath();
}

/** A small number from a seed: the same for the same seed, everywhere. */
function noise(seed: number): number {
  let t = (seed + 0x6d2b79f5) >>> 0;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** Label text size at a scale (bars: 13 px at 1920 wide). */
export function labelSize(s: number): number {
  return Math.max(9, Math.round(13.5 * Math.min(1.6, Math.max(0.55, s))));
}

const frameOf = (m: Motion | undefined): number => (m && m.t > 0 && m.t < 1 ? m.i : -1);

// ---------- The composed kitchen ----------

interface Kept {
  key: string;
  canvas: Canvas;
}
const bases = new Map<string, Kept>();
const MAX_BASES = 2;
const lacking = new Set<string>();
const sizeOf = (box: Pick<Box, 'w' | 'h'>) => `${Math.max(1, Math.round(box.w))}x${Math.max(1, Math.round(box.h))}`;

/** Whether the last frame of every size had all its pictures (else it is painted again soon: see the widget's `redraw`). */
export function paintedWhole(): boolean {
  return lacking.size === 0;
}

/** The sizes composed and kept now (tests). */
export function keptSizes(): string[] {
  return [...bases.keys()];
}

export function forgetKept(): void {
  bases.clear();
  lacking.clear();
}

/** The kitchen of this light and sky at this tile's size: composed once, kept on the same canvas. */
function baseFor(input: SceneInput, box: Box, tr: Transform): Canvas | null {
  const w = Math.max(1, Math.round(box.w)), h = Math.max(1, Math.round(box.h));
  const size = `${w}x${h}`;
  const key = `${input.lighting}|${skyKey(input.sky)}|${tr.ox - box.x}|${tr.oy - box.y}|${tr.s.toFixed(4)}`;
  const kept = bases.get(size);
  if (kept) {
    bases.delete(size);
    bases.set(size, kept);
    if (kept.key === key) return kept.canvas;
  }
  const pic = kitchenPicture(input.lighting);
  const mask = input.sky.clouds > 0 || input.sky.fog > 0 ? windowMask() : null;
  if (!pic || ((input.sky.clouds > 0 || input.sky.fog > 0) && !mask)) return null;
  let k = kept;
  if (!k) {
    k = { key: '', canvas: createCanvas(w, h) };
    bases.set(size, k);
    while (bases.size > MAX_BASES) bases.delete(bases.keys().next().value!);
  }
  const g = k.canvas.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
  g.clearRect(0, 0, w, h);
  const x = tr.ox - box.x, y = tr.oy - box.y;
  g.imageSmoothingEnabled = tr.s < 1;
  g.imageSmoothingQuality = 'high';
  g.drawImage(pic, x, y, Math.round(WORLD.w * tr.s), Math.round(WORLD.h * tr.s));
  if (mask) {
    // Clouds and fog: the window's sky greyed, through its mask.
    const r = ART.window;
    const ww = Math.max(1, Math.round(r.w * tr.s)), wh = Math.max(1, Math.round(r.h * tr.s));
    const layer = createCanvas(ww, wh);
    const lg = layer.getContext('2d');
    const grey = input.lighting === 'day' ? '#9aa3ad' : '#2a3140';
    lg.fillStyle = alpha(grey, Math.min(0.8, input.sky.clouds * 0.55 + input.sky.fog * 0.5));
    lg.fillRect(0, 0, ww, wh);
    lg.globalCompositeOperation = 'destination-in';
    lg.drawImage(mask, 0, 0, ww, wh);
    g.drawImage(layer, Math.round(x + r.x * tr.s), Math.round(y + r.y * tr.s));
  }
  k.key = key;
  return k.canvas;
}

/** Rain or snow behind the street window (on a canvas the size of the window, through its mask). */
let fallCanvas: Canvas | null = null;
function paintFall(g: Graphics, input: SceneInput, tr: Transform, i: number): void {
  const { rain, snow } = input.sky;
  if ((rain <= 0 && snow <= 0) || input.lighting === 'closed') return;
  const mask = windowMask();
  if (!mask) return;
  const r = ART.window;
  const ww = Math.max(1, Math.round(r.w * tr.s)), wh = Math.max(1, Math.round(r.h * tr.s));
  if (!fallCanvas || fallCanvas.width !== ww || fallCanvas.height !== wh) fallCanvas = createCanvas(ww, wh);
  const fg = fallCanvas.getContext('2d');
  fg.globalCompositeOperation = 'source-over';
  fg.clearRect(0, 0, ww, wh);
  const n = Math.round((rain > 0 ? 70 * rain : 40 * snow) * Math.max(0.6, tr.s));
  const step = i < 0 ? 0 : i;
  fg.strokeStyle = input.lighting === 'day' ? 'rgba(80,100,135,0.75)' : 'rgba(170,190,220,0.7)';
  fg.fillStyle = 'rgba(245,248,255,0.9)';
  fg.lineWidth = Math.max(1, tr.s);
  for (let k = 0; k < n; k++) {
    const x0 = noise(k * 7 + 1) * ww;
    if (rain > 0) {
      const y = (noise(k * 13 + 2) * wh + step * wh * 0.21) % wh;
      fg.beginPath();
      fg.moveTo(x0, y);
      fg.lineTo(x0 - 3 * tr.s, y + 14 * tr.s);
      fg.stroke();
    } else {
      const y = (noise(k * 13 + 2) * wh + step * wh * 0.05) % wh;
      fg.fillRect(Math.round(x0 + Math.sin(step * 0.6 + k) * 2), Math.round(y), Math.max(1, Math.round(2 * tr.s)), Math.max(1, Math.round(2 * tr.s)));
    }
  }
  fg.globalCompositeOperation = 'destination-in';
  fg.drawImage(mask, 0, 0, ww, wh);
  g.drawImage(fallCanvas, Math.round(tr.ox + r.x * tr.s), Math.round(tr.oy + r.y * tr.s));
}

// ---------- Figures ----------

export interface Figure {
  id: string;
  who: Who;
  pose: number;
  x: number;
  floor: number;
  scale: number;
  alpha: number;
  flip: boolean;
  /** Bob up this much (world px): chopping, tossing the pan. */
  lift: number;
  cook: Cook | null;
  apprentice: boolean;
}

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

/** What a working cook bobs in frame `i` of a loop (none in the still picture). */
function bob(pose: number, i: number, seed: number): number {
  if (i < 0) return 0;
  if (pose === POSE.chop) return (i + seed) % 2 ? 2 : 0;
  if (pose === POSE.saute) return (i + seed) % 3 === 0 ? 3 : 0;
  if (pose === POSE.whisk) return (i + seed) % 2 ? 1 : 0;
  return 0;
}

/** The pose a cook at work takes in the rush, changing every few frames. */
function rushPose(c: Cook, i: number): Pose {
  if (c.place !== 'station' || c.activity === 'smoke') return c.pose;
  const k = Math.floor((i + c.slot * 2) / 4) % 3;
  if (stationKind(c.x) === 'range') return k === 2 ? POSE.whisk : POSE.saute;
  return k === 1 ? POSE.whisk : k === 2 ? POSE.plate : POSE.chop;
}

/** Everyone in the picture, as this frame shows them, back to front. */
export function figuresOf(input: Pick<SceneInput, 'brigade' | 'motion' | 'lighting' | 'chef' | 'oido'>): Figure[] {
  const m = input.motion;
  const i = frameOf(m);
  const out: Figure[] = [];
  for (const a of input.brigade.apprentices) {
    out.push({ id: a.id, who: { kind: 'cook', person: a.person }, pose: a.pose, x: a.x, floor: APPRENTICE.floor, scale: APPRENTICE.scale, alpha: 1, flip: false, lift: bob(a.pose, i, 1), cook: null, apprentice: true });
  }
  for (const c of input.brigade.cooks) {
    let x = c.x;
    let pose: number = c.pose;
    let a = 1;
    if (m?.kind === 'walk') {
      const f = m.from[c.id];
      const k = ease(m.t);
      if (f) {
        x = f.x + (c.x - f.x) * k;
        // On the way: standing, with what it carries.
        if (Math.abs(f.x - c.x) > 1 && m.t < 1) pose = c.place === 'pass' ? POSE.plate : POSE.towel;
      } else a = k;
    } else if (m?.kind === 'rush') pose = rushPose(c, i);
    out.push({ id: c.id, who: { kind: 'cook', person: c.person }, pose, x, floor: FLOOR, scale: 1, alpha: a, flip: false, lift: bob(pose, i, c.slot), cook: c, apprentice: false });
  }
  if (m?.kind === 'walk') {
    for (const g of m.gone) out.push({ id: g.id, who: { kind: 'cook', person: g.person }, pose: POSE.towel, x: g.x, floor: FLOOR, scale: 1, alpha: 1 - ease(m.t), flip: false, lift: 0, cook: null, apprentice: false });
  }
  // You, at the end of the pass, facing it.
  const waiting = input.brigade.queue.length > 0;
  let chefPose: number = input.chef === 'phone' ? CHEF_POSE.phone : waiting ? CHEF_POSE.ticket : CHEF_POSE.calm;
  if (m?.kind === 'oido' && m.t > 0 && m.t < 1) chefPose = CHEF_POSE.clap;
  if (m?.kind === 'rush' && input.chef !== 'phone') chefPose = m.t > 0.8 ? CHEF_POSE.clap : Math.floor(i / 6) % 2 ? CHEF_POSE.point : CHEF_POSE.shout;
  out.push({ id: '~chef', who: { kind: 'chef' }, pose: chefPose, x: CHEF.x, floor: FLOOR, scale: 1, alpha: 1, flip: true, lift: 0, cook: null, apprentice: false });
  // The waiter, in the dining room while it is open; out with a plate when one goes to it.
  if (input.lighting !== 'closed') {
    let wx: number = WAITER.x, wpose: number = WAITER_POSE.notes, flip = false;
    if (m?.kind === 'oido' && m.t > 0 && m.t < 1) {
      const k = Math.min(1, m.t / 0.75);
      wx = WAITER.from + (WAITER.x - 40 - WAITER.from) * ease(k);
      wpose = k < 1 ? WAITER_POSE.carry : WAITER_POSE.bow;
    } else if (m?.kind === 'rush') {
      // Back and forth between the pass and the tables.
      const p = (i % 48) / 48;
      const k = p < 0.5 ? p * 2 : 2 - p * 2;
      wx = WAITER.from + (WAITER.x - WAITER.from) * ease(k);
      wpose = p < 0.5 ? WAITER_POSE.carry : WAITER_POSE.walk;
      flip = p >= 0.5;
    }
    out.push({ id: '~waiter', who: { kind: 'waiter' }, pose: wpose, x: wx, floor: WAITER.floor, scale: WAITER.scale, alpha: 1, flip, lift: 0, cook: null, apprentice: false });
  }
  // Painted back to front: whoever stands further back (feet higher up) goes first, so the
  // waiter in the dining room passes behind you and the brigade, never over them.
  // (The sort is stable: the same depth keeps the order above.)
  return out.sort((a, b) => a.floor - b.floor);
}

/** Where a figure is on the panel (its sprite's box). */
export function figureRect(tr: Transform, f: Pick<Figure, 'who' | 'pose' | 'x' | 'floor' | 'scale' | 'lift'>): Rect & { hx: number; hw: number } {
  const sp = spriteOf(f.who, f.pose)?.sprite ?? ART.cooks[0]![0]!;
  const w = sp.w * tr.s * f.scale, h = sp.h * tr.s * f.scale;
  return { x: Math.round(tr.ox + f.x * tr.s - w / 2), y: Math.round(tr.oy + (f.floor - f.lift) * tr.s - h), w: Math.round(w), h: Math.round(h), hx: sp.hx * tr.s * f.scale, hw: sp.hw * tr.s * f.scale };
}

function paintFigure(g: Graphics, tr: Transform, f: Figure): boolean {
  const sp = spriteOf(f.who, f.pose);
  if (!sp?.picture || f.alpha <= 0) return !!sp?.picture;
  const r = figureRect(tr, f);
  g.save();
  g.globalAlpha = f.alpha;
  g.imageSmoothingEnabled = tr.s * f.scale < 1;
  if (f.flip) {
    g.translate(r.x + r.w, r.y);
    g.scale(-1, 1);
    g.drawImage(sp.picture, sp.sprite.x, sp.sprite.y, sp.sprite.w, sp.sprite.h, 0, 0, r.w, r.h);
  } else g.drawImage(sp.picture, sp.sprite.x, sp.sprite.y, sp.sprite.w, sp.sprite.h, r.x, r.y, r.w, r.h);
  g.restore();
  return true;
}

/** The toque on a cook's head: tall and pleated for a senior, a cook's for the rest, a low cap for a junior; its band in the agent's colour. */
function paintHat(g: Graphics, tr: Transform, f: Figure, rank: Cook['rank'] | 'apprentice', band: string): void {
  if (f.alpha <= 0) return;
  const r = figureRect(tr, f);
  const sitting = f.pose === POSE.rest;
  const H = (sitting ? 176 : r.h / (tr.s * f.scale)) * tr.s * f.scale;
  const cx = f.flip ? r.x + r.w - r.hx : r.x + r.hx;
  const w = Math.max(6, r.hw * 1.02);
  const top = r.y + H * 0.035;
  const tall = rank === 'senior' ? 0.2 : rank === 'normal' ? 0.12 : rank === 'junior' ? 0.055 : 0.045;
  const body = H * tall;
  const bandH = Math.max(2, H * 0.03);
  const white = '#f6f3ec', line = '#3b3a38';
  g.save();
  g.globalAlpha = f.alpha;
  g.lineWidth = Math.max(1, tr.s * f.scale);
  g.strokeStyle = line;
  if (rank === 'junior' || rank === 'apprentice') {
    // A low cap (paper for an apprentice).
    g.fillStyle = white;
    g.beginPath();
    g.moveTo(cx - w / 2, top + bandH);
    g.lineTo(cx - w / 2, top - body + bandH);
    g.quadraticCurveTo(cx, top - body - body * 0.6, cx + w / 2, top - body + bandH);
    g.lineTo(cx + w / 2, top + bandH);
    g.closePath();
    g.fill();
    g.stroke();
  } else {
    // A puffed top over a straight body, shaded on one side.
    const bw = w * 0.96;
    const rx = bw * (rank === 'senior' ? 0.62 : 0.58), ry = bw * 0.36;
    const cy = top - body + ry * 0.2;
    g.fillStyle = white;
    g.fillRect(Math.round(cx - bw / 2), Math.round(cy), Math.round(bw), Math.round(top + bandH - cy));
    g.strokeRect(Math.round(cx - bw / 2) + 0.5, Math.round(cy) + 0.5, Math.round(bw) - 1, Math.round(top + bandH - cy) - 1);
    g.beginPath();
    g.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
    g.fill();
    g.stroke();
    g.fillStyle = 'rgba(160,150,140,0.35)';
    g.beginPath();
    g.ellipse(cx + rx * 0.35, cy + ry * 0.15, rx * 0.5, ry * 0.6, 0, 0, Math.PI * 2);
    g.fill();
    g.fillRect(Math.round(cx + bw * 0.18), Math.round(cy + ry * 0.5), Math.round(bw * 0.3), Math.round(top - cy - ry * 0.5));
    if (rank === 'senior') {
      g.strokeStyle = 'rgba(59,58,56,0.45)';
      for (const k of [-0.25, 0, 0.25]) {
        g.beginPath();
        g.moveTo(cx + w * k, top - body * 0.85);
        g.lineTo(cx + w * k, top);
        g.stroke();
      }
    }
  }
  g.fillStyle = band;
  g.fillRect(Math.round(cx - w / 2), Math.round(top), Math.round(w), Math.round(bandH));
  g.restore();
}

// ---------- Things on the counters ----------

/** A plate of food, seen from the side. */
function paintPlate(g: Graphics, cx: number, y: number, s: number, seed: number, steam: number): void {
  const w = 30 * s;
  g.fillStyle = '#f4f2ee';
  g.beginPath();
  g.ellipse(cx, y - 2 * s, w / 2, 4 * s, 0, 0, Math.PI * 2);
  g.fill();
  g.strokeStyle = 'rgba(60,60,60,0.5)';
  g.lineWidth = Math.max(1, s * 0.8);
  g.stroke();
  const foods = ['#c4572e', '#e0a23a', '#5b8c3a', '#8a4b2a', '#d9c27a'];
  for (let k = 0; k < 3; k++) {
    g.fillStyle = foods[(seed + k * 2) % foods.length]!;
    g.beginPath();
    g.ellipse(cx + (k - 1) * 7 * s, y - 5 * s - (k === 1 ? 2 * s : 0), 5 * s, 3.5 * s, 0, 0, Math.PI * 2);
    g.fill();
  }
  if (steam >= 0) {
    g.strokeStyle = 'rgba(255,255,255,0.55)';
    g.lineWidth = Math.max(1, 1.5 * s);
    for (let k = -1; k <= 1; k += 2) {
      const ph = steam * 0.9 + k;
      g.beginPath();
      g.moveTo(cx + k * 6 * s, y - 10 * s);
      g.bezierCurveTo(cx + k * 6 * s + Math.sin(ph) * 4 * s, y - 16 * s, cx + k * 6 * s - Math.sin(ph) * 4 * s, y - 22 * s, cx + k * 6 * s, y - 28 * s);
      g.stroke();
    }
  }
}

/** A flame on a burner: blue at the root, warm at the tips; its tongues change height, not brightness. */
function paintFlame(g: Graphics, cx: number, y: number, s: number, size: number, i: number, seed: number): void {
  const tongues = 5;
  for (let k = 0; k < tongues; k++) {
    const x = cx + (k - (tongues - 1) / 2) * 4.5 * s;
    const h = (6 + 6 * size) * s * (0.7 + 0.5 * noise(seed * 31 + k * 7 + Math.max(0, i) * 13));
    g.fillStyle = 'rgba(70,120,255,0.85)';
    g.beginPath();
    g.ellipse(x, y - h * 0.18, 2.2 * s, h * 0.25, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = k % 2 ? 'rgba(255,150,40,0.9)' : 'rgba(255,200,70,0.9)';
    g.beginPath();
    g.moveTo(x - 2 * s, y - h * 0.3);
    g.quadraticCurveTo(x, y - h * 1.2, x + 2 * s, y - h * 0.3);
    g.closePath();
    g.fill();
  }
}

/** Grey smoke rising from a pan, slowly, and a little flame under it (no flash). */
function paintSmoke(g: Graphics, cx: number, y: number, s: number, t: number, seed: number): void {
  // A steady little flare in the pan.
  g.fillStyle = 'rgba(255,140,40,0.9)';
  g.beginPath();
  g.moveTo(cx - 9 * s, y);
  g.quadraticCurveTo(cx - 4 * s, y - 16 * s, cx, y - 22 * s);
  g.quadraticCurveTo(cx + 4 * s, y - 14 * s, cx + 9 * s, y);
  g.closePath();
  g.fill();
  g.fillStyle = 'rgba(255,220,90,0.9)';
  g.beginPath();
  g.ellipse(cx, y - 5 * s, 4 * s, 7 * s, 0, 0, Math.PI * 2);
  g.fill();
  for (let k = 0; k < 7; k++) {
    const p = (k / 7 + t * 0.35) % 1;
    const r = (7 + 20 * p) * s;
    const x = cx + Math.sin(p * 5 + seed) * 6 * s + p * 26 * s;
    const yy = y - 14 * s - p * 150 * s;
    g.fillStyle = `rgba(58,58,64,${(0.82 * (1 - p * 0.75)).toFixed(3)})`;
    g.beginPath();
    g.arc(x, yy, r, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = `rgba(150,150,156,${(0.6 * (1 - p)).toFixed(3)})`;
    g.lineWidth = Math.max(1, s);
    g.stroke();
  }
}

function paintBell(g: Graphics, tr: Transform, ringing: boolean, i: number): void {
  const s = tr.s;
  const x = tr.ox + BELL.x * s, y = tr.oy + BELL.y * s;
  const tilt = ringing && i >= 0 ? (i % 2 ? 0.28 : -0.28) : 0;
  g.save();
  g.translate(x, y);
  g.fillStyle = '#5a4520';
  g.fillRect(-9 * s, -2 * s, 18 * s, 3 * s);
  g.rotate(tilt);
  g.fillStyle = '#e6b53c';
  g.beginPath();
  g.moveTo(-9 * s, -2 * s);
  g.quadraticCurveTo(-9 * s, -15 * s, 0, -15 * s);
  g.quadraticCurveTo(9 * s, -15 * s, 9 * s, -2 * s);
  g.closePath();
  g.fill();
  g.fillStyle = '#fff2b0';
  g.fillRect(-1.5 * s, -19 * s, 3 * s, 4 * s);
  g.restore();
  if (ringing) {
    g.strokeStyle = 'rgba(255,214,90,0.95)';
    g.lineWidth = Math.max(1.5, 2 * s);
    const n = i >= 0 ? 1 + (i % 3) : 3;
    for (let k = 1; k <= n; k++) {
      g.beginPath();
      g.arc(x, y - 10 * s, (10 + k * 7) * s, -Math.PI * 0.85, -Math.PI * 0.6);
      g.stroke();
      g.beginPath();
      g.arc(x, y - 10 * s, (10 + k * 7) * s, -Math.PI * 0.4, -Math.PI * 0.15);
      g.stroke();
    }
  }
}

/** The heat lamps lit over the pass (while something waits there). */
function paintLampLight(g: Graphics, tr: Transform): void {
  const s = tr.s;
  for (const lx of LAMPS) {
    const x = tr.ox + lx * s, y = tr.oy + LAMP_Y * s;
    const grad = g.createLinearGradient(0, y, 0, tr.oy + (COUNTER_TOP + 6) * s);
    grad.addColorStop(0, 'rgba(255,150,60,0.55)');
    grad.addColorStop(1, 'rgba(255,120,40,0.12)');
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(x - 14 * s, y);
    g.lineTo(x + 14 * s, y);
    g.lineTo(x + 34 * s, tr.oy + (COUNTER_TOP + 4) * s);
    g.lineTo(x - 34 * s, tr.oy + (COUNTER_TOP + 4) * s);
    g.closePath();
    g.fill();
  }
}

/** Dirty plates by the sink (the brigade's cost: one for every 2 US dollars, up to 10) and done orders on the spike (one for every half a million tokens, up to 12). */
export function dishesOf(sessions: readonly SessionView[]): { plates: number; tickets: number } {
  let cost = 0, tokens = 0;
  for (const s of sessions) {
    if (typeof s.cost === 'number' && Number.isFinite(s.cost)) cost += Math.max(0, s.cost);
    if (typeof s.tokens === 'number' && Number.isFinite(s.tokens)) tokens += Math.max(0, s.tokens);
  }
  return { plates: Math.min(10, Math.ceil(cost / 2)), tickets: Math.min(12, Math.ceil(tokens / 500_000)) };
}

function paintDishes(g: Graphics, tr: Transform, n: { plates: number; tickets: number }): void {
  const s = tr.s;
  const sx = tr.ox + SINK.x * s, sy = tr.oy + SINK.y * s;
  for (let k = 0; k < n.plates; k++) {
    const y = sy - k * 4 * s;
    const dx = (noise(k * 5) - 0.5) * 4 * s;
    g.fillStyle = k % 2 ? '#e3e0da' : '#d4d0c8';
    g.beginPath();
    g.ellipse(sx + dx, y, 15 * s, 3 * s, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = 'rgba(140,90,50,0.6)';
    g.fillRect(sx + dx - 6 * s, y - 1 * s, 5 * s, 1.5 * s);
  }
  // The spike.
  const px = tr.ox + SPIKE.x * s, py = tr.oy + SPIKE.y * s;
  g.fillStyle = '#6b6b70';
  g.fillRect(px - 6 * s, py - 2 * s, 12 * s, 3 * s);
  g.fillRect(px - 0.75 * s, py - 46 * s, 1.5 * s, 44 * s);
  for (let k = 0; k < n.tickets; k++) {
    const y = py - 5 * s - k * 3.2 * s;
    g.save();
    g.translate(px, y);
    g.rotate((noise(k * 3 + 1) - 0.5) * 0.5);
    g.fillStyle = k % 3 ? '#f2ecd8' : '#fbf7ea';
    g.fillRect(-9 * s, -2 * s, 18 * s, 3 * s);
    g.restore();
  }
}

// ---------- Orders on the rail ----------

const TICKET = { w: 92, h: 86, gap: 4 } as const;
/** Orders the rail holds. */
export const RAIL_FIT = Math.floor((RAIL.x1 - RAIL.x0) / (TICKET.w + TICKET.gap));

function paintRail(g: Graphics, input: SceneInput, tr: Transform): void {
  const s = tr.s;
  const { theme, kit, t, fmt, now } = input;
  g.fillStyle = '#9ea3aa';
  g.fillRect(Math.round(tr.ox + RAIL.x0 * s), Math.round(tr.oy + RAIL.y * s), Math.round((RAIL.x1 - RAIL.x0) * s), Math.max(2, Math.round(4 * s)));
  const q = input.brigade.queue;
  const shown = q.slice(0, RAIL_FIT);
  shown.forEach(({ session, activity }, k) => {
    // The oldest at the right end, by you.
    const x = tr.ox + (RAIL.x1 - (k + 1) * (TICKET.w + TICKET.gap)) * s;
    const y = tr.oy + (RAIL.y + 3) * s;
    const w = TICKET.w * s, h = TICKET.h * s;
    const sway = (noise(hashString(session.session_id)) - 0.5) * 0.06;
    g.save();
    g.translate(x + w / 2, y);
    g.rotate(sway);
    g.translate(-w / 2, 0);
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.fillRect(2 * s, 2 * s, w, h);
    g.fillStyle = '#fbf6e6';
    g.fillRect(0, 0, w, h);
    g.fillStyle = lookOf(session.provider).color;
    g.fillRect(0, 0, w, 7 * s);
    g.fillStyle = '#6b6b70';
    g.fillRect(w / 2 - 4 * s, -3 * s, 8 * s, 6 * s);
    const pad = 6 * s;
    const big = { size: Math.round(24 * s), family: theme.fonts.sansBold, color: '#1d1b18' };
    const time = fmt.duration(Math.max(0, now - session.since));
    const tsz = kit.fitSize(g, time, w - pad * 2, big, Math.max(8, Math.round(12 * s)));
    kit.drawTracked(g, time, pad, 7 * s + tsz + 5 * s, { ...big, size: tsz });
    const f1 = { size: Math.max(8, Math.round(13 * s)), family: theme.fonts.sansBold, color: '#1d1b18' };
    const name = input.labels === 'none' ? lookOf(session.provider).name : session.project || lookOf(session.provider).name;
    kit.drawTracked(g, kit.truncate(g, name, w - pad * 2, f1), pad, h - 22 * s, f1);
    const f2 = { size: Math.max(8, Math.round(12 * s)), family: theme.fonts.sansBold, color: activity === 'question' ? '#b5520f' : '#b3261e' };
    kit.drawTracked(g, kit.truncate(g, t(ACTIVITY[activity]), w - pad * 2, f2), pad, h - 7 * s, f2);
    g.restore();
  });
  const more = q.length - shown.length;
  if (more > 0) pill(g, input, t(WORDS.more).replace('{n}', String(more)), tr.ox + (RAIL.x1 - shown.length * (TICKET.w + TICKET.gap) - 20) * s, tr.oy + (RAIL.y + 30) * s, labelSize(s), theme.colors.warn);
}

// ---------- Labels ----------

function pill(g: Graphics, input: Pick<SceneInput, 'theme' | 'kit'>, text: string, cx: number, cy: number, size: number, color: string): void {
  const { theme, kit } = input;
  const f = { size, family: theme.fonts.sansBold, color };
  const w = kit.measureTracked(g, text, f);
  const padX = Math.round(size * 0.45), padY = Math.round(size * 0.28);
  g.fillStyle = alpha(theme.colors.surface, 0.88);
  roundRect(g, Math.round(cx - w / 2 - padX), Math.round(cy - size / 2 - padY), Math.round(w + padX * 2), Math.round(size + padY * 2), Math.round(size * 0.4));
  g.fill();
  kit.drawTracked(g, text, Math.round(cx - w / 2), Math.round(cy + size * 0.36), f);
}

/** The second line of a cook's label. */
export function subLabelOf(c: Pick<Cook, 'session' | 'activity'>, input: Pick<SceneInput, 'labels' | 't' | 'fmt' | 'now'>): string {
  const state = input.t(ACTIVITY[c.activity]);
  if (c.activity === 'pass' || c.activity === 'question') return `${state} · ${input.fmt.duration(Math.max(0, input.now - c.session.since))}`;
  if (input.labels === 'agent') return lookOf(c.session.provider).name;
  return state;
}

function paintLabels(g: Graphics, input: SceneInput, tr: Transform, box: Box, figures: Figure[]): void {
  const { theme, kit } = input;
  const L = labelSize(tr.s);
  const cooks = figures.filter((f) => f.cook && f.alpha >= 1).sort((a, b) => a.x - b.x);
  cooks.forEach((f, k) => {
    const c = f.cook!;
    const claim = c.activity === 'pass' || c.activity === 'question';
    if (input.labels === 'none' && !claim) return;
    // Its order on the rail says it all, bigger.
    if (claim && c.slot < RAIL_FIT) return;
    const r = figureRect(tr, f);
    const hat = c.rank === 'senior' ? 0.2 : c.rank === 'normal' ? 0.16 : 0.08;
    const top = r.y - 176 * tr.s * hat - L * 0.9;
    // Every other one a line higher: neighbours' labels don't overlap.
    const lift = k % 2 ? L * 2.5 : 0;
    const maxW = Math.max(40, 150 * tr.s);
    const f1 = { size: L, family: theme.fonts.sansBold };
    const name = input.labels === 'none' ? lookOf(c.session.provider).name : c.session.project || lookOf(c.session.provider).name;
    const cx = Math.max(box.x + maxW / 2, Math.min(box.x + box.w - maxW / 2, r.x + r.w / 2));
    const cy = Math.max(box.y + L * 2.4, top - lift);
    pill(g, input, kit.truncate(g, name, maxW, f1), cx, cy - L * 1.25, L, theme.colors.ink);
    pill(g, input, kit.truncate(g, subLabelOf(c, input), maxW, { ...f1, size: Math.round(L * 0.9) }), cx, cy, Math.round(L * 0.9), claim ? theme.colors.warn : c.activity === 'smoke' ? theme.colors.alert : theme.colors.inkDim);
  });
}

function paintChefPlate(g: Graphics, input: SceneInput, tr: Transform, box: Box, chef: Figure | undefined): void {
  if (!chef) return;
  const r = figureRect(tr, chef);
  const L = labelSize(tr.s);
  const name = input.youName.trim() || input.t(WORDS.you);
  const text = input.chef === 'phone' ? `${name} · ${input.t(WORDS.onCall)}` : name;
  const cx = Math.max(box.x + 60, Math.min(box.x + box.w - 60, r.x + r.w / 2));
  pill(g, input, input.kit.truncate(g, text, Math.max(60, 200 * tr.s), { size: L, family: input.theme.fonts.sansBold }), cx, Math.max(box.y + L, r.y - L * 0.9), L, input.theme.colors.ink);
}

// ---------- The card a tap opens ----------

function paintCard(g: Graphics, input: SceneInput, tr: Transform, box: Box, c: Cook): void {
  const { theme, kit, t, fmt, now } = input;
  const s = Math.max(0.6, Math.min(1.4, tr.s));
  const L = Math.round(14 * s);
  const lines: [string, string][] = [];
  const look = lookOf(c.session.provider);
  lines.push([input.labels === 'none' ? look.name : c.session.project || look.name, theme.colors.ink]);
  lines.push([`${look.name}${c.session.model ? ` · ${c.session.model}` : ''}`, theme.colors.inkDim]);
  lines.push([`${t(ACTIVITY[c.activity])} · ${fmt.duration(Math.max(0, now - c.session.since))}`, c.activity === 'pass' || c.activity === 'question' ? theme.colors.warn : theme.colors.ink]);
  if (c.activity === 'smoke' && c.session.apiError) lines.push([c.session.apiError, theme.colors.alert]);
  const extra: string[] = [];
  if (typeof c.session.tokens === 'number') extra.push(`${Math.round(c.session.tokens / 1000).toLocaleString('en')}k tok`);
  if (typeof c.session.cost === 'number') extra.push(`$${c.session.cost.toFixed(2)}`);
  const n = subagentsOf(c.session);
  if (n) extra.push(`+${n}`);
  if (c.session.pr) extra.push(`PR #${c.session.pr.number}`);
  if (extra.length) lines.push([extra.join(' · '), theme.colors.inkDim]);
  const w = Math.min(box.w - 8, 300 * s);
  const h = lines.length * L * 1.45 + L;
  const f = figureRect(tr, { who: { kind: 'cook', person: c.person }, pose: c.pose, x: c.x, floor: FLOOR, scale: 1, lift: 0 });
  const x = Math.max(box.x + 4, Math.min(box.x + box.w - w - 4, f.x + f.w / 2 - w / 2));
  const y = Math.max(box.y + 4, Math.min(box.y + box.h - h - 4, f.y - h - 6));
  g.fillStyle = alpha(theme.colors.surface, 0.95);
  roundRect(g, x, y, w, h, 8 * s);
  g.fill();
  g.fillStyle = look.color;
  g.fillRect(x, y + 6 * s, 4 * s, h - 12 * s);
  lines.forEach(([text, color], k) => {
    const font = { size: k === 0 ? Math.round(L * 1.1) : L, family: k === 0 ? theme.fonts.sansBold : theme.fonts.sans, color };
    kit.drawTracked(g, kit.truncate(g, text, w - 20 * s, font), x + 12 * s, y + L * 1.2 + k * L * 1.45, font);
  });
}

// ---------- The small view: a ticket ----------

/** The order that waits longest, as a ticket: for little screens and e-ink. */
export function paintTicket(g: Graphics, box: Box, input: SceneInput): void {
  const { theme, kit, t, fmt, now, plural } = input;
  const ink = theme.id.startsWith('ink');
  g.save();
  g.beginPath();
  g.rect(box.x, box.y, box.w, box.h);
  g.clip();
  const paper = ink ? theme.colors.bg : '#fbf6e6';
  const text = ink ? theme.colors.ink : '#1d1b18';
  const dim = ink ? theme.colors.inkDim : '#5c574c';
  g.fillStyle = ink ? theme.colors.bg : theme.colors.bg;
  g.fillRect(box.x, box.y, box.w, box.h);
  const m = Math.max(3, Math.round(Math.min(box.w, box.h) * 0.04));
  const x = box.x + m, y = box.y + m, w = box.w - m * 2, h = box.h - m * 2;
  g.fillStyle = paper;
  g.fillRect(x, y, w, h);
  if (ink) {
    g.strokeStyle = text;
    g.lineWidth = 2;
    g.strokeRect(x + 1, y + 1, w - 2, h - 2);
  }
  const q = input.brigade.queue;
  const first = q[0];
  const pad = Math.round(Math.max(4, w * 0.05));
  const head = Math.max(10, Math.round(h * 0.13));
  // The header: a bell when something waits.
  const hf = { size: head, family: theme.fonts.sansBold, color: first ? (ink ? text : '#b3261e') : dim };
  const title = first ? t(ACTIVITY[first.activity]) : t(WORDS.nothing);
  hf.size = kit.fitSize(g, title, w - pad * 2 - (first ? head * 1.4 : 0), hf, Math.max(8, Math.round(head * 0.4)));
  let hx = x + pad;
  if (first) {
    const b = head;
    g.fillStyle = ink ? text : '#d39a1c';
    g.beginPath();
    g.moveTo(hx, y + pad + b);
    g.quadraticCurveTo(hx, y + pad, hx + b / 2, y + pad);
    g.quadraticCurveTo(hx + b, y + pad, hx + b, y + pad + b);
    g.closePath();
    g.fill();
    hx += b + Math.round(b * 0.4);
  }
  kit.drawTracked(g, kit.truncate(g, title, x + w - pad - hx, hf), hx, y + pad + head * 0.9, hf);
  g.fillStyle = dim;
  g.fillRect(x + pad, y + pad + head * 1.35, w - pad * 2, Math.max(1, Math.round(h * 0.008)));
  const counts = (() => {
    const c = input.brigade.cooks;
    const cooking = c.filter((k) => k.activity === 'cook' || k.activity === 'think' || k.activity === 'smoke').length;
    const plated = c.filter((k) => k.activity === 'plated').length;
    return [cooking ? plural(cooking, COOKING) : '', plated ? plural(plated, PLATED) : ''].filter(Boolean).join(' · ');
  })();
  const foot = Math.max(9, Math.round(h * 0.1));
  const ff = { size: foot, family: theme.fonts.sans, color: dim };
  if (counts) ff.size = kit.fitSize(g, counts, w - pad * 2, ff, Math.max(8, Math.round(foot * 0.6)));
  if (counts) kit.drawTracked(g, kit.truncate(g, counts, w - pad * 2, ff), x + pad, y + h - pad, ff);
  const top = y + pad + head * 1.6;
  const bottom = y + h - pad - (counts ? foot * 1.4 : 0);
  if (first) {
    const name = input.labels === 'none' ? lookOf(first.session.provider).name : first.session.project || lookOf(first.session.provider).name;
    const room = bottom - top;
    const nf = { size: Math.round(room * 0.36), family: theme.fonts.sansBold, color: text };
    const ns = kit.fitSize(g, name, w - pad * 2, nf, Math.max(9, Math.round(room * 0.08)));
    kit.drawTracked(g, kit.truncate(g, name, w - pad * 2, { ...nf, size: ns }), x + pad, top + ns, { ...nf, size: ns });
    const time = t(WORDS.waited).replace('{t}', fmt.duration(Math.max(0, now - first.session.since)));
    const tf = { size: Math.round(room * 0.24), family: theme.fonts.sansBold, color: ink ? text : '#b3261e' };
    const ts = kit.fitSize(g, time, w - pad * 2, tf, 8);
    kit.drawTracked(g, kit.truncate(g, time, w - pad * 2, { ...tf, size: ts }), x + pad, top + ns + ts * 1.3, { ...tf, size: ts });
    if (q.length > 1) {
      const mf = { size: Math.max(8, Math.round(room * 0.15)), family: theme.fonts.sans, color: dim };
      kit.drawTracked(g, kit.truncate(g, plural(q.length - 1, MORE_WAITING), w - pad * 2, mf), x + pad, Math.min(bottom, top + ns + ts * 1.3 + mf.size * 1.5), mf);
    }
  } else {
    const msg = input.brigade.cooks.length ? '' : t(WORDS.emptyKitchen);
    if (msg) {
      const mf = { size: Math.max(9, Math.round((bottom - top) * 0.22)), family: theme.fonts.sans, color: dim };
      kit.drawTracked(g, kit.truncate(g, msg, w - pad * 2, mf), x + pad, top + mf.size * 1.3, mf);
    }
  }
  g.restore();
}

// ---------- The rush's extras ----------

/** Orders flying from the back door to the rail, one every two seconds. */
function paintFlyingTickets(g: Graphics, tr: Transform, i: number, fps: number): void {
  const s = tr.s;
  const every = Math.round(fps * 2);
  const travel = Math.round(fps * 1.6);
  for (let k = 0; k < 3; k++) {
    const start = Math.floor(i / every) * every - k * every;
    const p = (i - start) / travel;
    if (p < 0 || p > 1) continue;
    const x0 = 160, y0 = 160, x1 = RAIL.x0 + 40 + (noise(start) * 180), y1 = RAIL.y + 30;
    const x = x0 + (x1 - x0) * p;
    const y = y0 + (y1 - y0) * p - Math.sin(p * Math.PI) * 70;
    g.save();
    g.translate(tr.ox + x * s, tr.oy + y * s);
    g.rotate(p * Math.PI * 2);
    g.fillStyle = '#fbf6e6';
    g.fillRect(-10 * s, -13 * s, 20 * s, 26 * s);
    g.fillStyle = '#c0392b';
    g.fillRect(-10 * s, -13 * s, 20 * s, 4 * s);
    g.restore();
  }
}

/** Diners clapping in the dining room: little bursts over the tables. */
function paintApplause(g: Graphics, tr: Transform, i: number): void {
  const s = tr.s;
  const spots = [[1640, 205], [1700, 230], [1755, 215], [1820, 240], [1880, 225], [1590, 240]] as const;
  g.strokeStyle = 'rgba(255,226,120,0.95)';
  g.lineWidth = Math.max(1.5, 2 * s);
  spots.forEach(([x, y], k) => {
    if ((i + k) % 2) return;
    const cx = tr.ox + x * s, cy = tr.oy + y * s;
    for (let a = 0; a < 4; a++) {
      const ang = -Math.PI / 2 + (a - 1.5) * 0.5;
      g.beginPath();
      g.moveTo(cx + Math.cos(ang) * 5 * s, cy + Math.sin(ang) * 5 * s);
      g.lineTo(cx + Math.cos(ang) * 11 * s, cy + Math.sin(ang) * 11 * s);
      g.stroke();
    }
  });
}

function paintBubble(g: Graphics, input: SceneInput, text: string, cx: number, bottom: number, size: number, box: Box): void {
  const { theme, kit } = input;
  const f = { size, family: theme.fonts.sansBold, color: '#1d1b18' };
  const t = kit.truncate(g, text, box.w * 0.4, f);
  const w = kit.measureTracked(g, t, f) + size * 1.2;
  const h = size * 1.8;
  const x = Math.max(box.x + 2, Math.min(box.x + box.w - w - 2, cx - w / 2));
  const y = Math.max(box.y + 2, bottom - h - size * 0.5);
  g.fillStyle = '#fffdf5';
  roundRect(g, x, y, w, h, size * 0.5);
  g.fill();
  g.beginPath();
  g.moveTo(Math.min(x + w - 6, Math.max(x + 6, cx - 5)), y + h - 1);
  g.lineTo(Math.min(x + w - 2, Math.max(x + 10, cx + 5)), y + h - 1);
  g.lineTo(cx, y + h + size * 0.5);
  g.closePath();
  g.fill();
  kit.drawTracked(g, t, x + size * 0.6, y + size * 1.25, f);
}

function paintSummary(g: Graphics, input: SceneInput, box: Box, sum: Summary, k: number): void {
  const { theme, kit, t, plural, fmt } = input;
  const L = Math.max(12, Math.round(Math.min(box.h * 0.075, box.w * 0.03)));
  const lines: [string, number, string][] = [
    [t(WORDS.summary), Math.round(L * 1.3), theme.colors.ink],
    [plural(sum.served, DISHES_OUT), L, theme.colors.ink],
    ...(sum.withPr ? ([[plural(sum.withPr, WITH_PR), L, theme.colors.inkDim]] as [string, number, string][]) : []),
    [sum.waitedMs >= 60_000 ? t(WORDS.youWaited).replace('{t}', fmt.duration(sum.waitedMs)) : t(WORDS.nobodyWaited), L, sum.waitedMs >= 60_000 ? theme.colors.warn : theme.colors.ok],
  ];
  const w = Math.min(box.w * 0.6, Math.max(...lines.map(([s, size]) => kit.measureTracked(g, s, { size, family: theme.fonts.sansBold }))) + L * 3);
  const h = lines.reduce((a, [, size]) => a + size * 1.5, 0) + L;
  const x = box.x + (box.w - w) / 2, y = box.y + box.h * 0.12;
  g.save();
  g.globalAlpha = k;
  g.fillStyle = alpha(theme.colors.surface, 0.93);
  roundRect(g, x, y, w, h, L * 0.6);
  g.fill();
  let yy = y + L * 0.5;
  for (const [s, size, color] of lines) {
    yy += size * 1.5;
    const f = { size, family: theme.fonts.sansBold, color };
    const tt = kit.truncate(g, s, w - L * 2, f);
    kit.drawTracked(g, tt, x + w / 2 - kit.measureTracked(g, tt, f) / 2, yy - size * 0.35, f);
  }
  g.restore();
}

// ---------- The whole scene ----------

/** The pictures a frame needs decoded. */
export function needsOf(input: Pick<SceneInput, 'brigade' | 'lighting' | 'sky' | 'motion'>): Needs {
  const cooks = new Set<number>();
  for (const c of input.brigade.cooks) cooks.add(c.person);
  for (const a of input.brigade.apprentices) cooks.add(a.person);
  if (input.motion?.kind === 'walk') for (const g of input.motion.gone) cooks.add(g.person);
  return {
    lighting: input.lighting,
    window: input.lighting !== 'closed' && (input.sky.clouds > 0 || input.sky.fog > 0 || input.sky.rain > 0 || input.sky.snow > 0),
    cooks: [...cooks].sort((a, b) => a - b),
    chef: true,
    waiter: input.lighting !== 'closed',
  };
}

/** Where the cooks are in this frame, for taps. */
export function hitRects(input: Pick<SceneInput, 'brigade' | 'motion' | 'lighting' | 'chef' | 'oido'>, box: Box): { id: string; rect: Rect }[] {
  const tr = transformFor(box);
  return figuresOf(input)
    .filter((f) => f.cook)
    .map((f) => ({ id: f.id, rect: figureRect(tr, f) }));
}

/** Paints the kitchen (or, on a small tile or e-ink, the ticket) into `box`. */
export function paintScene(g: Graphics, box: Box, input: SceneInput): void {
  if (isSmall(box) || input.theme.id.startsWith('ink')) {
    paintTicket(g, box, input);
    return;
  }
  const tr = transformFor(box);
  const { theme } = input;
  const band = ART.kitchens[input.lighting]?.band ?? ['#101722', '#101722'];
  g.save();
  g.beginPath();
  g.rect(box.x, box.y, box.w, box.h);
  g.clip();
  g.fillStyle = band[0];
  g.fillRect(box.x, box.y, box.w, Math.ceil(box.h / 2));
  g.fillStyle = band[1];
  g.fillRect(box.x, box.y + Math.floor(box.h / 2), box.w, Math.ceil(box.h / 2));
  const size = sizeOf(box);
  const base = baseFor(input, box, tr);
  if (!base) {
    lacking.add(size);
    g.restore();
    return;
  }
  g.drawImage(base, box.x, box.y);
  const m = input.motion;
  const i = frameOf(m);
  const t = m && m.t > 0 && m.t < 1 ? m.t : 0;
  const rush = m?.kind === 'rush';
  paintFall(g, input, tr, i);
  const s = tr.s;
  const b = input.brigade;
  // Flames under the burners where someone cooks at the range; smoke where an answer failed.
  const atRange = b.cooks.filter((c) => c.place === 'station' && stationKind(c.x) === 'range' && (c.activity === 'cook' || c.activity === 'think' || c.activity === 'smoke' || rush));
  BURNERS.forEach((bx, k) => {
    const near = atRange.find((c) => Math.abs(c.x - bx) < 60);
    if (near || (rush && b.cooks.length)) paintFlame(g, tr.ox + bx * s, tr.oy + (COUNTER_TOP + 1) * s, s, rush ? 1 : near?.activity === 'think' ? 0.3 : 0.6, i, k + 1);
  });
  if (input.dishes) paintDishes(g, tr, dishesOf(b.cooks.map((c) => c.session)));
  const waiting = b.queue.length > 0;
  if (waiting) paintLampLight(g, tr);
  // Plates on the pass under the lamps (the oldest by you), and plates ready by those who finished.
  b.queue.slice(0, LAMPS.length).forEach((q, k) => paintPlate(g, tr.ox + LAMPS[LAMPS.length - 1 - k]! * s, tr.oy + COUNTER_TOP * s, s, hashString(q.session.session_id), i >= 0 ? i + k : -1));
  for (const c of b.cooks) if (c.activity === 'plated' && !input.oido.includes(c.id)) paintPlate(g, tr.ox + (c.x + 48) * s, tr.oy + COUNTER_TOP * s, s, hashString(c.id), -1);
  paintBell(g, tr, waiting, i);
  // People: apprentices behind, then the brigade, you and the waiter.
  const figures = figuresOf(input);
  let whole = true;
  for (const f of figures) {
    if (!paintFigure(g, tr, f)) whole = false;
    if (f.cook) paintHat(g, tr, f, f.cook.rank, lookOf(f.cook.session.provider).color);
    else if (f.apprentice) paintHat(g, tr, f, 'apprentice', '#d8d2c4');
  }
  for (const f of figures) {
    if (f.cook?.activity !== 'smoke' || f.alpha <= 0) continue;
    const r = figureRect(tr, f);
    paintSmoke(g, r.x + r.w * 0.86, r.y + r.h * 0.6, s, m ? t : 0.3, f.cook.slot);
  }
  // The night shift: the brigade in the same dim light as the closed kitchen.
  if (input.lighting === 'closed') {
    g.fillStyle = 'rgba(12,22,48,0.28)';
    g.fillRect(box.x, box.y, box.w, box.h);
  }
  // Steam off the stockpot while the range works.
  if (atRange.length && i >= 0) {
    g.strokeStyle = 'rgba(255,255,255,0.5)';
    g.lineWidth = Math.max(1, 2 * s);
    for (let k = 0; k < 3; k++) {
      const p = ((i / 6 + k / 3) % 1);
      const x = tr.ox + (802 + Math.sin(p * 6 + k) * 6) * s, y = tr.oy + (236 - p * 60) * s;
      g.beginPath();
      g.arc(x, y, (4 + p * 8) * s, 0, Math.PI * 2);
      g.stroke();
    }
  }
  paintRail(g, input, tr);
  if (rush && i >= 0) paintFlyingTickets(g, tr, i, m.fps);
  // The service, top right.
  const L = labelSize(s);
  const mealX = tr.ox + 1800 * s;
  if (mealX < box.x + box.w - 30) pill(g, input, input.t(MEAL[input.meal]), Math.min(mealX, box.x + box.w - 80 * s), tr.oy + 24 * s + L / 2, Math.round(L * 0.9), theme.colors.inkDim);
  const chef = figures.find((f) => f.id === '~chef');
  if (m?.kind === 'oido' && t > 0 && t < 1) {
    for (const id of input.oido) {
      const f = figures.find((x) => x.id === id);
      if (f) paintBubble(g, input, input.t(WORDS.oido), figureRect(tr, f).x + figureRect(tr, f).w / 2, figureRect(tr, f).y - 4, L, box);
    }
    if (chef) paintBubble(g, input, input.t(WORDS.oido), figureRect(tr, chef).x + figureRect(tr, chef).w / 2, figureRect(tr, chef).y - 2, L, box);
  }
  if (rush && i >= 0 && chef && m.t <= 0.8) {
    const calls = m.calls.length ? m.calls : [''];
    const call = calls[Math.floor(i / 12) % calls.length]!;
    const text = call ? input.t(WORDS.marching).replace('{p}', call) : input.t(WORDS.rush);
    const r = figureRect(tr, chef);
    paintBubble(g, input, text, r.x + r.w / 2 - 40 * s, r.y - 2, Math.round(L * 1.15), box);
  }
  if (!tr.part) {
    paintLabels(g, input, tr, box, figures);
    paintChefPlate(g, input, tr, box, input.chef === 'phone' ? chef : undefined);
    for (const c of b.cooks) {
      const n = b.apprenticesMore[c.id];
      if (n) pill(g, input, `+${n}`, tr.ox + (c.x + 2 * 50) * s, tr.oy + (FLOOR - 40) * s, Math.max(9, Math.round(L * 0.8)), theme.colors.ink);
    }
    for (const place of ['station', 'pass', 'rest'] as const) {
      const n = b.overflow[place];
      if (n > 0) pill(g, input, input.t(WORDS.more).replace('{n}', String(n)), tr.ox + OVERFLOW_AT[place] * s, tr.oy + (FLOOR - 200) * s, L, place === 'pass' ? theme.colors.warn : theme.colors.ink);
    }
  }
  if (tr.part) paintLabels(g, input, tr, box, figures.filter((f) => f.cook && (f.cook.place === 'pass' || figureRect(tr, f).x > box.x)));
  if (rush && i >= 0) {
    const end = Math.max(0, (m.t - 0.8) / 0.2);
    if (end > 0) {
      paintApplause(g, tr, i);
      if (input.summary) paintSummary(g, input, box, input.summary, Math.min(1, end * 3));
    }
    if (m.t < 0.12) {
      const k = m.t < 0.08 ? 1 : (0.12 - m.t) / 0.04;
      g.save();
      g.globalAlpha = k;
      pill(g, input, input.t(WORDS.rush), box.x + box.w / 2, box.y + Math.max(L * 1.6, box.h * 0.1), Math.round(L * 1.8), theme.colors.warn);
      g.restore();
    }
  }
  const chosen = input.view ? b.cooks.find((c) => c.id === input.view!.id) : undefined;
  if (chosen) paintCard(g, input, tr, box, chosen);
  g.restore();
  if (whole) lacking.delete(size);
  else lacking.add(size);
}

/** The stations' x (scripts, tests). */
export { STATIONS };
/** For the activity of a ticket: claims are warn, smoke alert (tests). */
export type { Activity };
