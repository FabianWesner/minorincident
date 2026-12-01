/** Level 6 behaviour at the shared systems' hook points (LevelSimHooks in src/sim/missions/level.ts). */
import type { LevelSimHooks } from '../../sim/missions/level';

export const level6Hooks: LevelSimHooks = {
  npcNavigation: (world, e) => world.missions?.l6?.navigationFor(e),
  /** Followers displaced onto a walkable side walkway must cross the crowd lane edge back to the column. */
  crossesNavOnly: (world, e) => !!world.missions?.state.l6?.survivors.some(r => r.id === e.id && r.status === 'following'),
  followerOverride: (world, e) => !!world.missions?.l6?.follower(e),
  /** The subway column regroups on its leader until collected and owns unarmed travel (and travel once out). */
  followerDefence(world, e) {
    const subway = world.missions?.state.l6;
    if (!subway) return undefined;
    const row = subway.survivors.find(r => r.id === e.id);
    return {
      column: true,
      injured: row?.injured,
      group: row && !row.collected ? { x: subway.leaderX, z: subway.leaderX < 25 ? subway.leaderZ : 15 } : undefined,
      straggler: row?.straggler,
      travel(armed) {
        if (!row || (armed && row.status !== 'out')) return undefined;
        e.civilian!.dangerUntil = 0;
        return world.missions!.l6!.follower(e);
      },
    };
  },
  /** Leaving the subway the dog keeps close and slow. */
  companionPhase: world => (world.missions?.state.l6?.phase === 'exit' ? { leadS: 0.65, paceMs: 2.2, paceWithinM: 10 } : undefined),
  /**
   * Rescued actors past Northgate (they stay drawn on the night street, but crossing ends their exposure), the first
   * survivor until the gate, and the medic until the first breach.
   */
  storyProtected(world, e, playing) {
    const s = world.missions?.state.l6;
    if (!playing || !s) return false;
    const id = e.id;
    if (s.survivors.some(r => r.id === id && r.status === 'out')) return true;
    if (id === s.survivors[0]?.id && !s.gateAt) return true;
    if (world.tick < s.breach1At) {
      const medic = s.survivors.find(r => r.key === 'rosa' || r.routine === 'treat');
      if (id === medic?.id) return true;
    }
    return false;
  },
};
