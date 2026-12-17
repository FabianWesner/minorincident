import { leashToTerritory } from '../../sim/ai/infected/reactions';
import { contactGoal, escortBesideM, finishContacts, observeContact, shouldYieldContact } from './contactObservation';
import { neighbourhoodSenses } from './senses';
/** Level 5 decisions inside the shared systems (LevelSimHooks in src/sim/level/level.ts). */
import type { LevelSimHooks } from '../../sim/level/level';
import { markDestructible, neighbourhoodStock } from '../../sim/district/destruction';
import { l5 } from './data';
import { survivorFollow } from '../../data/survivorRoster';
import { levelFiveLayouts } from './aftermathLayout';
import { l5Of } from './access';
import { followerTracking } from '../../core/MotionResponse';
import { bandCatchUpMs, followerInCombat } from '../../sim/followers/pace';
import { dHypot } from '../../core/deterministicMath';
import { companionTravel } from '../../sim/followers/motionStrategy';

export const level5Hooks: LevelSimHooks = {
  infected: {
    senses: neighbourhoodSenses,
    territoryReturn: (world, entity, provoker) => {
      const brain = entity.infected;
      if (provoker || !brain?.territory) return false;
      return leashToTerritory(world.systems.infected!, entity, brain, brain.territory);
    },
  },
  /** The neighbourhood stock is destructible; the aftermath's own dressing ('l5-*') stays intact. */
  layout: { geometry: { prepare: layouts => markDestructible(levelFiveLayouts(layouts), neighbourhoodStock('l5-')) } },
  followers: {
    contactGoal: contactGoal,
    escortBesideM: escortBesideM,
    shouldYieldContact: shouldYieldContact,
    observeContact: observeContact,
    finishContacts: finishContacts,
    travel: companionTravel,
    catchUp: {
      // PO 12-17 ("the slow walking survivors makes it very hard to protect them"): a survivor keeps up with a moving
      // courier in a fight as well, and one out of the band never closes slower than the band's run pace.
      speed(world, e, previous, base, perceived) {
        if (perceived <= 0.8) return base;
        const player = world.entities.get(1)!.transform,
          cap = bandCatchUpMs(perceived, dHypot(previous.x - player.x, previous.z - player.z), base);
        return followerInCombat(world, e) ? Math.max(base, cap) : cap;
      },
    },
    tracking: {
      response: (world, e) =>
        e.companion || e.civilian?.survivor?.briskAt === world.tick ? { ...followerTracking, acceleration: 24, omega: 22 } : undefined,
    },
    formation: {
      plan(world, e, shared) {
        if (!shared || e.civilian?.survivor?.mode !== 'follow') return undefined;
        return { mode: 'formation', band: { ...survivorFollow, ingress: l5Of(world.systems.missions)?.ingress(e) ?? undefined } };
      },
    },
  },
  civilians: {
    /** The metro ingress owns the following survivors; the sheltered station residents keep their indoor routines. */
    step(world, _e, point) {
      if (!l5Of(world.systems.missions)) return undefined;
      const l5s = world.systems.missions!.state.l5;
      if (point === 'column') return l5s?.metroAt ? 'survivor' : undefined;
      return undefined;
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
