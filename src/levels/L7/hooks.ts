/** Level 7 decisions inside the shared systems (LevelSimHooks in src/sim/missions/level.ts). */
import type { LevelSimHooks } from '../../sim/missions/level';
import { l7Contains, levelSevenLayouts } from './layout';
import { northgateDecor } from './decor';
import { formationBack } from '../../sim/missions/missionHelpers';
import { l7DepartureOf, l7EncountersOf } from './services';
import { dHypot } from '../../core/deterministicMath';

export const level7Hooks: LevelSimHooks = {
  layout: { prepare: layouts => levelSevenLayouts(layouts), contains: l7Contains, decor: northgateDecor },
  /** The evacuation detail rescues a grabbed following evacuee before its Alpha target. */
  allies: { rescueFirst: (world, id) => !!l7EncountersOf(world)?.state.roster.some(r => r.status === 'following' && r.id === id) },
  /** An evacuee's bite costs its shown health first; only the bite that empties it kills or turns. */
  infected: { woundsFollower: (world, target, biter) => !!l7EncountersOf(world)?.woundFollower(target, biter) },
  drivesActor: (world, e, point) => point === 'follower' && !!l7EncountersOf(world)?.follower(e),
  followers: {
    /**
     * The escape route owns unarmed travel, boarding and rear-guard regrouping. Repeated self-defence flight used to steer
     * a trailing evacuee away from the courier and into frontage pockets; each nearby biter restarted that flight before
     * the connected follow route could recover it. An armed follower rejoins at the ordinary pace once outside its slot.
     */
    defence(world, e) {
      const encounters = l7EncountersOf(world);
      if (!encounters) return undefined;
      return {
        column: false,
        injured: encounters.state.roster.find(r => r.id === e.id)?.injured,
        travel(armed, group) {
          const c = e.civilian!,
            a = c.ally;
          if (
            armed &&
            world.missions!.state.steps.departure.status !== 'active' &&
            dHypot(e.transform.x - group.x, e.transform.z - group.z) <= formationBack(c.survivor!.slot) + 3
          )
            return undefined;
          c.dangerUntil = 0;
          if (a) {
            a.targetId = 0;
            a.strikeAt = 0;
            a.step = undefined;
            a.run = null;
            a.engaged = false;
          }
          return encounters.follower(e);
        },
      };
    },
  },
  /** At the boarding doors the stationary courier yields to her own followers. */
  contact: { courierYields: world => l7DepartureOf(world)?.state.phase === 'boarding' },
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
