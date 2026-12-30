import { expect, test } from 'vitest';
import { SimWorld } from '../../src/sim/root/SimWorld';

// L8 (12-30): the monkey came within a metre of a rescued ally on its waiting place. Allies have no flight record of the
// street people, and the shared flight wrote into it.
test.each([false, true])('a held follower steps away from a biter beside it (flight record: %s)', async recorded => {
  const world = new SimWorld();
  await world.init();
  world.loadScenario('horde-arena', 1);
  const p = world.entities.get(1)!.transform;
  const at = { x: p.x + 4, z: p.z };
  const e = world.entities.get(world.systems.npcs!.civilians.spawn('responder', at))!;
  if (recorded) e.civilian!.panic = { walkSpeed: 1, fleeSpeed: 2, startleTicks: 30, refuge: null, target: { x: 1, z: 1 }, repickAt: 0, noticed: -1 };
  else delete e.civilian!.panic;
  const biter = world.systems.infected!.spawn('infected.runner', { x: at.x + 0.8, z: at.z });
  const before = { ...e.transform };
  world.followers.run(e, { mode: 'hold', slot: { ...at, reachM: 0 }, pace: { baseMs: 3 }, fleesBiterM: 2 });
  expect(biter).toBeDefined();
  expect(e.civilian!.state).toBe('flee');
  expect(e.transform.x).toBeLessThan(before.x);
  expect(e.civilian!.panic?.target ?? null).toBeNull();
  world.dispose();
});
