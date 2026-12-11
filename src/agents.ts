/**
 * Kinds of agent. The `agents/sessions` source says which CLI wrote each
 * session in `provider`: `claude`, `gemini`, `codex`, `qwen`, `kimi`… The
 * known ones have a name and a colour (the band of their cooks' toques and
 * the strip of their orders); any other one its own id and a colour made
 * from it.
 */
import { hashString } from './hash.ts';

export interface KnownAgent {
  id: string;
  name: string;
  color: string;
}

export const KNOWN_AGENTS: readonly KnownAgent[] = [
  { id: 'claude', name: 'Claude Code', color: '#d97757' },
  { id: 'agy', name: 'Antigravity', color: '#4c8df6' },
  { id: 'gemini', name: 'Gemini CLI', color: '#a27cf2' },
  { id: 'codex', name: 'Codex', color: '#3fb68b' },
  { id: 'qwen', name: 'Qwen Code', color: '#7b6cf6' },
  { id: 'kimi', name: 'Kimi', color: '#5ab0d8' },
  { id: 'opencode', name: 'OpenCode', color: '#e0b341' },
  { id: 'iflow', name: 'iFlow', color: '#e46aa5' },
  { id: 'cursor', name: 'Cursor', color: '#c9ced6' },
  { id: 'copilot', name: 'Copilot', color: '#9aa7b8' },
  { id: 'aider', name: 'Aider', color: '#62c26b' },
];

/** A provider id as the kitchen compares it: trimmed, lower case; none is `unknown`. */
export function typeOf(provider: string | undefined): string {
  const t = (provider ?? '').trim().toLowerCase();
  return t || 'unknown';
}

/** The name and colour of a kind of agent. */
export function lookOf(provider: string | undefined): { name: string; color: string } {
  const type = typeOf(provider);
  const k = KNOWN_AGENTS.find((a) => a.id === type);
  if (k) return { name: k.name, color: k.color };
  const hue = hashString(type) % 360;
  return { name: type, color: `hsl(${hue}, 55%, 62%)` };
}
