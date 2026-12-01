/** Level 4 behaviour at the shared systems' hook points (LevelSimHooks in src/sim/missions/level.ts). */
import type { LevelSimHooks } from '../../sim/missions/level';
import { l4BreakableLine } from './layout';
import { worldAssets } from '../../assets/worldDefinitions';
import { overlaps, type Hull } from '../../sim/interact/PickupPlacement';
import { l4, l4Route, l4RoutePose, l4ConvoyStations, l4ConvoyPose } from './data';

const route = l4Route(),
  stations = l4ConvoyStations(route.length);
/** The convoy's stop poses (scripted, no physics vehicle) and its travel corridor: no pack appears in a passing wheel. */
const convoyStops: Hull[] = l4.convoy.vehicles.map((v, i) => ({
  ...l4ConvoyPose(route, stations.end[i], i, stations.end[i]),
  length: v.len,
  width: v.wid,
}));
const convoyLane: Hull[] = Array.from({ length: Math.ceil(route.length / 2) + 1 }, (_, i) => ({
  ...l4RoutePose(route, Math.min(route.length, i * 2)),
  length: 3,
  width: 4,
}));

const breakableLine = new Set(l4BreakableLine.map(line => line.placementId));

export const level4Hooks: LevelSimHooks = {
  /** The fairground's breakable perimeter line replaces the authored fence placements. */
  passengerHull: (world, e) => world.missions?.l4?.passengerHull(e),
  clearOfConvoy: (world, at, e, radius) => world.missions?.l4?.clearOfConvoy(at, e, radius),
  pickupBlocked(at, radius) {
    if ([...convoyStops, ...convoyLane].some(h => overlaps(at, h, radius + 0.5))) return true;
    const fuel = worldAssets['veh.fuel-truck'].dimensions,
      tank = worldAssets['veh.tank'].dimensions,
      end = l4.tank.path.at(-1)!;
    return (
      overlaps(at, { ...l4.fuelTruck, length: fuel.x, width: fuel.z }, radius + 0.3) ||
      overlaps(at, { x: end[0], z: end[1], yaw: Math.PI / 2, length: tank.x, width: tank.z }, radius + 0.3)
    );
  },
  replacedPlacements: districtId => (districtId === 'D-FAIR' ? breakableLine : undefined),
  /** The quartermaster until he hands over the gun. */
  storyProtected(world, e, playing) {
    const l4 = world.missions?.state.l4;
    return playing && !!l4 && !l4.gunAt && e.id === l4.qmId;
  },
};
