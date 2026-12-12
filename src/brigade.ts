/**
 * The brigade: who is where in the kitchen and doing what, in the
 * coordinates of the kitchen picture (1920×462, the shape of a 1920×462 bar;
 * the scene scales it to the tile).
 *
 * What a session does is what its cook does:
 *
 *   cook       working with a tool running: chopping at the prep counter,
 *              sautéing at the range (the station it was given)
 *   think      working, no tool running (a prompt just in): whisking
 *   pass       blocked on a permission: at the pass with its plate, under
 *              the heat lamps; the one waiting longest rings the bell
 *   question   waiting for your answer or input: at the pass, calling out
 *   plated     finished its turn: wiping its hands, the plate ready on the
 *              counter (with a pull request, a waiter takes it out)
 *   fresh      just started, nothing asked yet: at its station, towel in hand
 *   smoke      its last answer was an API error: its pan smokes
 *   rest       silent for half the source's zombie time, or three failed
 *              commands in a row: on a crate by the back door
 *
 * The pass is on the right, by you (the head chef): the order waiting
 * longest is next to you and its ticket hangs at the right end of the rail.
 * Everyone keeps a station while there is room for all, so a cook going to
 * the pass leaves a gap and the others don't move; with more sessions than
 * stations, the stations go to the ones at work, and what doesn't fit is a
 * "+N".
 */
import { typeOf } from './agents.ts';
import { hashString } from './hash.ts';
import { rankOf, type Rank } from './rank.ts';
import { subagentsOf, type SessionView } from './types.ts';

export const WORLD = { w: 1920, h: 462 } as const;
/** Where feet are (the front of the floor). */
export const FLOOR = 430;
/** The stations, in the order they are given out: the range first, then the prep counter, the plating counter, the sink. */
export const STATIONS = [885, 800, 970, 660, 570, 480, 1110, 1190, 390] as const;
/** What each station is (by its x). */
export function stationKind(x: number): 'range' | 'prep' | 'plating' {
  return x >= 760 && x <= 1050 ? 'range' : x > 1050 ? 'plating' : 'prep';
}
/** The pass: the first in the queue by you, the rest behind. */
export const PASS = [1470, 1398, 1326, 1254] as const;
/** The crates by the back door. */
export const REST = [232, 128] as const;
/** You, the head chef, at the end of the pass (facing it). */
export const CHEF = { x: 1592 } as const;
/**
 * The waiter, in the dining room (smaller: further back). It comes for plates to
 * the end of the pass on the dining room's side (`from`): right of the wooden
 * pillar that ends the pass (x ≈ 1530 in the picture), with room for its widest
 * pose, so it never walks out of the counter or the pillar.
 */
export const WAITER = { x: 1830, floor: 386, scale: 0.78, from: 1590 } as const;
/** Where the dining room's opening starts: nothing of the waiter goes left of it. */
export const DINING_EDGE = 1530;
/** Where "+N" goes for each place. */
export const OVERFLOW_AT = { station: 1040, pass: 1200, rest: 300 } as const;
/** The burners on the range (their flames), and the top of the counters. */
export const BURNERS = [800, 868, 936, 1004] as const;
export const COUNTER_TOP = 268;
/** The ticket rail under the heat lamps, and the lamps. */
export const RAIL = { x0: 1226, x1: 1516, y: 62 } as const;
export const LAMPS = [1275, 1355, 1435] as const;
export const LAMP_Y = 188;
/** The bell on the pass, the sink (dirty plates) and the spike (orders done). */
export const BELL = { x: 1500, y: COUNTER_TOP } as const;
export const SINK = { x: 392, y: 252 } as const;
export const SPIKE = { x: 1206, y: COUNTER_TOP } as const;
/** Apprentices are smaller, a little behind their cook. */
export const APPRENTICE = { scale: 0.74, floor: 412, dx: 50 } as const;
export const MAX_APPRENTICES = 2;

export const POSE = { chop: 0, saute: 1, whisk: 2, call: 3, plate: 4, towel: 5, rest: 6 } as const;
export type Pose = (typeof POSE)[keyof typeof POSE];
export const CHEF_POSE = { calm: 0, shout: 1, phone: 2, clap: 3, taste: 4, ticket: 5, point: 6 } as const;
export const WAITER_POSE = { carry: 0, walk: 1, tray: 2, clap: 3, bow: 4, notes: 5, napkin: 6 } as const;

export type Activity = 'cook' | 'think' | 'pass' | 'question' | 'plated' | 'fresh' | 'smoke' | 'rest';
export type Place = 'station' | 'pass' | 'rest';

export const PLACE_OF: Record<Activity, Place> = {
  cook: 'station',
  think: 'station',
  pass: 'pass',
  question: 'pass',
  plated: 'station',
  fresh: 'station',
  smoke: 'station',
  rest: 'rest',
};

/** Events in which a tool is running: anything else while working is thinking. */
const TOOL_EVENTS = new Set(['PreToolUse', 'PostToolUse', 'PostToolUseFailure', 'BeforeTool', 'AfterTool']);
/** A permission prompt that is really a question for you. */
const QUESTION = /^(AskUserQuestion|ask_user|ask_followup_question|question)\b|elicitation/i;
/** Three failed commands in a row: off to the crates, whatever the clock says. */
export const STUCK_STREAK = 3;

/** What a session is doing, as the kitchen shows it. */
export function activityOf(s: Pick<SessionView, 'state' | 'detail' | 'event' | 'updated' | 'failStreak' | 'apiError'>, now: number, zombieMs: number): Activity {
  if (s.state === 'permission') return QUESTION.test(s.detail ?? '') ? 'question' : 'pass';
  if (typeof s.apiError === 'string' && s.apiError) return 'smoke';
  switch (s.state) {
    case 'waiting':
      return 'question';
    case 'ready':
      return 'plated';
    case 'idle':
      return 'fresh';
    default:
      if (now - (s.updated ?? now) > zombieMs / 2 || (s.failStreak ?? 0) >= STUCK_STREAK) return 'rest';
      return TOOL_EVENTS.has(s.event ?? '') ? 'cook' : 'think';
  }
}

/** Claims on you: at the pass, with a ticket on the rail. */
export function claims(a: Activity): boolean {
  return PLACE_OF[a] === 'pass';
}

/** What needs you, the longest waiting first. */
export function passQueue<S extends SessionView>(sessions: readonly S[], now: number, zombieMs: number): { session: S; activity: Activity }[] {
  return sessions
    .map((session) => ({ session, activity: activityOf(session, now, zombieMs) }))
    .filter((q) => claims(q.activity))
    .sort((a, b) => a.session.since - b.session.since || a.session.session_id.localeCompare(b.session.session_id));
}

export interface Cook {
  id: string;
  session: SessionView;
  activity: Activity;
  place: Place;
  /** Its spot in the picture, and which of its place's spots that is. */
  x: number;
  slot: number;
  /** Its station, kept while it is at the pass or resting (the gap it leaves). */
  station: number | null;
  person: number;
  pose: Pose;
  rank: Rank;
  type: string;
}

export interface Apprentice {
  id: string;
  owner: string;
  person: number;
  x: number;
  pose: Pose;
}

export interface Brigade {
  cooks: Cook[];
  apprentices: Apprentice[];
  /** Apprentices of a cook that don't fit by it. */
  apprenticesMore: Record<string, number>;
  overflow: Record<Place, number>;
  queue: { session: SessionView; activity: Activity }[];
}

export interface BrigadeOptions {
  now: number;
  zombieMs: number;
  people: number;
  ranks: { senior: readonly string[]; junior: readonly string[] };
  apprentices: boolean;
}

/** The pose of a cook doing this at this station; `first` is the one by you at the pass. */
export function poseOf(a: Activity, station: number | null, first: boolean): Pose {
  switch (a) {
    case 'cook':
      return station !== null && stationKind(station) === 'range' ? POSE.saute : POSE.chop;
    case 'think':
      return POSE.whisk;
    case 'pass':
      return first ? POSE.call : POSE.plate;
    case 'question':
      return POSE.call;
    case 'plated':
    case 'fresh':
      return POSE.towel;
    case 'smoke':
      return POSE.saute;
    case 'rest':
      return POSE.rest;
  }
}

/**
 * Who plays a session: its own pick of the `people` (by its id), or the
 * next free one. The earliest sessions choose first, so a cook keeps its
 * face while the brigade changes around it.
 */
export function castPeople(ids: readonly string[], people: number): Map<string, number> {
  const out = new Map<string, number>();
  const taken = new Set<number>();
  for (const id of ids) {
    let p = hashString(id) % people;
    for (let k = 0; k < people && taken.has(p); k++) p = (p + 1) % people;
    taken.add(p);
    out.set(id, p);
  }
  return out;
}

/** The whole brigade for these sessions. */
export function layoutBrigade(sessions: readonly SessionView[], o: BrigadeOptions): Brigade {
  const byArrival = [...sessions].sort((a, b) => (a.started ?? a.since) - (b.started ?? b.since) || a.session_id.localeCompare(b.session_id));
  const cast = castPeople(byArrival.map((s) => s.session_id), o.people);
  const queue = passQueue(byArrival, o.now, o.zombieMs);
  const inQueue = new Map(queue.map((q, i) => [q.session.session_id, i]));
  const acts = new Map(byArrival.map((s) => [s.session_id, activityOf(s, o.now, o.zombieMs)]));
  // Stations: everyone keeps one while there is room; else the ones at work first.
  const station = new Map<string, number>();
  const wants = byArrival.length <= STATIONS.length ? byArrival : byArrival.filter((s) => PLACE_OF[acts.get(s.session_id)!] === 'station');
  wants.slice(0, STATIONS.length).forEach((s, i) => station.set(s.session_id, STATIONS[i]!));
  const cooks: Cook[] = [];
  const overflow: Record<Place, number> = { station: 0, pass: 0, rest: 0 };
  let resting = 0;
  for (const s of byArrival) {
    const id = s.session_id;
    const activity = acts.get(id)!;
    const place = PLACE_OF[activity];
    const st = station.get(id) ?? null;
    let x: number | null = null;
    let slot = 0;
    if (place === 'pass') {
      slot = inQueue.get(id)!;
      x = PASS[slot] ?? null;
    } else if (place === 'rest') {
      slot = resting++;
      x = REST[slot] ?? null;
    } else if (st !== null) {
      x = st;
      slot = STATIONS.indexOf(st as (typeof STATIONS)[number]);
    }
    if (x === null) {
      overflow[place]++;
      continue;
    }
    cooks.push({ id, session: s, activity, place, x, slot, station: st, person: cast.get(id)!, pose: poseOf(activity, st, place === 'pass' && slot === 0), rank: rankOf(s, o.ranks), type: typeOf(s.provider) });
  }
  // Apprentices: by a cook at work at its station, never at the pass or resting.
  const apprentices: Apprentice[] = [];
  const apprenticesMore: Record<string, number> = {};
  if (o.apprentices) {
    const onDuty = new Set(cooks.map((c) => c.person));
    const taken = new Set<number>();
    for (const c of cooks) {
      const n = subagentsOf(c.session);
      if (!n || c.place !== 'station' || c.activity === 'plated' || c.activity === 'fresh') continue;
      const shown = Math.min(n, MAX_APPRENTICES);
      for (let k = 0; k < shown; k++) {
        // Someone not on duty, if there is anyone left: an apprentice is never its own cook.
        let p = (c.person + 5 + k * 7) % o.people;
        for (let j = 0; j < o.people && (onDuty.has(p) || taken.has(p) || p === c.person); j++) p = (p + 1) % o.people;
        taken.add(p);
        const side = k === 0 ? -1 : 1;
        apprentices.push({ id: `${c.id}~${k}`, owner: c.id, person: p, x: c.x + side * APPRENTICE.dx, pose: k === 0 ? POSE.chop : POSE.whisk });
      }
      if (n > shown) apprenticesMore[c.id] = n - shown;
    }
  }
  return { cooks, apprentices, apprenticesMore, overflow, queue };
}
