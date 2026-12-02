/**
 * The one ring search for "nearest acceptable point around here" (spawn spots, rescue points, relocation targets).
 * Radii run from `from` to `to` (inclusive) in `step`; each ring has `rays` evenly spaced samples starting at
 * `startAngle` (default +x); a ring of radius 0 is the single point `at`. The sample order and the floating-point
 * expressions are fixed, so callers stay deterministic: replacing a hand-rolled loop is behaviour-neutral only when that
 * loop visits the same samples in the same order with the same angle expression `startAngle + (k * PI) / (rays / 2)`.
 */
import { dCos, dSin } from '../../core/deterministicMath';
import type { NavGrid } from '../nav/NavGrid';
import type { SimWorld } from '../root/SimWorld';

type Point = { x: number; z: number };

export interface Ring {
  from: number;
  to: number;
  step: number;
  rays?: number;
  startAngle?: number;
}

/** First point on expanding rings around `at` that `accept` takes, or undefined. */
export function findClear(at: Readonly<Point>, ring: Ring, accept: (p: Point) => boolean): Point | undefined {
  const rays = ring.rays ?? 16,
    half = rays / 2,
    start = ring.startAngle;
  for (let r = ring.from; r <= ring.to; r += ring.step)
    for (let k = 0; k < (r ? rays : 1); k++) {
      const a = start === undefined ? (k * Math.PI) / half : start + (k * Math.PI) / half,
        p = { x: at.x + dCos(a) * r, z: at.z + dSin(a) * r };
      if (accept(p)) return p;
    }
  return undefined;
}

/** `accept` for a point a body of radius `r` can stand on in `nav`. */
export const clearOnNav = (nav: Pick<NavGrid, 'clear'>, r: number) => (p: Point) => nav.clear(p.x, p.z, r);

/** Nearest point with at least `r` (min .36) clearance within 6 m; the original point when nothing is clear. */
export function snapToClear(world: SimWorld, p: Point, r = 0.4): Point {
  return findClear(p, { from: 0, to: 6, step: 0.5 }, clearOnNav(world.infected!.nav, Math.max(r, 0.36))) ?? { x: p.x, z: p.z };
}
