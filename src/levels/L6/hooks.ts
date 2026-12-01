/** Level 6 decisions inside the shared systems (LevelSimHooks in src/sim/missions/level.ts). */
import type { LevelSimHooks } from '../../sim/missions/level';
import { l6Of } from './access';
import { subwayDistrictDecor } from './decor';

export const level6Hooks: LevelSimHooks = {
  layout: { decor: district => subwayDistrictDecor(district) },
  drivesActor: (world, e, point) => point === 'follower' && !!l6Of(world.missions)?.follower(e),
  followers: {
    navigation: (world, e) => l6Of(world.missions)?.navigationFor(e),
    /** Followers displaced onto a walkable side walkway must cross the crowd lane edge back to the column. */
    crossesNavOnly: (world, e) => !!world.missions?.state.l6?.survivors.some(r => r.id === e.id && r.status === 'following'),
    /** The subway column regroups on its leader until collected and owns unarmed travel (and travel once out). */
    defence(world, e) {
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
          return l6Of(world.missions)!.follower(e);
        },
      };
    },
    columnStep: (world, e) => void l6Of(world.missions)?.follower(e),
  },
  /** Leaving the subway the dog keeps close and slow. */
  companion: {
    phase: world => (world.missions?.state.l6?.phase === 'exit' ? { leadS: 0.65, paceMs: 2.2, paceWithinM: 10 } : undefined),
  },
  civilians: {
    /** The retreat and exit own the following column: guards walk it as allies, the rest as survivors. */
    step(world, e, point) {
      if (!l6Of(world.missions)) return undefined;
      const l6 = world.missions!.state.l6,
        c = e.civilian!;
      if (point !== 'column' || !l6 || (l6.phase !== 'retreat' && l6.phase !== 'exit')) return undefined;
      if (c.survivor && c.ally && c.ally.run && l6.survivors.some(r => r.id === e.id && r.status === 'following')) return 'ally';
      return 'survivor';
    },
    shelterResident: (world, id) => !!l6Of(world.missions) && !!world.missions!.state.l6?.survivors.some(r => r.id === id),
  },
  /**
   * Rescued actors past Northgate (they stay drawn on the night street, but crossing ends their exposure), the first
   * survivor until the gate, and the medic until the first breach.
   */
  protects(world, e, how, playing) {
    const s = world.missions?.state.l6;
    if (how !== 'stays-human' || !playing || !s) return false;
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
