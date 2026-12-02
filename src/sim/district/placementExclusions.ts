/** Placement exclusion data describes reserved boxes and route corridors.
 * The same point test protects carried props and captured aftermath without consulting a level callback. */
import { dHypot } from '../../core/deterministicMath';

export interface PlacementExclusion {
  readonly marginM: number;
  readonly boxes: readonly (readonly [number, number, number, number])[];
  readonly routes: readonly (readonly (readonly [number, number])[])[];
}

export function excludedPlacement(at: { x: number; z: number }, area: PlacementExclusion, margin = area.marginM): boolean {
  if (area.boxes.some(([x0, z0, x1, z1]) => at.x >= x0 - margin && at.x <= x1 + margin && at.z >= z0 - margin && at.z <= z1 + margin))
    return true;
  for (const route of area.routes)
    for (let i = 1; i < route.length; i++) {
      const [ax, az] = route[i - 1],
        [bx, bz] = route[i],
        dx = bx - ax,
        dz = bz - az;
      const t = Math.max(0, Math.min(1, ((at.x - ax) * dx + (at.z - az) * dz) / (dx * dx + dz * dz || 1)));
      if (dHypot(at.x - (ax + dx * t), at.z - (az + dz * t)) < margin) return true;
    }
  return false;
}
