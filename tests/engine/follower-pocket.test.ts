import { expect, test } from 'vitest';
import { NavGrid } from '../../src/sim/nav/NavGrid';
import { walkNpc } from '../../src/sim/locomotion/walk';
import { freshRoute } from '../../src/sim/steering/route';
import { spawnEscortFixture } from '../helpers/escortFixture';
import { SimWorld } from '../../src/sim/root/SimWorld';

const wall = (x: number, z: number, halfX: number, halfZ: number) => ({ x, z, y: 1, halfX, halfZ, halfY: 1 });

test('a follower leaves a room whose only gap is narrower than the route grid and out of sight', async () => {
  const world = new SimWorld();
  await world.init();
  world.loadScenario('horde-arena', 1);
  // An L-shaped room: the follower stands in the east arm, the 1 m gap (body 0.7 m, grid clearance 1.3 m) is at the end of the south arm.
  const nav = new NavGrid(
    { width: 40, depth: 40 },
    [
      wall(0, -4, 6.3, 0.3), // north
      wall(6, -1, 0.3, 3.3), // east
      wall(2.5, 2, 3.8, 0.3), // inner corner, south side of the east arm
      wall(-1, 5, 0.3, 3.3), // inner corner, east side of the south arm
      wall(-6, 2, 0.3, 6.3), // west
      wall(-5.15, 8, 1.15, 0.3), // south, left of the gap (x -4..-3)
      wall(-1.85, 8, 1.15, 0.3), // south, right of the gap
    ],
    0.65,
  );
  const e = world.entities.get(spawnEscortFixture(world, { x: 4, z: -1 }))!;
  const route = freshRoute(),
    goal = { x: 4, z: 14 };
  for (let i = 0; i < 60 * 40 && Math.hypot(e.transform.x - goal.x, e.transform.z - goal.z) > 0.5; i++) {
    walkNpc(world, e, goal, 2.2, route, 0.1, 1600, nav);
    world.tick++;
  }
  expect(Math.hypot(e.transform.x - goal.x, e.transform.z - goal.z), `stuck at ${e.transform.x}, ${e.transform.z}`).toBeLessThan(0.5);
  world.dispose();
});
