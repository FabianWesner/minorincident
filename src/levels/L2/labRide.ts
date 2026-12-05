import type { EntitySnapshot } from '../../sim/world/types';
import { l2TruckPath } from './data';
/** Owns Scene Lab passenger-ride setup through the shipped truck driver. */
import type { SimWorld } from '../../sim/root/SimWorld';
import type { LevelVehicleSpec } from '../../sim/level/labFixture';
import type { LevelVehicleRideMotion } from '../../sim/level/levelTools';
import { L2TruckDrive, truckPoseAt } from './L2TruckDrive';
import { SimPhase } from '../../core/EventBus';
declare module '../../sim/level/labFixture' {
  interface LevelVehicleSpec {
    /** Run the real passenger-ride driver, starting at an arc distance (fixture setup only). */ l2Ride?: {
      distanceM?: number;
      speedMs?: number;
    };
  }
}
type RideMotion = LevelVehicleRideMotion;
export const ridePose = (v: LevelVehicleSpec): Pick<EntitySnapshot['transform'], 'x' | 'z' | 'yaw'> | null => (v.l2Ride ? truckPoseAt(v.l2Ride.distanceM ?? 0) : null);
export function installRide(
  world: SimWorld,
  v: LevelVehicleSpec,
  entity: number,
  pose: ReturnType<typeof ridePose>,
  record: (motion: RideMotion) => void,
): boolean {
  if (!v.l2Ride) return false;
  const state = { truckId: entity, rideS: v.l2Ride.distanceM ?? 0, rideV: v.l2Ride.speedMs ?? 0 },
    driver = new L2TruckDrive(world, state);
  driver.prepare();
  record({ yaw: pose!.yaw, yawRateMaxDegS: 0, overlaps: 0, ride: state });
  let arrived = false;
  world.events.on(
    'sim.tick',
    () => {
      if (!arrived) arrived = driver.step();
    },
    SimPhase.missions,
  );
  return true;
}

/** Remaining distance on the authored passenger-ride path, for the Scene Lab report. */
export const rideRemaining = (value: unknown): number | null => {
  if (!value || typeof value !== 'object' || !('rideS' in value) || typeof value.rideS !== 'number') return null;
  return l2TruckPath.at(-1)!.s - value.rideS;
};
