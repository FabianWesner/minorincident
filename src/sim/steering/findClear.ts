/**
 * The one ring search for "nearest acceptable point around here" (spawn spots, rescue points, relocation targets).
 * Radii run from `from` to `to` (inclusive) in `step`; a ring of radius 0 is the single point `at`. Each ring has either
 * `rays` evenly spaced samples starting at `startAngle` (default +x), or with `arc` one sample per `arc` metres of
 * circumference (`ceil(2 PI r / arc)` samples from +x). The sample order and the floating-point expressions are fixed,
 * so callers stay deterministic: replacing a hand-rolled loop is behaviour-neutral only when that loop visits the same
 * samples in the same order with the same angle expression (`startAngle + (k * PI) / (rays / 2)`, or
 * `(k * PI * 2) / steps` for `arc`).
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
  /** Sample spacing along each ring in metres (replaces `rays` and `startAngle`). */
  arc?: number;
}

/** Visits every ring sample in order with its ring radius until `visit` returns true; returns that sample. */
export function ringPoints(at: Readonly<Point>, ring: Ring, visit: (p: Point, r: number) => boolean): Point | undefined {
  const rays = ring.rays ?? 16,
    half = rays / 2,
    start = ring.startAngle,
    arc = ring.arc;
  for (let r = ring.from; r <= ring.to; r += ring.step) {
    const steps = !r ? 1 : arc ? Math.ceil((2 * Math.PI * r) / arc) : rays;
    for (let k = 0; k < steps; k++) {
      const a = arc ? (k * Math.PI * 2) / steps : start === undefined ? (k * Math.PI) / half : start + (k * Math.PI) / half,
        p = { x: at.x + dCos(a) * r, z: at.z + dSin(a) * r };
      if (visit(p, r)) return p;
    }
  }
  return undefined;
}

/** First point on expanding rings around `at` that `accept` takes, or undefined. */
export function findClear(at: Readonly<Point>, ring: Ring, accept: (p: Point) => boolean): Point | undefined {
  return ringPoints(at, ring, accept);
}

/** `accept` for a point a body of radius `r` can stand on in `nav`. */
export const clearOnNav = (nav: Pick<NavGrid, 'clear'>, r: number) => (p: Point) => nav.clear(p.x, p.z, r);

/** Nearest point with at least `r` (min .36) clearance within 6 m; the original point when nothing is clear. */
export function snapToClear(world: SimWorld, p: Point, r = 0.4): Point {
  return findClear(p, { from: 0, to: 6, step: 0.5 }, clearOnNav(world.infected!.nav, Math.max(r, 0.36))) ?? { x: p.x, z: p.z };
}
