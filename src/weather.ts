/**
 * The weather in the dining room's street window, from the `weather/current`
 * source of the weather plugin (Open-Meteo), if it is installed: clouds dim
 * the sky, and rain and snow fall behind the glass. Nothing is asked of
 * Open-Meteo here. Without the weather plugin the window shows the picture's
 * own sky.
 */
export interface Sky {
  clouds: number;
  rain: number;
  snow: number;
  fog: number;
}

export const CLEAR: Sky = { clouds: 0, rain: 0, snow: 0, fog: 0 };

/** What a WMO weather code looks like through a window. Amounts from 0 to 1. */
export function skyOfCode(code: number): Sky {
  const s = (clouds: number, extra: Partial<Sky> = {}): Sky => ({ ...CLEAR, clouds, ...extra });
  if (code <= 0) return s(0);
  if (code === 1) return s(0.2);
  if (code === 2) return s(0.5);
  if (code === 3) return s(0.9);
  if (code === 45 || code === 48) return s(0.7, { fog: 0.6 });
  if (code >= 51 && code <= 57) return s(0.85, { rain: 0.25 });
  if (code === 61 || code === 80) return s(0.85, { rain: 0.45 });
  if (code === 63 || code === 66 || code === 81) return s(0.9, { rain: 0.65 });
  if (code === 65 || code === 67 || code === 82) return s(1, { rain: 0.9 });
  if ((code >= 71 && code <= 77) || code === 85) return s(0.85, { snow: 0.45 });
  if (code === 86) return s(1, { snow: 0.85 });
  if (code >= 95) return s(1, { rain: 0.8 });
  return s(0.6);
}

/** The sky of the weather plugin's reading, or a clear one (not installed, nothing read yet). */
export function skyOf(w: unknown): Sky {
  const code = (w as { code?: unknown } | null | undefined)?.code;
  return typeof code === 'number' && Number.isFinite(code) ? skyOfCode(code) : CLEAR;
}

/** A key that changes when what the window shows changes (the composed kitchen is kept by it). */
export function skyKey(s: Sky): string {
  return `${Math.round(s.clouds * 10)}|${Math.round(s.fog * 10)}`;
}
