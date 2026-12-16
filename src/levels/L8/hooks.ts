import { FLOW_BEYOND_M } from '../../sim/followers/goal';
/** Level 8 decisions inside the shared systems (LevelSimHooks in src/sim/level/level.ts). */
import type { LevelSimHooks } from '../../sim/level/level';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../sim/world/types';
import { l8Of } from './access';
import { followerTracking } from '../../core/MotionResponse';
import { levelEightLayouts } from './layout';
import { followingTravel } from '../../sim/followers/motionStrategy';
import { arenaBoss, carrierTarget } from './actorState';

/**
 * The old elephant is protected during the calm tour. The breach starts the same transformation as the other zoo
 * animals; its fight still waits for the yard.
 */
function elephantDormant(world: SimWorld, entity: EntitySnapshot): boolean {
  if (entity.civilian?.enclosureAnimal !== 'elephant' || entity.infection) return false;
  const s = l8Of(world.systems.missions)?.mission.state;
  return !!s && !s.states.breached;
}

export const level8Hooks: LevelSimHooks = {
  actorCombat(_world, entity) {
    if (!arenaBoss(entity)) return undefined;
    return { directScale: true, protectHit: true, heavyPoise: true, avoidHeavyReaction: true, minimumReactionTicks: 8, immunePin: true };
  },
  damageScale(world, target, hit) {
    const boss = arenaBoss(target);
    if (!boss || hit.arenaScenery) return undefined;
    const exposed = world.tick < boss.exposedUntil;
    const multiplier = boss.arena === 'gorilla' ? (exposed ? 0.28 : 0.08) : exposed ? 1.8 : 0.6;
    // PO 2026-12-16 ("even the soldiers can join and help me fighting these four animals"): armed allies' rounds count like
    // hers (they were cut to 20 %, about 0.5 % of the animals' damage in the seed-1 bot run); every other source (other
    // infected, unowned hits) keeps the 20 % cut. The animals' health is unchanged.
    const armedAlly = hit.sourceId !== 1 && !!world.entities?.get(hit.sourceId)?.civilian?.ally?.gun;
    return multiplier * (hit.sourceId === 1 || armedAlly ? 1 : 0.2);
  },
  infected: {
    retainPopulationActor: (_world, entity) => !!arenaBoss(entity),
    projectileSelection(_world, entity) {
      const boss = arenaBoss(entity);
      return boss ? { heavyObjects: boss.arena === 'gorilla', elevatedSight: !!boss.roof, lightOnly: (boss.barrage ?? 0) > 0 } : undefined;
    },
    excludeSupportActor: (_world, entity) => !!arenaBoss(entity),
    projectileBase(_world, entity) {
      const boss = arenaBoss(entity);
      return boss?.arena === 'gorilla' ? (boss.barrage ? 18 : 65) : undefined;
    },
    fixedForSeparation(_world, entity) {
      const brain = entity.infected;
      return !!(arenaBoss(entity)?.arena === 'elephant' && brain?.specialAttack && brain.specialAttack.stage !== 'recovery');
    },
    preservesGrab: (_world, entity) => arenaBoss(entity)?.arena === 'monkey',
    struggle(world, pressed) {
      const ai = world.systems.infected;
      const lion = ai?.active.find(
        e =>
          e.health.current > 0 &&
          arenaBoss(e)?.arena === 'lion' &&
          !!e.infected &&
          e.infected.grabUntil > world.tick &&
          (e.infected.heardTargetId ?? 0) <= 1,
      );
      if (!lion) return false;
      if (pressed && ++lion.infected!.grabHits >= 2) ai!.releasePin(lion.id);
      return true;
    },
    pinReleased(world, entity, until) {
      const brain = entity.infected,
        boss = arenaBoss(entity);
      if (boss?.arena !== 'lion' || until <= world.tick) return;
      const recoveryUntil = world.tick + 90;
      boss.exposedUntil = recoveryUntil;
      boss.readyAt = Math.max(boss.readyAt, recoveryUntil);
      if (brain?.specialAttack) {
        brain.specialAttack.stage = 'recovery';
        brain.specialAttack.recoveryUntil = recoveryUntil;
      }
    },
    reservesActor: (_world, entity) => !!arenaBoss(entity) || !!carrierTarget(entity),
    focusDecision(world, actor, target, phase, holdsOrder) {
      const brain = actor.infected?.human;
      if (phase === 'notice') return holdsOrder || brain?.focusId === target;
      return !!(
        brain?.mode === 'attracted' &&
        brain.search.completeApproach &&
        holdsOrder &&
        brain.focusId === target &&
        world.tick < (brain.focusUntil ?? 0)
      );
    },
    /** The boss arenas drive their bosses and carriers. */
    driveActor(world, e) {
      const zoo = l8Of(world.systems.missions);
      if (!zoo) return false;
      const b = e.infected;
      if (!b) return false;
      return !!(carrierTarget(e) && zoo.bosses.controlCarrier(e)) || !!(arenaBoss(e) && zoo.bosses.control(e));
    },
  },
  layout: { geometry: { prepare: layouts => levelEightLayouts(layouts) } },
  /** The zoo story drives its followers. */
  followers: {
    travel: {
      plan(world, e, goal, speed, stop) {
        return {
          ...followingTravel.plan(world, e, goal, speed, stop),
          flowFromM: e.companion ? Math.min(FLOW_BEYOND_M, l8Of(world.systems.missions)?.flowFromM ?? Infinity) : FLOW_BEYOND_M,
        };
      },
    },
    tracking: { response: (_world, e) => (e.companion ? undefined : followerTracking) },
    formation: { plan: (world, e) => l8Of(world.systems.missions)?.plan(e) },
  },
  /** The dormant elephant (untargeted; it stays human also after the result), Private Reyes, and Major Hale until he falls. */
  protects(world, e, how, playing) {
    if (elephantDormant(world, e)) return true;
    if (how !== 'stays-human') return false;
    const s = l8Of(world.systems.missions)?.mission.state;
    if (!playing || !s) return false;
    return e.id === s.actors.privateReyes || (e.id === s.actors.majorHale && !s.states['hale-fallen']);
  },
  civilians: {
    /** After the breach the boarding column owns the following survivors. */
    step: (world, _e, point) => (point === 'column' && l8Of(world.systems.missions)?.breached ? 'survivor' : undefined),
  },
};
