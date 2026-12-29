import { dHypot } from './deterministicMath';
import type { Vec2 as P } from './maths';

/** Arc length and segment sampling for a planar polyline. */
export function routeLength(route: readonly P[]): number {
  let m = 0;
  for (let i = 1; i < route.length; i++) m += dHypot(route[i].x - route[i - 1].x, route[i].z - route[i - 1].z);
  return m;
}
/** Point `m` metres along the route (clamped), and the heading of that segment. */
export function routeAt(route: readonly P[], m: number): P & { dx: number; dz: number } {
  let left = Math.max(0, m);
  for (let i = 1; i < route.length; i++) {
    const a = route[i - 1],
      b = route[i],
      d = dHypot(b.x - a.x, b.z - a.z);
    if (left <= d || i === route.length - 1) {
      const k = d > 1e-6 ? Math.min(1, left / d) : 1;
      return { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k, dx: b.x - a.x, dz: b.z - a.z };
    }
    left -= d;
  }
  const p = route[route.length - 1] ?? { x: 0, z: 0 };
  return { ...p, dx: 0, dz: 0 };
}
