import type { Placement } from '../../../content/districts/types';
import { Sculpt } from '../../../render/props/Sculpt';
type End = [number, number, number];
const maxSpan = 103,
  minSpan = 12,
  conductorRadius = 0.034;
const insulators = [
  [6.28, 6.93, 0.2],
  [5.68, 6.31, 0.12],
  [5.22, 5.88, -0.34],
] as const;

/** The model runs along local -Z. Connect the ceramic ends of the
 * long and short arms according to which way each pole faces. */
function terminal(p: Placement, q: Placement, i: number): End {
  const [x, y, z] = p.position,
    [a, b, u] = insulators[i];
  const c = Math.cos(p.yaw),
    s = Math.sin(p.yaw);
  const ahead = (q.position[0] - x) * s + (q.position[2] - z) * c < 0;
  const along = (ahead ? -2.32 : 0.71) * p.scale[2],
    across = (ahead ? u : 0.12) * p.scale[0];
  return [x + c * across + s * along, y + (ahead ? a : b) * p.scale[1], z + c * along - s * across];
}
function span(a: Placement, b: Placement, distance: number, low: boolean) {
  const count = low ? 6 : 11,
    wire = new Sculpt(5);
  for (let i = 0; i < insulators.length; i++) {
    const [x, y, z] = terminal(a, b, i),
      [u, v, w] = terminal(b, a, i);
    const sag = Math.min(1.34, distance * 0.017) + 0.07 * i;
    const at = (t: number): End => [x + (u - x) * t, y + (v - y) * t - 4 * t * (1 - t) * sag, z + (w - z) * t];
    for (let n = 0; n < count; n++) wire.rod('#272436', at(n / count), at((n + 1) / count), conductorRadius, conductorRadius, 4);
  }
  return wire;
}

/** Find the next support up the road. Omit radio towers, crossings
 * between parallel rows and broken stretches where a mast is missing. */
export function* feeders(placements: readonly Placement[], low: boolean) {
  const poles = placements.filter(p => p.assetId === 'prop.utility-pole' && p.scale[1] < 2).sort((a, b) => a.position[0] - b.position[0]);
  const connected = new Set<Placement>();
  for (const [index, a] of poles.entries()) {
    let next: Placement | undefined,
      best = maxSpan;
    for (const b of poles.slice(index + 1)) {
      if (connected.has(b)) continue;
      const dx = b.position[0] - a.position[0],
        dz = b.position[2] - a.position[2],
        d = Math.hypot(dx, dz);
      if (d < minSpan || d > best) continue;
      const offset = (p: Placement) => Math.abs(dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw));
      if (Math.max(offset(a), offset(b)) > d * 0.24) continue;
      best = d;
      next = b;
    }
    if (!next) continue;
    connected.add(next);
    yield span(a, next, best, low);
  }
}
