import { dHypot, dCos, dSin } from './deterministicMath';
// Small numeric helpers shared by the simulation and the views. `lerp` adapted from folio-2025 by Bruno Simon (MIT).
type Ground = { readonly x: number; readonly z: number };

export function lerp(start: number, end: number, ratio: number): number {
  return (1 - ratio) * start + ratio * end;
}

/** Ground-plane (x/z) distance between two points. */
export function dist(a: Ground, b: Ground): number {
  return dHypot(a.x - b.x, a.z - b.z);
}

/** The simulation runs at a fixed 60 ticks per second. */
export const TICKS_PER_SECOND = 60;

/** Whole ticks for a duration in seconds (rounded). */
export function ticks(seconds: number): number {
  return Math.round(seconds * TICKS_PER_SECOND);
}

/**
 * First point on expanding rings around `at` that `accept` takes. Radii run from `from` to `to` (inclusive) in `step`;
 * each ring has `rays` evenly spaced samples starting on +x (a ring of radius 0 is the single point `at`).
 * The sample order and floating-point maths are fixed, so callers stay deterministic.
 */
export function ringSearch(
  at: Ground,
  ring: { from: number; to: number; step: number; rays?: number },
  accept: (p: { x: number; z: number }) => boolean,
): { x: number; z: number } | undefined {
  const rays = ring.rays ?? 16,
    half = rays / 2;
  for (let r = ring.from; r <= ring.to; r += ring.step)
    for (let k = 0; k < (r ? rays : 1); k++) {
      const p = { x: at.x + dCos((k * Math.PI) / half) * r, z: at.z + dSin((k * Math.PI) / half) * r };
      if (accept(p)) return p;
    }
  return undefined;
}
