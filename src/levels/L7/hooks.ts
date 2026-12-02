/** Level 7 decisions inside the shared systems (LevelSimHooks in src/sim/level/level.ts). */
import type { LevelSimHooks } from '../../sim/level/level';
import { l7Contains, levelSevenLayouts } from './layout';
import { northgateDecor } from './decor';
import { formationBack } from '../../sim/followers/formations';
import { l7DepartureOf, l7EncountersOf } from './services';
import { dHypot } from '../../core/deterministicMath';

export const level7Hooks: LevelSimHooks = {
  layout: { prepare: layouts => levelSevenLayouts(layouts), contains: l7Contains, decor: northgateDecor },
  /** The evacuation detail rescues a grabbed following evacuee before its Alpha target. */
  allies: {
    rescueFirst: (world, id) => !!l7EncountersOf(world)?.state.roster.some(r => r.status === 'following' && r.id === id),
    /** The evacuation detail runs with the moving courier and ranks close infected above Alphas. */
    runsWithLeader: () => true,
    closeThreatFirst: () => true,
  },
  /** A knocked-down evacuee is not walked across the street while its body is still on the ground. */
  civilians: { knockedFollowersWait: () => true },
  /** An evacuee's bite costs its shown health first; only the bite that empties it kills or turns. */
  infected: {
    woundsFollower: (world, target, biter) => !!l7EncountersOf(world)?.woundFollower(target, biter),
    /** Packs answer reports only within 35 m and otherwise hold their authored road lanes. */
    shotHearingM: () => 35,
  },
  followers: {
    plan: (world, e) => l7EncountersOf(world)?.plan(e),
    /** The evacuation is hurried: no resting group nature, and braking drops the tracking response. */
    hurried: () => true,
    brakesUntracked: () => true,
    /**
     * The escape route owns unarmed travel, boarding and rear-guard regrouping. Repeated self-defence flight used to steer
     * a trailing evacuee away from the courier and into frontage pockets; each nearby biter restarted that flight before
     * the connected follow route could recover it. An armed follower rejoins at the ordinary pace once outside its slot.
     */
    defence(world, e) {
      const encounters = l7EncountersOf(world);
      if (!encounters) return undefined;
      const p = world.entities.get(1)!.transform,
        s = e.civilian?.survivor;
      return {
        column: false,
        injured: encounters.state.roster.find(r => r.id === e.id)?.injured,
        // An armed follower near its slot outside the departure keeps self defence; otherwise the escape plan walks it.
        planned:
          !s ||
          (!!e.civilian!.ally &&
            world.systems.missions!.state.steps.departure.status !== 'active' &&
            dHypot(e.transform.x - p.x, e.transform.z - p.z) <= formationBack(s.slot) + 3)
            ? undefined
            : 'disengage',
      };
    },
  },
  /** At the boarding doors the stationary courier yields to her own followers. */
  contact: {
    courierYields: world => l7DepartureOf(world)?.state.phase === 'boarding',
    /** While the column departs, a follower rejected at a corpse or another evacuee keeps its resolved motion. */
    keepsResolvedMomentum: world => world.systems.missions?.state.steps.departure?.status === 'active',
  },
  damage: {
    /**
     * The courier's rocket opens a route for the column. Civilian splash already deals no HP damage, but its generic
     * reaction knocked the living followers flat for 90 ticks and shoved them into the attackers they were escaping.
     */
    immune: (world, hit, source, target) =>
      source.id === 1 &&
      hit.actionId === 'weapon.rocket-launcher' &&
      hit.type === 'explosive' &&
      !target.infected &&
      !target.infection &&
      !!l7EncountersOf(world)?.state.roster.some(r => r.id === target.id && r.status === 'following'),
  },
};
