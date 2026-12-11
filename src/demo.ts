/**
 * The sample kitchen the gallery, the editor, the tests and the pictures in
 * docs/ show: made-up sessions of several kinds of agent (made-up projects,
 * no real folders), two at the pass, one with a smoking pan, one finished
 * with a pull request, one on a break; apprentices, ranks, tokens and cost
 * for some.
 */
import type { SessionView } from './types.ts';

const MIN = 60_000;

export function session(now: number, id: string, provider: string, project: string, state: SessionView['state'], sinceMin: number, extra: Partial<SessionView> = {}): SessionView {
  return {
    schemaVersion: 1,
    session_id: id,
    provider,
    state,
    detail: '',
    project,
    cwd: `/home/chef/src/${project}`,
    since: now - sinceMin * MIN,
    started: now - (sinceMin + 25) * MIN,
    updated: now - 15_000,
    event: 'PreToolUse',
    ...extra,
  };
}

/** Simplified Chinese reads mainland China, where Claude and Gemini are not offered: its sample uses agents offered there. */
const MAINLAND = /^zh-(hans|cn|sg)\b|^zh$/i;

export function demoSessions(now: number, locale = 'en'): SessionView[] {
  const cn = MAINLAND.test(locale);
  const a = (global: string, china: string) => (cn ? china : global);
  return [
    session(now, 'demo-menu-41c2', a('claude', 'qwen'), 'menu-app', 'permission', 7, { detail: 'Bash: npm publish', event: 'PermissionRequest', model: a('claude-opus-5-5', 'qwen3-coder-plus') }),
    session(now, 'demo-booking-7f3a', a('gemini', 'kimi'), 'bookings', 'permission', 3, { detail: 'AskUserQuestion: Which time slots should be offered?', event: 'PermissionRequest', model: a('gemini-3-pro', 'kimi-k2') }),
    session(now, 'demo-orders-1c9e', a('claude', 'kimi'), 'orders-api', 'active', 18, { detail: 'Edit: src/orders.ts', model: a('claude-sonnet-5-5', 'kimi-k2'), subagents: 2, tokens: 1_200_000, cost: 3.4 }),
    session(now, 'demo-pay-8c07', 'codex', 'payments', 'active', 11, { detail: 'shell: npm test', model: 'gpt-5-codex', tokens: 240_000, cost: 0.8 }),
    session(now, 'demo-site-9d11', a('agy', 'opencode'), 'website', 'active', 2, { detail: 'Rewrite the landing page', event: 'UserPromptSubmit' }),
    session(now, 'demo-stock-5e20', 'qwen', 'stock', 'active', 24, { detail: 'run_shell_command: ./gradlew test', updated: now - 9 * MIN, failStreak: 3, model: 'qwen2.5-coder:7b', tokens: 3_100_000, cost: 12 }),
    session(now, 'demo-recipes-3b6f', a('claude', 'qwen'), 'recipes', 'waiting', 1, { detail: 'API Error: overloaded', event: 'Stop', apiError: 'overloaded', model: a('claude-haiku-5-5', 'qwen3-coder-flash') }),
    session(now, 'demo-reviews-0a44', 'opencode', 'reviews', 'ready', 1, { detail: 'Done: the reviews page paginates', event: 'Stop', pr: { url: 'https://example.com/acme/reviews/pull/17', number: 17, repo: 'acme/reviews' }, tokens: 800_000, cost: 1.9 }),
    session(now, 'demo-data-2f11', a('claude', 'qwen'), 'analytics', 'active', 6, { detail: 'Read: data/sales.csv', model: a('claude-haiku-5-5', 'qwen3-coder-flash'), subagents: 3, tokens: 60_000 }),
  ];
}

/** The tally of a sample service. */
export function demoTally(): { served: number; withPr: number; waitedMs: number } {
  return { served: 14, withPr: 5, waitedMs: 23 * MIN };
}

/** A sample weather reading (light rain). */
export const DEMO_WEATHER = { code: 61, temperature: 12 };
