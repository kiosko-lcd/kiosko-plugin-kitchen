/**
 * The restaurant's day: which service it is by the clock (breakfast, lunch,
 * the quiet afternoon, dinner, closed at night) and so which picture of the
 * dining room; and the service's tally (`kitchen/service`): plates out
 * today, how many went to the dining room with a pull request, and how long
 * the brigade waited for you at the pass, counted from the sessions'
 * changes of state and kept in the data folder until the day ends.
 */
import { activityOf, claims } from './brigade.ts';
import type { SessionView } from './types.ts';

export type Meal = 'breakfast' | 'lunch' | 'afternoon' | 'dinner' | 'closed';
export type Lighting = 'day' | 'evening' | 'closed';

/** The service at this local hour (minutes after midnight). */
export function mealAt(minutes: number): Meal {
  const h = minutes / 60;
  if (h >= 6.5 && h < 11.5) return 'breakfast';
  if (h >= 11.5 && h < 16.5) return 'lunch';
  if (h >= 16.5 && h < 19.5) return 'afternoon';
  if (h >= 19.5 && h < 23.75) return 'dinner';
  return 'closed';
}

export function mealOf(now: number): Meal {
  const d = new Date(now);
  return mealAt(d.getHours() * 60 + d.getMinutes());
}

/** The picture of each service: the dining room lit by day, by the evening's lamps, or closed. */
export function lightingOf(meal: Meal): Lighting {
  return meal === 'dinner' ? 'evening' : meal === 'closed' ? 'closed' : 'day';
}

export interface Tally {
  /** The local day it counts (YYYY-MM-DD). */
  day: string;
  /** Turns finished today (a session going to `ready`). */
  served: number;
  /** Of those, with a pull request. */
  withPr: number;
  /** Time the brigade spent at the pass today (ms), counted when each left it. */
  waitedMs: number;
  /** What each session was doing at the last look: whether at the pass, and since when. */
  last: Record<string, { pass: boolean; ready: boolean; since: number }>;
}

export function dayOf(now: number): string {
  const d = new Date(now);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export function emptyTally(now: number): Tally {
  return { day: dayOf(now), served: 0, withPr: 0, waitedMs: 0, last: {} };
}

/** At most this long counts for one wait (a session forgotten at the pass overnight is not a wait of 14 hours). */
export const MAX_WAIT_MS = 3 * 3600_000;

/**
 * The tally after a look at the sessions: a session that left the pass adds
 * its wait, one that became ready adds a plate (and a pull request, if it
 * has one). A new day starts from zero (what is at the pass then counts
 * from midnight on).
 */
export function tallyNext(prev: Tally | null, sessions: readonly SessionView[], now: number, zombieMs: number): Tally {
  const day = dayOf(now);
  const t: Tally = prev && prev.day === day ? { ...prev, last: {} } : { ...emptyTally(now), last: {} };
  const was = prev?.last ?? {};
  const midnight = new Date(now).setHours(0, 0, 0, 0);
  const seen = new Set<string>();
  for (const s of sessions) {
    const id = s.session_id;
    seen.add(id);
    const pass = claims(activityOf(s, now, zombieMs));
    const ready = s.state === 'ready';
    const before = was[id];
    if (before?.pass && (!pass || before.since !== s.since)) t.waitedMs += waitOf(before.since, s.since, now, midnight);
    if (ready && (!before || !before.ready || before.since !== s.since) && s.since >= midnight) {
      t.served++;
      if (s.pr) t.withPr++;
    }
    t.last[id] = { pass, ready, since: s.since };
  }
  // Gone while at the pass (closed, forgotten): its wait counts until now.
  for (const [id, b] of Object.entries(was)) if (!seen.has(id) && b.pass) t.waitedMs += waitOf(b.since, now, now, midnight);
  return t;
}

function waitOf(since: number, until: number, now: number, midnight: number): number {
  const end = Math.min(now, Math.max(since, until));
  return Math.max(0, Math.min(MAX_WAIT_MS, end - Math.max(since, midnight)));
}

/** A tally as read back from its file: anything else is no tally. */
export function asTally(x: unknown): Tally | null {
  if (!x || typeof x !== 'object') return null;
  const t = x as Partial<Tally>;
  if (typeof t.day !== 'string' || typeof t.served !== 'number' || typeof t.waitedMs !== 'number' || !t.last || typeof t.last !== 'object') return null;
  return { day: t.day, served: t.served, withPr: typeof t.withPr === 'number' ? t.withPr : 0, waitedMs: t.waitedMs, last: t.last };
}
