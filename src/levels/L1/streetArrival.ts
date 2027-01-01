import type { Point } from '../../sim/npc/types';
import type { SimWorld } from '../../sim/root/SimWorld';
import { hiddenNear } from '../../sim/missions/kit/hiddenWays';
import { l1v2 } from './data';

/**
 * Where the next one of a street group comes from. A street in the picture gets nobody more; into another he comes from
 * where she cannot see him, whichever way she looks. Undefined: not just now.
 */
export function streetArrival(world: SimWorld, x: number, z: number): Point | undefined {
  const { nav, director } = world.systems.infected!,
    cell = nav.nearestCell(x, z, 0.45);
  if (cell < 0) return;
  const home = { x: nav.x(cell), z: nav.z(cell) };
  return director.safe('infected.runner', home) ? hiddenNear(world, home, l1v2.street.clearM) : undefined;
}
