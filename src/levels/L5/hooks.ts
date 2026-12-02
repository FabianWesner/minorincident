/** Level 5 decisions inside the shared systems (LevelSimHooks in src/sim/level/level.ts). */
import type { LevelSimHooks } from '../../sim/level/level';
import { markDestructible, neighbourhoodStock } from '../../sim/district/destruction';
import { l5 } from './data';
import { levelFiveLayouts } from '../../content/districts/fairhaven/aftermathLayout';
import { l5Of } from './access';

export const level5Hooks: LevelSimHooks = {
  /** The neighbourhood stock is destructible; the aftermath's own dressing ('l5-*') stays intact. */
  layout: { prepare: layouts => markDestructible(levelFiveLayouts(layouts), neighbourhoodStock('l5-')) },
  /** The party queues for the Metro shaft. */
  contact: { queueing: world => !!world.systems.missions?.state.l5?.metroAt },
  perception: { closeAwarenessAll: () => true, hearingFloor: () => true },
  followers: {
    ingress: (world, e) => l5Of(world.systems.missions)?.ingress(e) ?? undefined,
    sameTemperament: () => true,
    briskSkipsSway: () => true,
    escortCombat: () => true,
  },
  companion: { contactYieldTicks: () => 30 },
  infected: { shotRushM: () => 12, alphaKeepsTargetOnHearing: () => true },
  civilians: {
    armsSurvivors: () => true,
    /** The metro ingress owns the following survivors; the sheltered station residents keep their indoor routines. */
    step(world, e, point) {
      if (!l5Of(world.systems.missions)) return undefined;
      const l5s = world.systems.missions!.state.l5;
      if (point === 'column') return l5s?.metroAt ? 'survivor' : undefined;
      return point === 'sheltered' && l5s?.stationIds.includes(e.id) ? 'routine' : undefined;
    },
  },
  /**
   * The lookout until the shutter, the station crew, and a freshly found survivor: a newly opened hiding place needs a
   * short regrouping window before ordinary bites/grabs can kill or turn its unarmed survivor (the mission clock is
   * checkpointed and shifted on restore with the rescue record).
   */
  protects(world, e, how, playing) {
    const s = world.systems.missions?.state.l5;
    if (how !== 'stays-human' || !playing || !s) return false;
    const id = e.id;
    if ((id === s.lookoutId && !s.shutterAt) || s.stationIds.includes(id)) return true;
    return s.survivors.some(
      r => r.id === id && (r.status === 'hidden' || (r.status === 'following' && world.tick < r.foundAt + l5.follow.rescueGraceS * 60)),
    );
  },
};
