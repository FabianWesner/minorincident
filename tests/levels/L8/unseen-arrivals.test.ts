/**
 * QA 2026-12-31: seen from behind her, four infected came into being 18 m ahead on the boulevard, and the dog 10 m before her
 * eyes. Both places were only outside the picture of the game. Whoever arrives in the zoo is hidden from where she stands,
 * whichever way she looks; and the first of them are close to her within 20 s although she and the whole detail shoot at them.
 */
import { expect, test } from 'vitest';
import { l8Of } from '../../../src/levels/L8/access';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import { loadLevel } from '../../../tools/sim-runner/load';
import { runLevel } from '../../../tools/sim-runner/levels';

const farM = 80;

test('nobody comes into being in sight of her, and the first are close to her within 20 s of the breach', async () => {
  const known = new Set<number>(),
    seen: string[] = [],
    near = { afterS: Infinity, m: 10 };
  let arrived = 0,
    last = { tick: 0, x: 0, z: 0 },
    dog: { x: number; z: number } | undefined;
  const watch = (w: SimWorld) => {
    const zoo = l8Of(w.systems.missions)!,
      director = w.systems.infected!.director,
      her = w.entities.get(1)!.transform,
      off = (at: { x: number; z: number }) => Math.hypot(at.x - her.x, at.z - her.z);
    // A retry sets both of them down anew, behind a dark screen.
    if (off(last) > 2 || w.tick < last.tick) dog = undefined;
    last = { tick: w.tick, x: her.x, z: her.z };
    for (const e of w.entities.iterate()) {
      const at = `${e.archetype} ${e.transform.x.toFixed(1)},${e.transform.z.toFixed(1)}, ${off(e.transform).toFixed(0)} m from her`;
      if (e.companion && !e.passengerOf && !e.hidden) {
        if (dog && Math.hypot(e.transform.x - dog.x, e.transform.z - dog.z) > 1 && !director.hiddenFromHer(e.transform, 0.6)) seen.push(at);
        dog = { x: e.transform.x, z: e.transform.z };
      }
      if (e.infected && !known.has(e.id) && zoo.state.arrivals.some(a => a.id === e.id && a.tick >= w.tick - 1)) {
        arrived++;
        if (off(e.transform) < farM && !director.hiddenFromHer(e.transform)) seen.push(at);
      }
      if (e.infected) known.add(e.id);
      if (e.infected && e.health.current > 0 && !e.hidden && off(e.transform) < near.m)
        near.afterS = Math.min(near.afterS, (w.tick - zoo.state.breachedAt) / 60);
    }
  };
  await runLevel('L8', 'complete', 1, 300, 'auto', undefined, undefined, 0, { onTick: watch });
  expect(arrived).toBeGreaterThan(40);
  expect(seen).toEqual([]);
  expect(near.afterS, 'the first within 10 m, seconds after the breach').toBeLessThanOrEqual(20);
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
