/** Level 1 decisions inside the shared systems (LevelSimHooks in src/sim/level/level.ts). */
import type { LevelSimHooks } from '../../sim/level/level';
import { markDestructible, neighbourhoodStock } from '../../sim/district/destruction';
import { forecourtHumanBrain, prepareForecourt } from './forecourt';
import { levelOneLayouts } from './layout';

export const level1Hooks: LevelSimHooks = {
  layout: {
    geometry: {
      prepare: layouts => markDestructible(levelOneLayouts(layouts), neighbourhoodStock()),
    },
  },
  /** The blast arms the parked car alarms. */
  infected: {
    beforeTick: world => prepareForecourt(world.systems.infected!, world.entities.get(1)!.transform),
    /** The garage-house reservation binds only once the house is picked. */
    turnReserve: (world, _victim, reserved) => (world.systems.missions?.state.l1?.house?.house ? reserved : 0),
  },
  drivesActor: (world, e, point) => point === 'human-brain' && forecourtHumanBrain(world, e),
  /** The depot clerk, the lab technician until the delivery, the firefighter while the fire station is the objective. */
  protects(world, e, how, playing) {
    const s = world.systems.missions?.state;
    if (how !== 'stays-human' || !playing || !s?.l1) return false;
    return (
      e.id === s.l1.clerkId ||
      (e.id === s.l1.techId && !s.l1.delivered) ||
      (e.id === s.l1.firefighterId && s.steps.firestation?.status === 'active')
    );
  },
};
