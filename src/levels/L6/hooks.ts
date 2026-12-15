/** Level 6 decisions inside the shared systems (LevelSimHooks in src/sim/level/level.ts). */
import type { LevelSimHooks } from '../../sim/level/level';
import { l6Of } from './access';
import { subwayDistrictDecor } from './decor';
import { closeStationShell } from './stationShell';
import { subwayDistrictId } from '../../content/districts/types';
import { followerTracking } from '../../core/MotionResponse';
import { dHypot } from '../../core/deterministicMath';

export const level6Hooks: LevelSimHooks = {
  infected: {
    pursuitObstacle(_world, target) {
      return target.archetype === 'l6.service-gate';
    },
    lungeRecovery(_world, target) {
      return target?.archetype !== 'l6.service-gate';
    },
    focusDecision(_world, actor, targetId, phase, holdsOrder) {
      const brain = actor.infected?.human;
      return phase === 'sight'
        ? !!(brain?.mode === 'attracted' && brain.search.completeApproach)
        : holdsOrder || brain?.focusId === targetId;
    },
    restoreFocus(actor, focus) {
      const brain = actor.infected?.human;
      if (!brain) return;
      brain.focusId = focus.id;
      if (Object.hasOwn(focus, 'until')) brain.focusUntil = focus.until;
      else delete brain.focusUntil;
    },
  },
  layout: {
    decor: {
      placements: district => subwayDistrictDecor(district),
    },
    /** The drawn station walls and columns are solid (PO 12-15 "I can walk through the wall"). */
    finalizeDistrict(districtId, layout) {
      if (districtId === subwayDistrictId) closeStationShell(layout);
    },
  },
  followers: {
    tracking: {
      response(world, e) {
        if (e.companion) return undefined;
        const leader = world.entities.get(1);
        return leader && dHypot(leader.survivor?.velocity.x ?? 0, leader.survivor?.velocity.z ?? 0) > 0.2 ? followerTracking : undefined;
      },
    },
    formation: {
      plan: (world, e) => l6Of(world.systems.missions)?.plan(e),
    },
    defence: {
      /** The subway column regroups on its leader until collected and owns unarmed travel (and travel once out). */
      record(world, e) {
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
