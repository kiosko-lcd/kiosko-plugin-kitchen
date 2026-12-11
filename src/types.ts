/**
 * The sessions the kitchen shows: the records of the `agents/sessions`
 * source (kiosko-plugin-agents), with what its 0.4.0 adds when the agent's
 * own files say it (model, tokens, cost, subagents, an API error, a pull
 * request). Only types: nothing of the agents plugin runs here.
 */
import { matchFilter } from '@kiosko/sdk';
import type { SessionRecord } from '@loksly/agent-sessions';

export type { SessionState } from '@loksly/agent-sessions';

export interface SessionView extends SessionRecord {
  /** A calendar meeting travelling as a session: the kitchen leaves it out. */
  startsAt?: number;
  repo?: string;
  model?: string;
  tokens?: number;
  cost?: number;
  /** Subagents at work now: a count (or, from other sources, their list). */
  subagents?: number | unknown[];
  /** The last answer was an API error (`rate_limit`, `overloaded`…). */
  apiError?: string;
  /** The pull request the session opened or works on. */
  pr?: { url: string; number: number; repo: string };
}

/** Data of the `agents/sessions` source. */
export interface SessionsData {
  sessions: SessionView[];
  /** A working session silent this long is dropped by the source (default 15 min). */
  zombieMs?: number;
}

export const SESSIONS = 'agents/sessions';
export const WEATHER = 'weather/current';
export const CALLS = 'calls/active';
export const DEFAULT_ZOMBIE_MS = 15 * 60_000;

/** The sessions of the shared source (meetings and malformed records left out), or none yet. */
export function sessionsOf(sources: Record<string, unknown> | undefined): SessionView[] {
  const d = sources?.[SESSIONS] as Partial<SessionsData> | undefined;
  return Array.isArray(d?.sessions) ? d.sessions.filter((s) => !!s && typeof s.session_id === 'string' && s.startsAt === undefined) : [];
}

export function zombieMsOf(sources: Record<string, unknown> | undefined): number {
  const ms = (sources?.[SESSIONS] as Partial<SessionsData> | undefined)?.zombieMs;
  return typeof ms === 'number' && ms > 0 ? ms : DEFAULT_ZOMBIE_MS;
}

/** The sessions that pass a `projects` filter, matched by project name, repository or folder. */
export function filterProjects<S extends Pick<SessionView, 'project' | 'repo' | 'cwd'>>(sessions: S[], projects: readonly string[]): S[] {
  return sessions.filter((s) => matchFilter([s.project, s.repo, s.cwd].filter((v): v is string => !!v), projects));
}

/** Subagents at work for a session, as a number. */
export function subagentsOf(s: Pick<SessionView, 'subagents'>): number {
  const n = Array.isArray(s.subagents) ? s.subagents.length : s.subagents;
  return typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}
