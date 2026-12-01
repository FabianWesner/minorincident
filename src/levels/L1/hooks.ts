/** Level 1 behaviour at the shared systems' hook points (LevelSimHooks in src/sim/missions/level.ts). */
import type { LevelSimHooks } from '../../sim/missions/level';
import { forecourtHumanBrain, prepareForecourt } from './forecourt';

export const level1Hooks: LevelSimHooks = {
  /** The garage-house reservation binds only once the house is picked. */
  turnReserve: (world, _victim, reserved) => (world.missions?.state.l1?.house?.house ? reserved : 0),
  beforeInfectedTick: world => prepareForecourt(world.infected!, world.entities.get(1)!.transform),
  drivesActor: (world, e, point) => point === 'human-brain' && forecourtHumanBrain(world, e),
  /** The depot clerk, the lab technician until the delivery, the firefighter while the fire station is the objective. */
  storyProtected(world, e, playing) {
    const s = world.missions?.state;
    if (!playing || !s?.l1) return false;
    return (
      e.id === s.l1.clerkId ||
      (e.id === s.l1.techId && !s.l1.delivered) ||
      (e.id === s.l1.firefighterId && s.steps.firestation?.status === 'active')
    );
  },
};
