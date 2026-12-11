/**
 * The canvas factory of the panel. A plugin must not bring its own copy of
 * @napi-rs/canvas (pictures from another copy can't be drawn on the panel's
 * canvas), so `render` hands over `ctx.canvas` before painting and the
 * scene makes its offscreen canvases through here.
 */
import type { Canvas, CanvasApi } from '@kiosko/sdk';

let api: CanvasApi | null = null;

export function useCanvas(a: CanvasApi): void {
  api = a;
}

export function createCanvas(w: number, h: number): Canvas {
  if (!api) throw new Error('kitchen: canvas API not set (call useCanvas first)');
  return api.createCanvas(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
}
