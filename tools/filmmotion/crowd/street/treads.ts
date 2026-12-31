import type { DistrictWorld } from '../../../../src/sim/world/DistrictWorld';

type Surface = (x: number, z: number) => number;

/** The walkable proxy under the station entrance descends faster than the
 * visible stone. Match the eight tops from sslib/refuge.py, metro(), in
 * the placement's local coordinates. Leave the landing and walls alone. */
export function stationSteps(districts: DistrictWorld | null, surface: Surface): Surface {
  let at = surface;
  for (const { decay, origin } of districts?.districts ?? []) for (const p of decay.placements) {
    if (p.assetId !== 'bld.metro-entrance' || !decay.colliders.some(c => c.walkable && c.id.startsWith(p.id + '/ingress-'))) continue;
    const [x, y, z] = p.position, cs = Math.cos(p.yaw), sn = Math.sin(p.yaw), below = at;
    at = (u, v) => {
      const dx = u - x - origin[0], dz = v - z - origin[1];
      if (Math.abs(dx) < 3 && Math.abs(dz) < 3 && Math.abs(dx * sn + dz * cs) <= 1.2) {
        const step = Math.floor((2.22 - dx * cs + dz * sn) / 0.559);
        if (step >= 0 && step < 8) return y + 1.15 - step * 0.125;
      }
      return below(u, v);
    };
  }
  return at;
}
