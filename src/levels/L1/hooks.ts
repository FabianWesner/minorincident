/** Level 1 decisions inside the shared systems (LevelSimHooks in src/sim/missions/level.ts). */
import type { LevelSimHooks } from '../../sim/missions/level';
import { markDestructible, neighbourhoodStock } from '../../sim/district/destruction';
import { forecourtHumanBrain, prepareForecourt } from './forecourt';
import { levelOneLayouts } from './layout';

export const level1Hooks: LevelSimHooks = {
  layout: { prepare: layouts => markDestructible(levelOneLayouts(layouts), neighbourhoodStock()) },
  infected: {
    beforeTick: world => prepareForecourt(world.infected!, world.entities.get(1)!.transform),
    /** The garage-house reservation binds only once the house is picked. */
    turnReserve: (world, _victim, reserved) => (world.missions?.state.l1?.house?.house ? reserved : 0),
  },
  drivesActor: (world, e, point) => point === 'human-brain' && forecourtHumanBrain(world, e),
  /** The depot clerk, the lab technician until the delivery, the firefighter while the fire station is the objective. */
  protects(world, e, how, playing) {
    const s = world.missions?.state;
    if (how !== 'stays-human' || !playing || !s?.l1) return false;
    return (
      e.id === s.l1.clerkId ||
      (e.id === s.l1.techId && !s.l1.delivered) ||
      (e.id === s.l1.firefighterId && s.steps.firestation?.status === 'active')
    );
  },
};
