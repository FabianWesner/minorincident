import { expect, test } from 'vitest';
import { runL4 } from '../../../tools/qa/acceptance/levels/L4/runner';
import { loadMission } from '../../../tools/sim-runner/load';
import { isLiveInfected } from '../../../src/core/liveInfected';
import type { EntitySnapshot } from '../../../src/sim/world/types';

/**
 * PO 2026-12-17 ("There is a Yoga group of peds just watching.... something is wrong here", L4 hide step near edge-in-4): no
 * unarmed civilian holds the cower pose in one place for more than 2 s while a live infected is within 15 m and a flee path
 * is clear (a walkable, visible spot 3 m straight away from that infected). Exempt: a doorstep wait whose entry is due
 * (`refuge/shelter`, entry within 1.5 s): that person is going into cover. Also no group crouches in lockstep (≤ 2 people
 * share one cower start tick). One complete-bot L4 run, real input only.
 */
test('L4 seed 1: no frozen cower with an infected within 15 m and a clear flee path; no synchronized cower group', async () => {
  const { world: w, mission: m } = await loadMission('L4', 1);
  const nav = w.systems.infected!.nav;
  const streak = new Map<number, { since: number; x: number; z: number }>();
  const offenders: string[] = [];
  let lockstep = 0;
  const report = runL4(w, m, 'complete', {
    seed: 1,
    maxSeconds: 600,
    stopWhen: () => {
      if (w.tick % 10 !== 0 || !m.state.l4?.turnAt) return false;
      const infected = w.systems.infected!.active.filter(a => isLiveInfected(a) && !a.corpse && !a.hidden);
      const starts = new Map<number, number>();
      for (const e of w.entities.iterate()) {
        const c = e.civilian;
        if (!c || e.hidden || e.health.current <= 0 || c.ally || c.survivor || c.pet || e.infection || c.story?.clip !== 'npc-cower') {
          streak.delete(e.id);
          continue;
        }
        starts.set(c.story.start, (starts.get(c.story.start) ?? 0) + 1);
        let near: EntitySnapshot | undefined,
          nd = 15;
        for (const a of infected) {
          const d = Math.hypot(a.transform.x - e.transform.x, a.transform.z - e.transform.z);
          if (d < nd) [near, nd] = [a, d];
        }
        const anchor = c.schedule?.[c.scheduleStep ?? 0]?.anchor,
          entering = anchor === 'refuge/shelter' && c.panic?.doorAt !== undefined && w.tick - c.panic.doorAt <= 90;
        const s = streak.get(e.id);
        if (!near || entering || (s && Math.hypot(e.transform.x - s.x, e.transform.z - s.z) > 0.5)) {
          streak.delete(e.id);
          if (!near || entering) continue;
        }
        const cur = streak.get(e.id) ?? { since: w.tick, x: e.transform.x, z: e.transform.z };
        streak.set(e.id, cur);
        if (w.tick - cur.since <= 120) continue;
        const dx = e.transform.x - near.transform.x,
          dz = e.transform.z - near.transform.z,
          d = Math.hypot(dx, dz) || 1,
          away = { x: e.transform.x + (dx / d) * 3, z: e.transform.z + (dz / d) * 3 };
        if (nav.clear(away.x, away.z, 0.35) && nav.visible(e.transform, away, 0.3))
          offenders.push(
            `#${e.id} ${e.archetype} at (${e.transform.x.toFixed(1)}, ${e.transform.z.toFixed(1)}) tick ${w.tick}: cowering ${((w.tick - cur.since) / 60).toFixed(1)} s, infected ${nd.toFixed(1)} m, anchor ${anchor}`,
          );
        streak.delete(e.id);
      }
      for (const n of starts.values()) lockstep = Math.max(lockstep, n);
      return false;
    },
  });
  expect(report.outcome).toBe('complete');
  expect(offenders, offenders.slice(0, 10).join('\n')).toEqual([]);
  expect(lockstep, 'people sharing one cower start tick').toBeLessThanOrEqual(2);
}, 300_000);
