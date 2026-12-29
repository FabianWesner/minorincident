/** Level 1 decisions inside the shared systems (LevelSimHooks in src/sim/level/level.ts). */
import type { LevelSimHooks } from '../../sim/level/level';
import { markDestructible, neighbourhoodStock } from '../../sim/district/destruction';
import { levelOneLayouts } from './layout';
import { l1v2 } from './data';

export const level1Hooks: LevelSimHooks = {
  damage: {
    base(hit, source, melee) {
      if (source.id !== 1 || hit.type !== 'melee') return undefined;
      if (melee === 'fists') return l1v2.combat.unarmedDamage[0];
      if (melee === 'bat') return hit.base >= 30 ? l1v2.combat.batFinisherDamage : l1v2.combat.batDamage;
      return undefined;
    },
  },
  layout: {
    geometry: {
      prepare: layouts => markDestructible(levelOneLayouts(layouts), neighbourhoodStock()),
    },
  },
  /** The blast arms the parked car alarms. */
  infected: {
    /** The garage-house reservation binds only once the house is picked. */
    turnReserve: (world, _victim, reserved) => (world.systems.missions?.state.l1?.house?.house ? reserved : 0),
  },
  /** The depot clerk and the lab technician (non-fighting story actors who hand over / receive the parcel). The fire
   * station firefighter is a fighting ally and stays mortal; if he falls, the station invitation is simply skipped. */
  protects(world, e, how, playing) {
    const s = world.systems.missions?.state;
    if (how !== 'stays-human' || !playing || !s?.l1) return false;
    return e.id === s.l1.clerkId || (e.id === s.l1.techId && !s.l1.delivered);
  },
};
