import { worldAssets } from '../../content/assets/worldDefinitions';
import type { Placement, Point } from '../../content/districts/types';
import { cureCrossingLines } from './crossingStories';
import { cureEncounters, cureEncounterSlots } from './encounters';
import { dHypot } from '../../core/deterministicMath';

/** Low scattered supplies and work lights between the old scene clusters.
 * Tall generators stay outside the two measured approach lines; they are the
 * established physics-only dressing, without adding AI navigation walls. */
export function cureForecourtDecor(placements: readonly Placement[]): Placement[] {
  const out: Placement[] = [];
  const slots = cureEncounters.flatMap(e => cureEncounterSlots(e));
  const add = (assetId: string, x: number, z: number, light = false, solid = false) => {
    const d = worldAssets[assetId].dimensions;
    const aabb = {
      min: [x - d.x / 2, 0, z - d.z / 2] as [number, number, number],
      max: [x + d.x / 2, d.y, z + d.z / 2] as [number, number, number],
    };
    if (solid && slots.some(s => s.x > aabb.min[0] - 4 && s.x < aabb.max[0] + 4 && s.z > aabb.min[2] - 4 && s.z < aabb.max[2] + 4)) return;
    if (
      [...placements, ...out].some(
        p =>
          aabb.min[0] < p.visualAabb.max[0] + 0.4 &&
          aabb.max[0] > p.visualAabb.min[0] - 0.4 &&
          aabb.min[2] < p.visualAabb.max[2] + 0.4 &&
          aabb.max[2] > p.visualAabb.min[2] - 0.4,
      )
    )
      return;
    out.push({
      id: `decor-cure-apron-${out.length}`,
      assetId,
      position: [x, 0, z],
      yaw: 0,
      scale: [1, 1, 1],
      minTier: 0,
      maxTier: 6,
      allowRoad: false,
      lightGroup: 'decor',
      decor: true,
      ...(light ? { roadLife: true } : {}),
      ...(solid ? { decorSolid: true } : {}),
      visualAabb: aabb,
    });
  };
  // These positions remain inside the close follow-camera footprint, rather
  // than putting every tall work light beyond its diagonal edge. Keep the
  // ordinary road, both walked bearings and all authored spawn slots clear.
  for (const [x, z] of [
    [3740, -33],
    [3784, -35],
    [3846, -21],
    [3906, -39],
    [3938, -39],
    [3784, -61],
    [3846, -61],
    [3906, -61],
    [3938, -61],
  ] as Point[])
    add('prop.cure-generator', x, z, true, true);
  for (const path of [cureCrossingLines[5].line, [...cureCrossingLines[6].line, [3975, -27] as Point], cureCrossingLines[7].line]) {
    for (let j = 1; j < path.length; j++) {
      const a = path[j - 1],
        b = path[j],
        length = dHypot(b[0] - a[0], b[1] - a[1]),
        ux = (b[0] - a[0]) / length,
        uz = (b[1] - a[1]) / length;
      for (let s = 9, n = 0; s < length; s += 18, n++) {
        const side = n % 2 ? -1 : 1,
          x = a[0] + ux * s - uz * side * 4,
          z = a[1] + uz * s + ux * side * 4;
        add('prop.crates', x, z, true);
        add(n % 2 ? 'decay.dropped-belongings' : 'prop.pallet', x + ux * 2.1, z + uz * 2.1);
      }
    }
  }
  return out;
}
