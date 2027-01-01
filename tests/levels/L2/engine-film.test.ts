import { afterEach, expect, test, vi } from 'vitest';
import { loadMission } from '../../../tools/sim-runner/load';
import { EngineFilm } from '../../../src/levels/L2/views/engineFilm';
import { board } from '../../../src/levels/L2/rescue/ride';
import { l2Of } from '../../../src/levels/L2/access';
import { filmHost, watch } from '../../helpers/filmWatch';

afterEach(() => vi.unstubAllGlobals());

async function ride(skip: boolean) {
  const { world, mission } = await loadMission('L2', 1);
  try {
    const { s } = l2Of(mission)!;
    const until = (phase: string) => {
      for (let i = 0; s.phase !== phase; i++) {
        if (i > 6000) throw new Error(`No ${phase}`);
        world.update();
      }
    };
    until('alarm');
    board(l2Of(mission)!);
    until('ride');
    const host = filmHost(world),
      running = [...world.entities.iterate()].filter(e => e.civilian?.vehicleYield?.speed).length,
      scene = new EngineFilm(host),
      result = watch(host, scene, () => s.arrivedAt > 0 && world.tick >= s.arrivedAt + 30, skip ? 90 : undefined);
    scene.dispose();
    return { ...result, running, hurry: host.view.runUnseen(() => {}, 0) };
  } finally {
    world.dispose();
  }
}

test('the film of the ride with the engine lasts as long as the ride, and skipping it leaves the same game', async () => {
  const watched = await ride(false),
    skipped = await ride(true);
  expect(watched.filmed).toBeGreaterThan(60 * 9);
  expect(watched.filmed).toBeLessThan(60 * 12);
  expect(watched.running).toBe(3);
  expect(skipped.filmed).toBeLessThan(92);
  expect(skipped.unseen).toBeGreaterThan(300);
  expect(skipped.hurry).toBe(false);
  expect(skipped.hash).toBe(watched.hash);
}, 180_000);

test('all six firefighters appear inside the same open cab and cross its step one at a time', async () => {
  const { world, mission } = await loadMission('L2', 1);
  try {
    const level = l2Of(mission)!;
    const { s } = level;
    while (s.phase !== 'alarm' && world.tick < 3000) world.update();
    board(level);
    const seen = new Set<number>();
    while (!s.atDoorsAt && world.tick < 4000) {
      world.update();
      if (!s.crewExitAt) continue;
      const t = world.entities.get(s.truckId)!.transform;
      const descending = s.crewIds.map(id => world.entities.get(id)!).filter(e => !e.hidden && e.passengerOf === s.truckId);
      expect(descending.length).toBeLessThanOrEqual(1);
      const e = descending[0];
      if (!e || seen.has(e.id)) continue;
      seen.add(e.id);
      const dx = e.transform.x - t.x, dz = e.transform.z - t.z;
      expect(dx * Math.cos(t.yaw) - dz * Math.sin(t.yaw)).toBeCloseTo(2.1, 2);
      expect(dx * Math.sin(t.yaw) + dz * Math.cos(t.yaw)).toBeCloseTo(-0.7, 2);
    }
    expect([...seen]).toEqual(s.crewIds);
  } finally {
    world.dispose();
  }
});
