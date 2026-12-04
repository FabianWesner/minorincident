import { setupLabAlly } from './labAlly';
import { ridePose, installRide, rideRemaining } from './labRide';
import type { LevelSceneSpec, LabLayoutRules } from '../../sim/level/labFixture';
import { setupFixture } from './labFixtures';
/** Exposes the authored geometry and controllers needed by Scene Lab through the level package. */
import { l2TruckPath } from './data';
import { truckBodyOverlap } from './L2TruckDrive';
import { truckWallOverlap } from './L2TruckDrive';
import { type TruckRideState } from './L2TruckDrive';
import { L2TruckDrive } from './L2TruckDrive';
import { truckPoseAt } from './L2TruckDrive';
import { l2Of } from './access';
export const labTools = {
  'truck-ride-remaining': rideRemaining,
  'scene-ally': setupLabAlly,
  'truck-ride-pose': ridePose,
  'truck-ride-install': installRide,
  'fixture-rescue': setupFixture,
  'rescue-truck-path': l2TruckPath,
  'truck-body-overlap': truckBodyOverlap,
  'truck-wall-overlap': truckWallOverlap,
  'truck-drive': L2TruckDrive,
  'truck-pose': truckPoseAt,
  'rescue-controller': l2Of,
};
declare module '../../sim/level/levelTools' {
  interface LevelTools {
    'truck-ride-remaining': typeof rideRemaining;
    'truck-ride-pose': typeof ridePose;
    'truck-ride-install': typeof installRide;
    'fixture-rescue': typeof setupFixture;

    'rescue-truck-path': typeof l2TruckPath;
    'truck-body-overlap': typeof truckBodyOverlap;
    'truck-wall-overlap': typeof truckWallOverlap;
    'truck-ride-state': TruckRideState;
    'truck-drive': typeof L2TruckDrive;
    'truck-pose': typeof truckPoseAt;
    'rescue-controller': typeof l2Of;
  }
}

export const labLayout = (spec: LevelSceneSpec): Partial<LabLayoutRules> => ({
  authoredStart: !!spec.l2Release,
  fullColliders: !!spec.l2Release,
  allAnchors: !!spec.l2Release,
});
