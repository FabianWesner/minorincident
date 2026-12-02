/** Level 6 decisions inside the shared systems (LevelSimHooks in src/sim/level/level.ts). */
import type { LevelSimHooks } from '../../sim/level/level';
import { l6Of } from './access';
import { subwayDistrictDecor } from './decor';

const nightExitFog = [{ anchor: 'night-exit', radiusM: 20 }];

export const level6Hooks: LevelSimHooks = {
  layout: {
    decor: district => subwayDistrictDecor(district),
    /** Metro and shelter lamps follow their own power circuits, not their placement's light group. */
    anchorPowered: group => group === 'metro-main' || group === 'metro-emergency' || group === 'shelter-camp',
  },
  props: {
    /** The night-exit gate stands on the raised street level above the stairs. */
    raisedSlotY: (_world, slot) => (slot === 'l6-night-exit' ? 3.9 : undefined),
    serviceGate: () => 'l6.service-gate',
  },
  /** The escort stays the threat's centre of gravity: target choice counts the courier 6 m closer. */
  perception: { courierPriorityM: () => -6 },
  /** No snow or rain near the night exit. */
  weather: { fogZones: () => nightExitFog },
  /** Retreating guards walk the subway column. */
  allies: { columnRetreat: () => true },
  /** An infected's courier focus survives her respawn (finite arrival assignments keep their breach). */
  respawn: { keepsFocus: () => true },
  followers: {
    plan: (world, e) => l6Of(world.systems.missions)?.plan(e),
    navigation: (world, e) => l6Of(world.systems.missions)?.navigationFor(e),
    /** Followers displaced onto a walkable side walkway must cross the crowd lane edge back to the column. */
    crossesNavOnly: (world, e) => !!world.systems.missions?.state.l6?.survivors.some(r => r.id === e.id && r.status === 'following'),
    /** The subway column regroups on its leader until collected and owns unarmed travel (and travel once out). */
    defence(world, e) {
      const subway = world.systems.missions?.state.l6;
      if (!subway) return undefined;
      const row = subway.survivors.find(r => r.id === e.id);
      return {
        column: true,
        injured: row?.injured,
        group: row && !row.collected ? { x: subway.leaderX, z: subway.leaderX < 25 ? subway.leaderZ : 15 } : undefined,
        straggler: row?.straggler,
        // The column plan owns unarmed travel (and an armed survivor's once out).
        planned: row && (!e.civilian!.ally || row.status === 'out') ? 'keep' : undefined,
      };
    },
  },
  /** Leaving the subway the dog keeps close and slow. */
  companion: {
    phase: world => (world.systems.missions?.state.l6?.phase === 'exit' ? { leadS: 0.65, paceMs: 2.2, paceWithinM: 10 } : undefined),
  },
  civilians: {
    /** The retreat and exit own the following column: guards walk it as allies, the rest as survivors. */
    step(world, e, point) {
      if (!l6Of(world.systems.missions)) return undefined;
      const l6 = world.systems.missions!.state.l6,
        c = e.civilian!;
      if (point !== 'column' || !l6 || (l6.phase !== 'retreat' && l6.phase !== 'exit')) return undefined;
      if (c.survivor && c.ally && c.ally.run && l6.survivors.some(r => r.id === e.id && r.status === 'following')) return 'ally';
      return 'survivor';
    },
    shelterResident: (world, id) => !!l6Of(world.systems.missions) && !!world.systems.missions!.state.l6?.survivors.some(r => r.id === id),
  },
  /**
   * Rescued actors past Northgate (they stay drawn on the night street, but crossing ends their exposure), the first
   * survivor until the gate, and the medic until the first breach.
   */
  protects(world, e, how, playing) {
    const s = world.systems.missions?.state.l6;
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
