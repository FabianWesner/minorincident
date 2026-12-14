import { evacuationRescue } from './allyTactics';
/** Level 7 decisions inside the shared systems (LevelSimHooks in src/sim/level/level.ts). */
import type { LevelSimHooks } from '../../sim/level/level';
import { levelSevenLayouts } from './layout';
import { northgateDecor } from './decor';
import { formationBack } from '../../sim/followers/formations';
import { l7EncountersOf } from './services';
import { dHypot } from '../../core/deterministicMath';
import { followerTracking } from '../../core/MotionResponse';
import { isLiveInfected } from '../../core/liveInfected';
import { followingTravel } from '../../sim/followers/motionStrategy';

export const level7Hooks: LevelSimHooks = {
  infected: { focusDecision: (_world, _actor, _target, phase) => (phase === 'notice' ? true : undefined) },
  layout: { geometry: { prepareWithAftermath: (layouts, context) => {
    return levelSevenLayouts(layouts, context.aftermathLayout);
  } }, decor: { placements: northgateDecor } },
  /** The evacuation detail rescues a grabbed following evacuee before its Alpha target. */
  allies: {
    tactics: evacuationRescue,
  },
  followers: {
    /** The departure keeps its resting evacuees facing where they stopped instead of glancing around. */
    idleGlances: () => false,
    travel: followingTravel,
    catchUp: {
      speed(world, e, _previous, base, perceived) {
        const player = world.entities.get(1)!.transform;
        // perf: the two range tests come first (pure reads and sight tests: the same answer).
        const inCombat = world.systems.infected!.active.some(other => {
          const nearFollower = dHypot(other.transform.x - e.transform.x, other.transform.z - e.transform.z) <= 14,
            nearCourier = dHypot(other.transform.x - player.x, other.transform.z - player.z) <= 18;
          return (
            (nearFollower || nearCourier) &&
            isLiveInfected(other) &&
            ((nearFollower && world.systems.infected!.nav.visible(e.transform, other.transform, 0)) ||
              (nearCourier && world.systems.infected!.nav.visible(player, other.transform, 0)))
          );
        });
        return !inCombat && perceived > 0.8 ? Math.max(base, perceived * 1.05) : base;
      },
    },
    tracking: { response: (_world, e) => (e.companion ? followerTracking : undefined) },
    formation: {
      plan: (world, e) => l7EncountersOf(world)?.plan(e),
    },
    defence: {
      /**
       * The escape route owns unarmed travel, boarding and rear-guard regrouping. Repeated self-defence flight used to steer
       * a trailing evacuee away from the courier and into frontage pockets; each nearby biter restarted that flight before
       * the connected follow route could recover it. An armed follower rejoins at the ordinary pace once outside its slot.
       */
      record(world, e) {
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
