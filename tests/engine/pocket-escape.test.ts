// A body in a small grid pocket (a shop room whose door is narrower than the walk grid's clearance, a porch alley) must
// walk out through the gap. On the crowd lane the plain A* fails fast there and its small search starts the pocket
// escape; the stand-in route for unreachable goals (8e1e3c93) must not pre-empt it, or the body walks to the pocket
// wall and strikes 'no-route' forever.
import { afterEach, expect, test } from 'vitest';
import { SimWorld } from '../../src/sim/root/SimWorld';
import { NavGrid } from '../../src/sim/nav/NavGrid';
import { componentLabels } from '../../src/sim/nav/gridQueries';
import { steer, type SteerResult } from '../../src/sim/steering/steer';
import { freshRoute } from '../../src/sim/steering/route';

const worlds: SimWorld[] = [];
afterEach(() => {
  for (const w of worlds.splice(0)) w.dispose();
});

test('crowd lane: a body in a small pocket with a narrow door walks out toward a goal beyond it', async () => {
  const w = new SimWorld();
  worlds.push(w);
  await w.init();
  w.loadScenario('horde-arena', 1);
  const ai = w.systems.infected!;
  for (const enemy of [...ai.active]) ai.release(enemy);
  // A 4 x 4 m room (x 10..14, z -2..2) with a 0.9 m door in its east wall (z -0.45..0.45): a 0.3 m body fits through, the
  // grid cells in the door lie within the clearance of its jambs, so the room is its own small grid component.
  const t = 0.1,
    walls = [
      { x: 12, z: -2 - t, halfX: 2 + 2 * t, halfZ: t },
      { x: 12, z: 2 + t, halfX: 2 + 2 * t, halfZ: t },
      { x: 10 - t, z: 0, halfX: t, halfZ: 2 },
      { x: 14 + t, z: -1.225, halfX: t, halfZ: 0.775 },
      { x: 14 + t, z: 1.225, halfX: t, halfZ: 0.775 },
    ];
  const nav = new NavGrid(
    { width: 40, depth: 40 },
    walls.map(wall => ({ ...wall, y: 1, halfY: 1 })),
    0.45,
    { x: 12, z: 0 },
  );
  const e = w.entities.get(ai.spawn('infected.runner', { x: 11, z: 0 }, { state: 'idle' }))!;
  Object.assign(e.transform, { x: 11, z: 0 });
  const goal = { x: 24, z: 6 },
    radius = 0.3,
    parts = componentLabels(nav, w.tick)!,
    start = nav.startCell(e.transform, radius),
    to = nav.nearestCell(goal.x, goal.z, radius);
  expect(start).toBeGreaterThanOrEqual(0);
  expect(parts.labels[start], 'the room is its own grid component').not.toBe(parts.labels[to]);
  expect(parts.sizes[parts.labels[start]], 'a pocket').toBeLessThan(400);
  const route = freshRoute(),
    seen = new Set<SteerResult>();
  let out = false;
  for (let tick = 0; tick < 900 && !out; tick++) {
    w.tick++;
    ai.paths.serve(w.tick);
    const result = steer(w, e, route, goal.x, goal.z, {
      nav,
      radius,
      speed: 2,
      gain: 2,
      solve: { lane: 'crowd' },
      unstick: { radius },
      move: (vx, vz) => {
        e.transform.x += vx / 60;
        e.transform.z += vz / 60;
      },
    });
    seen.add(result);
    out = e.transform.x > 14.5;
  }
  expect(seen.has('escaping'), `results: ${[...seen].join(', ')}`).toBe(true);
  expect(out, `the body left the room (at ${e.transform.x.toFixed(2)}, ${e.transform.z.toFixed(2)})`).toBe(true);
});
