/** Level 5 behaviour at the shared systems' hook points (LevelSimHooks in src/sim/missions/level.ts). */
import type { LevelSimHooks } from '../../sim/missions/level';
import { l5 } from './data';

export const level5Hooks: LevelSimHooks = {
  /** The party queues for the Metro shaft. */
  queueing: world => !!world.missions?.state.l5?.metroAt,
  survivorIngress: (world, e) => world.missions?.l5?.ingress(e) ?? undefined,
  /**
   * The lookout until the shutter, the station crew, and a freshly found survivor: a newly opened hiding place needs a
   * short regrouping window before ordinary bites/grabs can kill or turn its unarmed survivor (the mission clock is
   * checkpointed and shifted on restore with the rescue record).
   */
  storyProtected(world, e, playing) {
    const s = world.missions?.state.l5;
    if (!playing || !s) return false;
    const id = e.id;
    if ((id === s.lookoutId && !s.shutterAt) || s.stationIds.includes(id)) return true;
    return s.survivors.some(
      r => r.id === id && (r.status === 'hidden' || (r.status === 'following' && world.tick < r.foundAt + l5.follow.rescueGraceS * 60)),
    );
  },
};
