/** Level 7 behaviour at the shared systems' hook points (LevelSimHooks in src/sim/missions/level.ts). */
import type { LevelSimHooks } from '../../sim/missions/level';
import { l7Contains } from './layout';
import { formationBack } from '../../sim/missions/missionHelpers';

export const level7Hooks: LevelSimHooks = {
  /** The evacuation detail rescues a grabbed following evacuee before its Alpha target. */
  rescueFirst: (world, id) => !!world.l7Encounters?.state.roster.some(r => r.status === 'following' && r.id === id),
  /** An evacuee's bite costs its shown health first; only the bite that empties it kills or turns. */
  woundsFollower: (world, target, biter) => !!world.l7Encounters?.woundFollower(target, biter),
  followerOverride: (world, e) => !!world.l7Encounters?.follower(e),
  /**
   * The escape route owns unarmed travel, boarding and rear-guard regrouping. Repeated self-defence flight used to steer
   * a trailing evacuee away from the courier and into frontage pockets; each nearby biter restarted that flight before
   * the connected follow route could recover it. An armed follower rejoins at the ordinary pace once outside its slot.
   */
  followerDefence(world, e) {
    const encounters = world.l7Encounters;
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
          Math.hypot(e.transform.x - group.x, e.transform.z - group.z) <= formationBack(c.survivor!.slot) + 3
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
  /** At the boarding doors the stationary courier yields to her own followers. */
  courierYields: world => world.l7Departure?.state.phase === 'boarding',
  districtContains: l7Contains,
  /**
   * The courier's rocket opens a route for the column. Civilian splash already deals no HP damage, but its generic
   * reaction knocked the living followers flat for 90 ticks and shoved them into the attackers they were escaping.
   */
  damageImmune: (world, hit, source, target) =>
    source.id === 1 &&
    hit.actionId === 'weapon.rocket-launcher' &&
    hit.type === 'explosive' &&
    !target.infected &&
    !target.infection &&
    !!world.l7Encounters?.state.roster.some(r => r.id === target.id && r.status === 'following'),
};
