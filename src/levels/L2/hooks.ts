/** Level 2 behaviour at the shared systems' hook points (LevelSimHooks in src/sim/missions/level.ts). */
import type { LevelSimHooks } from '../../sim/missions/level';
import { vehicleDef } from '../../data/vehicles';
import { overlaps, type Hull } from '../../sim/interact/PickupPlacement';
import { l2TruckPath } from './data';

const truck = vehicleDef('vehicle.fire-engine');
/** The fire engine's drive lane and its parking spot. */
const truckLane: Hull[] = l2TruckPath
  .filter((_, i) => i % 4 === 0)
  .map(p => ({ x: p.x, z: p.z, yaw: p.yaw, length: truck.length, width: truck.width }));
truckLane.push({ ...l2TruckPath.at(-1)!, length: truck.length, width: truck.width });

export const level2Hooks: LevelSimHooks = {
  pickupBlocked: (at, radius) => truckLane.some(h => overlaps(at, h, radius + 0.3)),
  companionBoarding: (world, e) => !!world.missions?.l2?.boardCompanion(e),
  /** The truck crew (the driver is part of it) and the trapped civilians until the doors open. */
  storyProtected(world, e, playing) {
    const l2 = world.missions?.state.l2;
    return playing && !!l2 && !l2.doorsOpenAt && (l2.crewIds.includes(e.id) || l2.trappedIds.includes(e.id));
  },
};
