/** Fire propagation consumes authored line and layout geometry for each fire layer.
 * Empty collections provide no barriers; field and vegetation fire share the same segment-footprint test. */
import type { DistrictLayout } from '../../content/districts/types';
import type { Vec2 } from '../../core/maths';
import { overlapsBuilding, overlapsPaving, overlapsRoad } from '../../content/districts/validate';

export interface FireGeometry {
  readonly layouts: readonly { readonly layout: DistrictLayout; readonly origin: readonly [number, number] }[];
  readonly lines: readonly (readonly (readonly [number, number])[])[];
}
export const emptyFireGeometry: FireGeometry = { layouts: [], lines: [] };

export function blocksFire(geometry: FireGeometry, a: Vec2, b: Vec2): boolean {
  return (
    crossesRoad(geometry.lines, a, b) ||
    geometry.layouts.some(d => {
      const footprint = {
        min: [Math.min(a.x, b.x) - d.origin[0], 0, Math.min(a.z, b.z) - d.origin[1]] as [number, number, number],
        max: [Math.max(a.x, b.x) - d.origin[0], 0, Math.max(a.z, b.z) - d.origin[1]] as [number, number, number],
      };
      return overlapsRoad(d.layout, footprint) || overlapsPaving(d.layout, footprint) || overlapsBuilding(d.layout, footprint);
    })
  );
}

function crossesRoad(lines: FireGeometry['lines'], a: { x: number; z: number }, b: { x: number; z: number }): boolean {
  const side = (p: { x: number; z: number }, q: { x: number; z: number }, x: number, z: number) =>
    (q.x - p.x) * (z - p.z) - (q.z - p.z) * (x - p.x);
  return lines.some(line =>
    line.slice(1).some((end, i) => {
      const start = line[i],
        c = { x: start[0], z: start[1] },
        d = { x: end[0], z: end[1] };
      return (
        Math.max(Math.min(a.x, b.x), Math.min(c.x, d.x)) <= Math.min(Math.max(a.x, b.x), Math.max(c.x, d.x)) &&
        Math.max(Math.min(a.z, b.z), Math.min(c.z, d.z)) <= Math.min(Math.max(a.z, b.z), Math.max(c.z, d.z)) &&
        side(a, b, c.x, c.z) * side(a, b, d.x, d.z) <= 0 &&
        side(c, d, a.x, a.z) * side(c, d, b.x, b.z) <= 0
      );
    }),
  );
}
