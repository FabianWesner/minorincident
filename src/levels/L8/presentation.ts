/** Level 8 presentation: the zoo escape shot, the exit gate opening and the canopy thinning over the boss arenas. */
import type { LevelPresentation } from '../../sim/missions/levelPresentation';
import { l8BossArenas } from './data/bosses';

export const levelEightPresentation: LevelPresentation = {
  view: { cooperativeLoad: true, soloPreRender: true },
  cameraPose: world => world.missions?.l8?.cameraPose() ?? null,
  canopyThinning: (world, at) => {
    if (world.scenario !== 'L8') return undefined;
    const arena = l8BossArenas.find(a => Math.hypot(at.x - a.centre.x, at.z - a.centre.z) < a.radius + 2);
    return arena ? { x: arena.centre.x, z: arena.centre.z, radius: arena.radius } : undefined;
  },
  // The breached east perimeter gate (L8 only) and the escape gate once the chase starts.
  zooExit: world => {
    const departure = world.missions?.l8?.state;
    const escapeOpen = departure?.departureFrom ? Math.min(1, (world.tick - departure.chaseAt) / 90) : 0;
    if (world.scenario === 'L8') {
      const gateBreakAt = departure?.perimeterGateBreaks?.[3];
      const breachOpen = gateBreakAt === null || gateBreakAt === undefined ? 0 : Math.max(0, Math.min(1, (world.tick - gateBreakAt) / 90));
      return Math.max(breachOpen, escapeOpen);
    }
    return departure ? escapeOpen : undefined;
  },
};
