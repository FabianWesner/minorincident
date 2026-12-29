/**
 * Grounding: the height a walking actor (civilian, companion, escort) stands at on the district ground, with the
 * foot-support probe for scripted story walks over steps. SolidRegistry grounds bodies when it commits or relocates
 * them; levels ground actors they place by hand.
 */
import { dCos, dSin } from '../../core/deterministicMath';
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from './types';

/** The tallest step a corgi climbs onto from its feet: curbs and shop steps, not 0.5 m crates, tables or vehicle roofs (L4 QA 2026-12-18:
 * the corgi stood on a truck roof and a table; with the default 0.6 m rise a crate chain led up). */
const dogRiseM = 0.35;
export function companionGroundBelow(world: SimWorld, x: number, z: number, feet: number): number {
  return world.systems.districts!.groundBelow(x, z, feet, dogRiseM);
}

/** Scripted story walks (hand-overs) cross shop steps without the crowd foot solver's ground probe: support the body
 * on the highest ground under either foot (0.22 m fore and aft), so the trailing foot never sinks into the step edge. */
function stepSupport(world: SimWorld, e: EntitySnapshot): number {
  const d = world.systems.districts!,
    x = e.transform.x,
    z = e.transform.z,
    stride = e.companion ? 0.55 : e.civilian?.supportFeet ? 0.4 : 0.22,
    fx = dCos(e.transform.yaw) * stride,
    fz = -dSin(e.transform.yaw) * stride;
  const support = (px: number, pz: number) => (e.companion ? companionGroundBelow(world, px, pz, e.transform.y - 0.3) : d.groundHeight(px, pz));
  const height = Math.max(support(x, z), support(x + fx, z + fz), support(x - fx, z - fz));
  if (!e.companion) return height;
  const sx = dSin(e.transform.yaw) * 0.18,
    sz = dCos(e.transform.yaw) * 0.18;
  return Math.max(
    height,
    support(x + fx + sx, z + fz + sz),
    support(x + fx - sx, z + fz - sz),
    support(x - fx + sx, z - fz + sz),
    support(x - fx - sx, z - fz - sz),
  );
}
/** Feet support is resolved before the final collision commit, and again after a contact correction. */
export function groundAgent(world: SimWorld, e: EntitySnapshot): void {
  if (world.systems.npcs?.prepareGrounding(e.id, world.tick)) return;
  if (world.systems.districts && !e.infected && !e.survivor)
    e.transform.y =
      (e.companion ? 0.3 : 0.7) +
      (e.civilian?.floorY ??
        (e.companion || e.civilian?.story || e.civilian?.supportFeet
          ? stepSupport(world, e)
          : world.systems.districts.groundHeight(e.transform.x, e.transform.z)));
}
