import { standardSenses } from '../../sim/ai/infected/senses';
import { sameTargetFocus } from '../../sim/ai/infected/focusPolicy';
/** Level 8 decisions inside the shared systems (LevelSimHooks in src/sim/level/level.ts). */
import type { LevelSimHooks } from '../../sim/level/level';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../sim/world/types';
import { l8Of } from './access';
import { followerTracking } from '../../core/MotionResponse';
import { levelEightLayouts } from './layout';

/**
 * The old elephant is protected during the calm tour. The breach starts the same transformation as the other zoo
 * animals; its fight still waits for the yard.
 */
function elephantDormant(world: SimWorld, entity: EntitySnapshot): boolean {
  if (entity.civilian?.enclosureAnimal !== 'elephant' || entity.infection) return false;
  const s = world.systems.missions?.state;
  if (s?.id !== 'L8') return false;
  return !s.states.breached;
}

export const level8Hooks: LevelSimHooks = {
  infected: {
    senses: standardSenses,
    sightingFocus: sameTargetFocus,
    /** The boss arenas drive their bosses and carriers. */
    driveActor(world, e) {
      const zoo = l8Of(world.systems.missions);
      if (!zoo) return false;
      const b = e.infected;
      if (!b) return false;
      return !!(b.arenaCarrier && zoo.bosses.controlCarrier(e)) || !!(b.arenaBoss && zoo.bosses.control(e));
    },
  },
  layout: { geometry: { prepare: layouts => levelEightLayouts(layouts) } },
  /** The zoo story drives its followers. */
  followers: {
    travel: { plan: (_world, e, _goal, speed) => ({ speed, routed: !!e.companion || e.civilian?.survivor?.mode === 'follow' }) },
    tracking: { response: (_world, e) => (e.companion ? undefined : followerTracking) },
    formation: { plan: (world, e) => l8Of(world.systems.missions)?.plan(e) },
  },
  /** The dormant elephant (untargeted; it stays human also after the result), Private Reyes, and Major Hale until he falls. */
  protects(world, e, how, playing) {
    if (elephantDormant(world, e)) return true;
    if (how !== 'stays-human') return false;
    const s = world.systems.missions?.state;
    if (!playing || s?.id !== 'L8') return false;
    return e.id === s.actors.privateReyes || (e.id === s.actors.majorHale && !s.states['hale-fallen']);
  },
  civilians: {
    /** After the breach the boarding column owns the following survivors. */
    step: (world, _e, point) => (point === 'column' && l8Of(world.systems.missions)?.breached ? 'survivor' : undefined),
  },
};
