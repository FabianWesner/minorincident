/** Level 1 decisions inside the shared systems (LevelSimHooks in src/sim/level/level.ts). */
import type { CourierMelee, LevelSimHooks } from '../../sim/level/level';
import type { GameEvent } from '../../sim/world/types';
import { l1v2 } from './data';
import { markDestructible, neighbourhoodStock } from '../../sim/district/destruction';
import { forecourtHumanBrain, prepareForecourt } from './forecourt';
import { levelOneLayouts } from './layout';

/** The authored courier melee values (fists, bat, bat finisher). */
const courierMelee: CourierMelee = {
  fists: l1v2.combat.unarmedDamage[0],
  bat: l1v2.combat.batDamage,
  batFinisher: l1v2.combat.batFinisherDamage,
  finisherFromBase: 30,
};
const infectedCrowdModels = ['inf.common-worker'];
const noiseEvents: GameEvent['type'][] = ['l1.blast', 'l1.screams'];

export const level1Hooks: LevelSimHooks = {
  layout: {
    prepare: layouts => markDestructible(levelOneLayouts(layouts), neighbourhoodStock()),
    /** The garage's fence opening stays clear of displaced furniture. */
    clearExitAnchor: () => 'garage-door',
  },
  /** The blast arms the parked car alarms. */
  props: { alarmsArmOn: () => 'l1.blast' },
  damage: { courierMelee: () => courierMelee },
  civilians: { infectedCrowdModels: () => infectedCrowdModels, noiseEvents: () => noiseEvents },
  infected: {
    retiresFarInfected: () => true,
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
