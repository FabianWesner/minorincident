import { afterEach, expect, test } from 'vitest';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import { l2 } from '../../../src/levels/L2/data';
import { l2Of } from '../../../src/levels/L2/access';
import { loadMission } from '../../../tools/sim-runner/load';

let world: SimWorld | undefined;
afterEach(() => world?.dispose());

test('the crew steps clear of the market doors before they swing open; no leaf throws anybody aside', async () => {
  const { world: w, mission } = await loadMission('L2', 1);
  world = w;
  const s = w.systems.missions!.state.l2!,
    level = l2Of(mission)!;
  w.systems.combat!.damage.god = true;
  level.completed('calm');
  level.completed('ride');
  const last = new Map<number, { x: number; z: number }>(),
    leapt: string[] = [];
  let swept: number[] = [];
  for (let i = 0; i < 60 * 60 && (!s.doorsOpenAt || w.tick < s.doorsOpenAt + 90); i++) {
    const shut = !s.doorsOpenAt;
    w.update();
    const crew = s.crewIds.map(id => w.entities.get(id)!).filter(e => !e.hidden && !e.infected && e.health.current > 0);
    // As the doors open nobody stands where the leaves go: 1.2 m about each hinge, in front of the door.
    if (shut && s.doorsOpenAt)
      swept = crew
        .filter(({ transform: t }) =>
          Object.values(l2.rescue.doorways).some(d => {
            const out = (t.x - d.x) * d.nx + (t.z - d.z) * d.nz,
              aside = (t.x - d.x) * d.nz + (t.z - d.z) * d.nx;
            return out > 0 && [1.19, -1.19].some(h => Math.hypot(out - 0.17, aside - h) < 1.2 && Math.abs(aside) < 1.6);
          }),
        )
        .map(e => e.id);
    for (const e of crew) {
      const { x, z } = e.transform,
        p = last.get(e.id);
      if (s.atDoorsAt && p && Math.hypot(x - p.x, z - p.z) > 0.35) leapt.push(`${e.id} ${Math.hypot(x - p.x, z - p.z).toFixed(1)} m, ${w.tick - s.atDoorsAt} ticks at the doors`);
      last.set(e.id, { x, z });
    }
  }
  expect(s.doorsOpenAt).toBeGreaterThan(0);
  expect(swept).toEqual([]);
  expect(leapt).toEqual([]);
}, 120_000);
