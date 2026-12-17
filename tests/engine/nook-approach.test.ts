// A melee chaser's final approach into a 1 m nook off a 1.1 m corridor (the L4 north-breach nook at (-27.3, -5.3),
// lane/wall-slide): starting with its body against the corridor's south face, it must take
// the corridor and turn into the nook, not push into the nook's east wall. Guards the shared steer + nav.move path; the
// L4 seed-3 stall that motivated it was a corgi capsule plugging the corridor, not this path.
import { afterEach, expect, test } from 'vitest';
import { SimWorld } from '../../src/sim/root/SimWorld';
import { NavGrid } from '../../src/sim/nav/NavGrid';
import { steer, type SteerResult } from '../../src/sim/steering/steer';
import { freshRoute } from '../../src/sim/steering/route';

const worlds: SimWorld[] = [];
afterEach(() => {
  for (const w of worlds.splice(0)) w.dispose();
});

test('a melee chaser beside the corridor wall turns into a 1 m nook and reaches its target', async () => {
  const w = new SimWorld();
  worlds.push(w);
  await w.init();
  w.loadScenario('horde-arena', 1);
  const ai = w.systems.infected!;
  for (const enemy of [...ai.active]) ai.release(enemy);
  // Corridor x -1..6, z -1.1..0 (open to the east); nook x 0..1, z 0..3 (dead end) off its south side.
  const t = 0.1,
    walls = [
      { x: 2.5, z: -1.1 - t, halfX: 3.5 + 2 * t, halfZ: t },
      { x: 3.5, z: t, halfX: 2.5, halfZ: t },
      { x: -0.5, z: t, halfX: 0.5, halfZ: t },
      { x: -1 - t, z: -0.55, halfX: t, halfZ: 0.55 + 2 * t },
      { x: -t, z: 1.5, halfX: t, halfZ: 1.5 },
      { x: 1 + t, z: 1.5, halfX: t, halfZ: 1.5 },
      { x: 0.5, z: 3 + t, halfX: 0.5 + 2 * t, halfZ: t },
    ];
  const nav = new NavGrid(
    { width: 40, depth: 40 },
    walls.map(wall => ({ ...wall, y: 1, halfY: 1 })),
    0.35,
    { x: 2, z: 0 },
    null,
    0.25,
  );
  const radius = 0.35,
    target = { x: 0.5, z: 1.8 };
  const e = w.entities.get(ai.spawn('infected.runner', { x: 1.6, z: -0.4 }, { state: 'idle' }))!;
  // 1.6 m east of the nook, its body touching the corridor's south face, as #346 stood.
  Object.assign(e.transform, { x: 1.6, z: -0.37 });
  const route = freshRoute(),
    seen = new Set<SteerResult>();
  let arrivedAt = -1;
  for (let tick = 0; tick < 20 * 60 && arrivedAt < 0; tick++) {
    w.tick++;
    ai.paths.serve(w.tick);
    const result = steer(w, e, route, target.x, target.z, {
      nav,
      radius,
      speed: 3.2,
      gain: 2,
      waypointBrake: 2,
      melee: true,
      directEvery: 6,
      solve: { lane: 'crowd' },
      lookAhead: 6,
      reach: 0.6,
      stall: { mode: 'moved', ticks: 45, minM: 0.35, strikes: 2 },
      unstick: { radius: radius * 0.6 },
      move: (vx, vz) => nav.move(e.transform, vx / 60, vz / 60, radius),
    });
    seen.add(result);
    // Never deeper into a wall than the walk grid's own margin cut allows.
    for (const wall of walls) {
      const dx = Math.max(Math.abs(e.transform.x - wall.x) - wall.halfX, 0),
        dz = Math.max(Math.abs(e.transform.z - wall.z) - wall.halfZ, 0);
      expect(Math.hypot(dx, dz), `tick ${tick} inside wall at ${wall.x},${wall.z}`).toBeGreaterThan(radius - 0.2);
    }
    if (result === 'arrived') arrivedAt = tick;
  }
  expect(
    arrivedAt,
    `results ${[...seen].join(', ')}; at ${e.transform.x.toFixed(2)}, ${e.transform.z.toFixed(2)}`,
  ).toBeGreaterThanOrEqual(0);
  expect(arrivedAt / 60, 'reaches melee range within 4 s').toBeLessThan(4);
  expect(e.transform.z, 'inside the nook').toBeGreaterThan(0.3);
});
