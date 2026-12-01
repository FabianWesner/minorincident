/** Level 1 behaviour at the shared systems' hook points (LevelSimHooks in src/sim/missions/level.ts). */
import type { LevelSimHooks } from '../../sim/missions/level';

export const level1Hooks: LevelSimHooks = {
  /** The depot clerk, the lab technician until the delivery, the firefighter while the fire station is the objective. */
  storyProtected(world, e, playing) {
    const s = world.missions?.state;
    if (!playing || !s?.l1) return false;
    return (
      e.id === s.l1.clerkId ||
      (e.id === s.l1.techId && !s.l1.delivered) ||
      (e.id === s.l1.firefighterId && s.steps.firestation?.status === 'active')
    );
  },
};
