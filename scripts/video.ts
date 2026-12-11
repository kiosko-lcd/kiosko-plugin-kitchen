/**
 * The demo video: a minute in the kitchen with made-up sessions (made-up
 * projects, no real folders), through every state: orders arrive, the
 * brigade works, the bell for a permission, the chef sees to it, a plate
 * with a pull request goes out to the dining room, a pan smokes on an API
 * error, rush hour, and closing time. Writes raw RGBA frames to stdout for
 * ffmpeg (see scripts/video.sh); the clock runs sixty times faster, so the
 * waits on the rail count up.
 *
 *   node scripts/video.ts [width] [height] [fps] [from s] [to s] | ffmpeg -f rawvideo …
 */
import { brigadeFor } from '../src/index.ts';
import { session } from '../src/demo.ts';
import type { Brigade, Pose } from '../src/brigade.ts';
import type { Motion } from '../src/scene.ts';
import type { SessionView } from '../src/types.ts';
import { DEFAULTS, paint, prepare } from './paint.ts';

const W = Number(process.argv[2] ?? 1920);
const H = Number(process.argv[3] ?? 462);
const FPS = Number(process.argv[4] ?? 12);
const FROM = Number(process.argv[5] ?? 0);
const TO = Number(process.argv[6] ?? 60);
const START = Date.parse('2026-12-09T13:05:00');
/** Seconds of the clock for each second of video. */
const SPEED = 60;
const RUSH = [42, 54] as const;
const PR = { url: 'https://example.com/acme/reviews/pull/17', number: 17, repo: 'acme/reviews' };

/** The sessions at second `T` of the video. */
function sessionsAt(T: number): SessionView[] {
  const now = START + T * SPEED * 1000;
  // A session that started at video second `at`, in state `state` since video second `since`.
  const s = (id: string, provider: string, project: string, at: number, state: SessionView['state'], since: number, extra: Partial<SessionView> = {}): SessionView => ({
    ...session(now, `demo-${id}`, provider, project, state, 0, extra),
    started: START + at * SPEED * 1000,
    since: START + since * SPEED * 1000,
    updated: now - 5_000,
  });
  const out: SessionView[] = [];
  const closing = T >= 54;
  if (T >= 4 && !closing) {
    const st = T >= 14 && T < 22 ? 'permission' : T < 7 ? 'idle' : 'active';
    out.push(s('menu', 'claude', 'menu-app', 4, st, st === 'permission' ? 14 : st === 'active' ? (T >= 22 ? 22 : 7) : 4, { model: 'claude-opus-5-5', detail: st === 'permission' ? 'Bash: npm publish' : 'Edit: src/menu.ts', event: st === 'permission' ? 'PermissionRequest' : 'PreToolUse', tokens: 400_000 + T * 30_000, cost: T * 0.12 }));
  }
  if (T >= 5 && !closing) out.push(s('orders', 'claude', 'orders-api', 5, T < 7 ? 'idle' : 'active', 7, { model: 'claude-sonnet-5-5', detail: 'Edit: src/orders.ts', ...(T >= 10 && T < 40 ? { subagents: T < 16 ? 1 : 3 } : {}), tokens: 200_000 + T * 40_000, cost: T * 0.1 }));
  if (T >= 6 && !closing) {
    const q = T >= 17 && T < 24;
    out.push(s('pay', 'codex', 'payments', 6, q ? 'waiting' : T < 8 ? 'idle' : 'active', q ? 17 : 8, { model: 'gpt-5-codex', detail: 'shell: npm test', event: T >= 8 && T < 12 ? 'UserPromptSubmit' : 'PreToolUse', tokens: 100_000 + T * 20_000, cost: T * 0.05 }));
  }
  if (T >= 26 && T < 36) out.push(s('reviews', 'opencode', 'reviews', 26, T < 28 ? 'active' : 'ready', T < 28 ? 26 : 28, { detail: 'Done', event: T < 28 ? 'PreToolUse' : 'Stop', ...(T >= 28 ? { pr: PR } : {}) }));
  if (T >= 33 && !closing) out.push(s('recipes', 'gemini', 'recipes', 33, T >= 35 && T < 40 ? 'waiting' : 'active', T >= 35 && T < 40 ? 35 : 33, { model: 'gemini-3-pro', detail: 'Edit: recipes.md', ...(T >= 35 && T < 40 ? { apiError: 'overloaded', event: 'Stop' } : {}) }));
  if (T >= 41 && !closing) {
    out.push(s('data', 'claude', 'analytics', 41, 'active', 41, { model: 'claude-haiku-5-5', subagents: 2 }));
    out.push(s('site', 'agy', 'website', 41, 'active', 41, { event: 'UserPromptSubmit' }));
    out.push(s('book', 'kimi', 'bookings', 41, 'active', 41, { model: 'kimi-k2' }));
  }
  if (T >= 41) out.push(s('stock', 'qwen', 'stock', 41, 'active', 41, { model: 'qwen2.5-coder:7b', ...(closing ? { failStreak: 3 } : {}) }));
  return out;
}

const sourcesAt = (T: number) => ({ 'agents/sessions': { sessions: sessionsAt(T), zombieMs: 15 * 60_000 }, 'weather/current': { code: T < 30 ? 2 : 61 } });
const optionsAt = (T: number) => ({ ...DEFAULTS, service: T >= 54 ? 'closed' : 'lunch' });
const nowAt = (T: number) => START + T * SPEED * 1000;

const positions = (b: Brigade) => new Map(b.cooks.map((c) => [c.id, { x: c.x, pose: c.pose, person: c.person }]));

await prepare();
let walk: { at: number; from: Record<string, { x: number; pose: Pose }>; gone: { id: string; x: number; pose: Pose; person: number }[] } | null = null;
let oidoAt = -1;
let prev: Brigade | null = null;
const total = Math.round((TO - FROM) * FPS);
for (let f = 0; f < total; f++) {
  const T = FROM + f / FPS;
  const sources = sourcesAt(T);
  const options = optionsAt(T);
  const now = nowAt(T);
  const b = brigadeFor(sources, options as never, now);
  if (prev) {
    const was = positions(prev);
    const is = positions(b);
    const moved = [...is].some(([id, p]) => !was.has(id) || Math.abs(was.get(id)!.x - p.x) > 1) || [...was.keys()].some((id) => !is.has(id));
    if (moved) {
      walk = { at: T, from: Object.fromEntries([...was].map(([id, p]) => [id, { x: p.x, pose: p.pose }])), gone: [...was].filter(([id]) => !is.has(id)).map(([id, p]) => ({ id, ...p })) };
    }
    if (b.cooks.some((c) => c.session.pr && c.activity === 'plated') && !prev.cooks.some((c) => c.session.pr && c.activity === 'plated')) oidoAt = T;
  }
  prev = b;
  const i = Math.floor(T * 6);
  let motion: Motion;
  if (T >= RUSH[0] && T < RUSH[1]) motion = { kind: 'rush', t: Math.min(0.999, (T - RUSH[0]) / (RUSH[1] - RUSH[0])), i, fps: 6, calls: ['orders-api', 'menu-app', 'analytics', 'bookings', 'payments'] };
  else if (oidoAt >= 0 && T - oidoAt < 4) motion = { kind: 'oido', t: Math.max(0.01, (T - oidoAt) / 4), i };
  else if (walk && T - walk.at < 1.6) motion = { kind: 'walk', t: Math.max(0.01, (T - walk.at) / 1.6), i, from: walk.from, gone: walk.gone };
  else motion = { kind: 'work', t: 0.5, i };
  const c = paint({ width: W, height: H, now, sources, options, locale: process.env.LOCALE ?? 'es', motion, summary: { served: 9, withPr: 3, waitedMs: 31 * 60_000 }, patch: (inp) => ({ ...inp, oido: oidoAt >= 0 && T - oidoAt < 4 ? inp.brigade.cooks.filter((k) => k.session.pr).map((k) => k.id) : [] }) });
  const data = c.data();
  if (!process.stdout.write(data)) await new Promise((r) => process.stdout.once('drain', r));
}
