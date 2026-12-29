import { afterEach, expect, test, vi } from 'vitest';
import { SimWorld } from '../../src/sim/root/SimWorld';
import { walkNpc } from '../../src/sim/locomotion/walk';
import { freshRoute } from '../../src/sim/steering/route';
import { actorRadius } from '../../src/sim/world/SolidRegistry';

const worlds: SimWorld[] = [];
afterEach(() => {
  for (const w of worlds.splice(0)) w.dispose();
});

// g-headless-qa (L10 farm gate): a follower whose goal has room routes with a wide clearance (`routeRadius`, the body
// plus 0.4 m round posts). Through a courier-width gap the wide radius sees the path node beside the body but never the
// next one, so the body stood on (or, with the companion's acceleration limit, orbited) that node after every re-plan.
test('steering: a wide route clearance never holds a body at its path node in front of a narrow gap', async () => {
  const w = new SimWorld();
  worlds.push(w);
  await w.init();
  w.loadScenario('horde-arena', 1);
  for (const enemy of [...w.systems.infected!.active]) w.systems.infected!.release(enemy);
  const nav = w.systems.infected!.nav;
  // The L10 farm gate in local coordinates: a thin fence along x = 1 with a 2.2 m gate (z -1.1..1.1); the body stands
  // 1 m in front of the fence just past the gate's north post, the goal is beyond the gate.
  nav.setBlocker(990011, { x: 1, z: 6, halfX: 0.035, halfZ: 4.9 } as never, true);
  nav.setBlocker(990012, { x: 1, z: -6, halfX: 0.035, halfZ: 4.9 } as never, true);
  const walker = w.entities.get(w.systems.npcs!.civilians.spawn('cashier', { x: 0, z: 2 }))!,
    goal = { x: 8, z: -0.5 },
    route = freshRoute(),
    radius = actorRadius(walker),
    wide = radius + 0.4;
  expect(nav.visible(walker.transform, goal, radius), 'the goal needs a route').toBe(false);
  vi.spyOn(w.systems.npcs!.civilians, 'update').mockImplementation(() => {
    walkNpc(w, walker, goal, 2, route, 0.2, 1600, nav, { routeRadius: wide });
  });
  let ticks = 0;
  while (walker.transform.x < 2 && ticks < 600) {
    w.update();
    ticks++;
  }
  expect(walker.transform.x, `stuck at (${walker.transform.x.toFixed(2)}, ${walker.transform.z.toFixed(2)})`).toBeGreaterThan(2);
  expect(ticks).toBeLessThan(300);
});
