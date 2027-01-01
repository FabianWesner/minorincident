/**
 * QA 2026-12-31: seen from behind her, four infected came into being 18 m ahead on the boulevard, and the dog 10 m before her
 * eyes. Both places were only outside the picture of the game. Whoever arrives in the zoo is hidden from where she stands,
 * whichever way she looks; and the first of them are close to her within 20 s although she and the whole detail shoot at them.
 */
import { expect, test } from 'vitest';
import { l8LegWaves } from '../../../src/levels/L8/data/legWaves';
import { l8Of } from '../../../src/levels/L8/access';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import { loadLevel } from '../../../tools/sim-runner/load';
import { runLevel } from '../../../tools/sim-runner/levels';
import { inSight, watchArrivals } from '../../helpers/arrivals';

test('nobody comes into being in sight of her, and the first are close to her within 20 s of the breach', async () => {
  const arrivals = watchArrivals(),
    near = { afterS: Infinity, m: 10 },
    /** Who came on each leg between two enclosures, and how near to her the first of them got. */
    legs = l8LegWaves.map(({ bit, count }) => ({ bit, count, ids: [] as number[], nearM: Infinity }));
  const onTick = (w: SimWorld) => {
    arrivals.look(w);
    const zoo = l8Of(w.systems.missions)!,
      her = w.entities.get(1)!.transform;
    for (const e of w.systems.infected!.active)
      if (e.health.current > 0 && !e.hidden && Math.hypot(e.transform.x - her.x, e.transform.z - her.z) < near.m)
        near.afterS = Math.min(near.afterS, (w.tick - zoo.state.breachedAt) / 60);
    for (const leg of legs) {
      if (zoo.state.legCame?.bit === leg.bit)
        for (const a of zoo.state.arrivals) if (a.tick === w.tick && !leg.ids.includes(a.id)) leg.ids.push(a.id);
      for (const id of leg.ids) {
        const at = w.entities.get(id)?.transform;
        if (at) leg.nearM = Math.min(leg.nearM, Math.hypot(at.x - her.x, at.z - her.z));
      }
    }
  };
  await runLevel('L8', 'complete', 1, 300, 'auto', undefined, undefined, 0, { onTick });
  expect(arrivals.come.filter(a => a.infected).length).toBeGreaterThan(40);
  expect(inSight(arrivals.come)).toEqual([]);
  expect(near.afterS, 'the first within 10 m, seconds after the breach').toBeLessThanOrEqual(20);
  for (const leg of legs) {
    expect(leg.ids.length, `leg ${leg.bit}: all of its cohort`).toBe(leg.count);
    expect(leg.nearM, `leg ${leg.bit}: they come into reach of her and the rifles`).toBeLessThan(25);
  }
}, 400_000);

test('what is hidden from her does not depend on where she or the picture looks', async () => {
  const w = await loadLevel('L8', 1),
    { director } = w.systems.infected!,
    her = w.entities.get(1)!.transform,
    behindTheWall = { x: 20, z: 92 },
    acrossThePlaza = { x: -4, z: 52 };
  try {
    for (const yaw of [0, 1.6, 3.1, -1.6]) {
      her.yaw = yaw;
      Object.assign(director.camera, { halfWidth: yaw ? 1 : 50, halfDepth: yaw ? 1 : 50 });
      expect(director.hiddenFromHer(behindTheWall)).toBe(true);
      expect(director.hiddenFromHer(acrossThePlaza), 'over the low barriers').toBe(false);
    }
  } finally {
    w.dispose();
  }
}, 120_000);

test('the card counts who of her group is missing, not the whole zoo', async () => {
  const w = await loadLevel('L8', 1),
    zoo = l8Of(w.systems.missions)!;
  try {
    zoo.update();
    const [first, second] = zoo.followers(),
      stranger = [...w.entities.iterate()].find(e => e.civilian && !e.civilian.survivor && !e.civilian.enclosureAnimal)!;
    expect(zoo.lostFromGroup()).toBe(0);
    first.health.current = stranger.health.current = 0;
    second.civilian!.state = 'finished';
    zoo.rosterCacheTick = -1;
    expect(zoo.lostFromGroup()).toBe(2);
  } finally {
    w.dispose();
  }
}, 120_000);
