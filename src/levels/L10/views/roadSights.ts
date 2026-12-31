import type { SimWorld } from '../../../sim/root/SimWorld';

/** Small things that happen beside the crash road as the courier passes. Shown and heard only: nothing is saved and no rule
 * reads them, so a retry that starts before a sight may show it again after a reload, and never twice in one attempt. */
export const roadSights = {
  /** Crows pick at spilled grain in the lane and fly up over the fields. */
  crows: { x: 580, z: -1.2, withinM: 8.5 },
  /** A burning sail board falls onto the verge, short of the road. */
  board: { x: 618.4, z: -16.8, withinM: 14 },
  /** The abandoned patrol car, lights still turning, gives one last wail. */
  patrol: { x: 578.1, z: 6, withinM: 9 },
} as const;
/** Seconds the board needs from the sail to the ground; the sound of the impact waits for it. */
export const boardFallS = 1.05;
export type RoadSight = keyof typeof roadSights;
const begun = new WeakMap<SimWorld, Partial<Record<RoadSight, number>>>();

/** The tick on which the courier first came close, or undefined while she has not. */
export function sightTick(world: SimWorld, id: RoadSight): number | undefined {
  let ticks = begun.get(world);
  if (!ticks) begun.set(world, (ticks = {}));
  const known = ticks[id];
  if (known !== undefined && known <= world.tick) return known;
  const at = world.entities.get(1)?.transform, sight = roadSights[id];
  if (!at || Math.hypot(at.x - sight.x, at.z - sight.z) > sight.withinM) return undefined;
  return (ticks[id] = world.tick);
}
