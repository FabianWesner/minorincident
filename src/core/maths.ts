// Small numeric helpers shared by the simulation and the views. `lerp` adapted from folio-2025 by Bruno Simon (MIT).
import { dHypot, dCos, dSin } from './deterministicMath';
type Ground = { readonly x: number; readonly z: number };

/** World-ground vector (metres) on the simulation's X/Z plane. */
export interface Vec2 {
  x: number;
  z: number;
}

export function lerp(start: number, end: number, ratio: number): number {
  return (1 - ratio) * start + ratio * end;
}

/** Ground-plane (x/z) distance between two points. */
export function dist(a: Ground, b: Ground): number {
  return dHypot(a.x - b.x, a.z - b.z);
}

/** The simulation runs at a fixed 60 ticks per second. */
export const TICKS_PER_SECOND = 60;

/** Whole ticks for a duration in seconds, rounded to the nearest tick. */
export function ticks(seconds: number): number {
  return Math.round(seconds * TICKS_PER_SECOND);
}

/**
 * Whole ticks a duration needs at least: the first tick boundary at or after `seconds` (Math.ceil). `tolerance` (in
 * ticks) lets float noise just above a boundary round down: the action catalog uses 1e-9 (`actionTicks`), so 0.1 s is
 * 6 ticks there; with the default 0 the same 0.1 s (6.000000000000001 ticks) is 7.
 */
export function ticksCeil(seconds: number, tolerance = 0): number {
  return Math.ceil(seconds * TICKS_PER_SECOND - tolerance);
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
