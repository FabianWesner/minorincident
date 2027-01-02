/**
 * QA 2027-01-01, for all three views: nobody comes into being or ceases to be where she could see it, whichever way she looks.
 * The metro's infected step out of a hatch or a service door, and begin well behind its dark opening, one behind the other.
 */
import { expect, test } from 'vitest';
import { l6Of } from '../../../src/levels/L6/access';
import { runLevel } from '../../../tools/sim-runner/levels';
import { inSight, watchArrivals } from '../../helpers/arrivals';

test('the infected step out of the dark behind a hatch, and whoever is taken away is behind a shut gate', async () => {
  const arrivals = watchArrivals(),
    begun = new Set<number>(),
    wrong: string[] = [],
    vanished: string[] = [],
    told: string[] = [];
  let gone = 0,
    filmAt = Infinity;
  await runLevel('L6', 'complete', 1, 300, 'auto', undefined, undefined, 0, {
    onTick: w => {
      arrivals.look(w);
      const s = w.systems.missions!.state.l6!,
        her = w.entities.get(1)!.transform;
      if (w.systems.missions!.state.phase !== 'playing') filmAt = Math.min(filmAt, w.tick);
      for (const a of arrivals.gone.slice(gone)) {
        const shut = s.gates.some(g => g.closedAt && !g.brokenAt && a.x < g.x && her.x > g.x);
        if (a.seen && !shut) vanished.push(...inSight([a]));
      }
      gone = arrivals.gone.length;
      const gate = s.gates.filter(g => her.x > g.x).at(-1);
      if (
        w.systems.missions!.state.subtitle?.id === 'l6-gate-wait' &&
        gate &&
        l6Of(w.systems.missions!)!.gateStatus(gate.id).startsWith('Everyone through')
      )
        told.push(`${(w.tick / 60).toFixed(2)} s at ${gate.x}`);
      for (const [door, way] of Object.entries(s.doorways ?? {})) {
        const depth = (id: number) => (way.z - w.entities.get(id)!.transform.z) * way.nz;
        const waiting = (way.walking ?? []).filter(one => depth(one.id) > 0.5);
        for (const { id } of way.walking ?? []) {
          if (begun.has(id)) continue;
          begun.add(id);
          if (depth(id) < 1) wrong.push(`${id} begins ${depth(id).toFixed(2)} m behind door ${door}`);
        }
        for (const a of waiting)
          for (const b of waiting)
            if (a.id < b.id && (a.lane ?? 0) === (b.lane ?? 0) && Math.abs(depth(a.id) - depth(b.id)) < 0.5)
              wrong.push(`${a.id} and ${b.id} stand in each other behind door ${door}`);
      }
    },
  });
  console.log('[l6-unseen]', { begun: begun.size, gone: arrivals.gone.length });
  expect(begun.size, 'who came through a door').toBeGreaterThan(20);
  expect(wrong).toEqual([]);
  expect(vanished).toEqual([]);
  expect(told, 'asked to wait although everybody is through').toEqual([]);
  // The film of the exit begins with a cut, and the dog sits beside her.
  expect(inSight(arrivals.come.filter(a => a.tick < filmAt))).toEqual([]);
}, 400_000);
