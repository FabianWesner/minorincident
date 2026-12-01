/** Level 3 behaviour at the shared systems' hook points (LevelSimHooks in src/sim/missions/level.ts). */
import type { LevelSimHooks } from '../../sim/missions/level';

export const level3Hooks: LevelSimHooks = {
  rescueSquad: world => world.missions?.state.l3?.squadIds,
  /** The survivors waiting for the evacuation are no target. */
  ignoredByInfected: (world, e) => !!world.missions?.state.l3?.waitingIds?.includes(e.id),
  /** The waiting survivors, and the squad leader until the fallback. */
  storyProtected(world, e, playing) {
    const l3 = world.missions?.state.l3;
    if (!playing || !l3) return false;
    return !!l3.waitingIds?.includes(e.id) || (!l3.fallbackAt && e.id === l3.squadIds[0]);
  },
};
