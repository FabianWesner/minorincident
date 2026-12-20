import { dCos, dSin } from '../../core/deterministicMath';
import { isMissing } from '../body/bodyState';
import type { EntitySnapshot } from '../world/types';
import type { HitQuery } from './HitQuery';
import type { ZoneResult } from './hitZone';

/** The visible fastening point belongs to the same solid query as the shot.
 * The nail remains in the struck body even after the restraint has ended. */
export function fastening(query: HitQuery, e: EntitySnapshot, hit: ZoneResult) {
  const { x, y, z, yaw } = e.transform;
  const { direction: d } = hit;
  const c = dCos(yaw),
    s = dSin(yaw);
  const reach = 0.87;
  const height = y + (hit.prone ? -0.5 : 0.37);
  const depth = query.clearDistance({ x, y: height, z }, d, reach, e.id);
  const side = hit.side === 'L' || (hit.side === 'C' && d.x * s + d.z * c > 0) ? -1 : 1;
  if (depth < reach) {
    const arm = side < 0 ? 'armL' : 'armR';
    const zone = hit.prone || isMissing(e.body, arm) ? 'torso' : arm;
    return { x: x + depth * d.x, y: height + depth * d.y, z: z + depth * d.z, wall: true, zone } as const;
  }
  const leg = side < 0 ? 'legL' : 'legR';
  const other = side > 0 ? 'legL' : 'legR';
  const zone = !isMissing(e.body, leg) ? leg : !isMissing(e.body, other) ? other : 'torso';
  const offset = zone === 'legR' ? 0.16 : -0.16;
  return { x: x + 0.15 * c + offset * s, y: y - 0.7, z: z - 0.15 * s + offset * c, wall: false, dx: d.x, dz: d.z, zone } as const;
}
