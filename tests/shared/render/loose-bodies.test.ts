import { expect, test } from 'vitest';
import { LooseBodies, LooseBody, looseLimit, type Surface } from '../../../src/render/loose/LooseBodies';
import { LooseView } from '../../../src/render/loose/LooseView';
import { fruit, marketSpill, looseShapes } from '../../../src/render/loose/scatter';
import { SimWorld } from '../../../src/sim/root/SimWorld';
import { stateHash } from '../../../src/sim/world/stateHash';
import type { DistrictView } from '../../../src/render/DistrictView';
import type { Materials } from '../../../src/render/Materials';

const flat: Surface = { ground: () => 0, walls: () => {} };
const paint = () => {};
function walk(low: boolean) {
  const scene = new LooseBodies(flat);
  scene.limit = low ? looseLimit.low : looseLimit.high;
  for (const d of marketSpill(low)) scene.add(new LooseBody(fruit, d.x, d.z, d.yaw, paint, d.scale));
  const step = () => scene.step(-46, -42, 18);
  // Cross all lanes of the authored fan at walking speed, then leave it alone.
  for (const x of [-47.15, -46.45, -45.75]) {
    for (let i = 0; i < 100; i++) {
      scene.sweep(x, 0.71, -40.5 - i * 0.04, 0, -0.04, 0.44, 2.4);
      step();
      expect(scene.awake.length).toBeLessThanOrEqual(scene.limit);
      for (const b of scene.awake) if (b.position.y < b.height) throw Error('floor penetration');
    }
  }
  for (let i = 0; i < 360; i++) step();
  return scene;
}

test.each([true, false])('the entire market spill rolls independently, sleeps and wakes again, low=%s', low => {
  const scene = walk(low);
  expect(scene.bodies).toHaveLength(low ? 17 : 29);
  expect(scene.awake).toHaveLength(0);
  const directions = new Set<number>();
  for (const b of scene.bodies) {
    expect(b.touched).toBe(true);
    const dx = b.position.x - b.x0,
      dz = b.position.z - b.z0;
    expect(Math.hypot(dx, dz)).toBeGreaterThan(0.015);
    directions.add(Math.round(12 * Math.atan2(dz, dx)));
    expect(b.position.y).toBe(b.height);
    expect(b.rotation.length()).toBeCloseTo(1);
  }
  expect(directions.size).toBeGreaterThan(6);
  const b = scene.bodies[0],
    saved = b.position.clone();
  scene.step(saved.x, saved.z, 16);
  expect(b.position.equals(saved)).toBe(true);
  scene.sweep(saved.x, 0.7, saved.z - 1, 0, 2, 0.4, 4);
  scene.step(saved.x, saved.z, 16);
  expect(b.position.equals(saved)).toBe(false);
  scene.reset();
  expect(scene.awake.length).toBe(0);
  expect(b.position.toArray()).toEqual([b.x0, b.height, b.z0]);
});

test.each([32, 96])('a blast cannot exceed the awake limit of %i', limit => {
  const scene = new LooseBodies(flat);
  scene.limit = limit;
  for (let i = 0; i < 150; i++) scene.add(new LooseBody(fruit, (i % 15) * 0.22, Math.floor(i / 15) * 0.22, 0, paint));
  scene.sweep(1, 0.4, 1, 0, 0, 6, 40, true);
  expect(scene.awake.length).toBe(limit);
  for (let i = 0; i < 250; i++) {
    scene.step(0, 0, 16);
    expect(scene.awake.length).toBeLessThanOrEqual(limit);
  }
  scene.step(80, 80, 16);
  expect(scene.awake.length).toBe(0);
});

test('a rolling apple wakes its neighbour and stays outside walls and raised kerbs', () => {
  const scene = new LooseBodies({
    ground: (_x, z) => (z < -0.4 ? 0.14 : 0),
    walls: (_, visit) => visit({ x: 1, y: 0.3, z: 0, halfX: 0.04, halfY: 0.3, halfZ: 2 }),
  });
  const a = new LooseBody(fruit, 0, 0, 0, paint),
    b = new LooseBody(fruit, 0.45, 0, 0, paint);
  scene.add(a);
  scene.add(b);
  scene.sweep(-0.1, 0.7, 0, 0.1, 0, 0.15, 5);
  expect(b.active).toBe(false);
  for (let i = 0; i < 240; i++) {
    if (i === 90) scene.sweep(b.position.x, 0.7, b.position.z + 0.1, 0, -0.1, 0.18, 4);
    scene.step(0, 0, 16);
    expect(b.position.x + b.radius).toBeLessThanOrEqual(0.96001);
    expect(b.position.z).toBeGreaterThan(-0.4);
  }
  expect(b.touched).toBe(true);
});

test('a running kick travels further and a ball rebounds higher than cardboard', () => {
  function run(speed: number, shape: typeof fruit) {
    const scene = new LooseBodies(flat);
    const b = new LooseBody(shape, 0, 0, 0, paint);
    scene.add(b);
    scene.sweep(-0.2, 0.7, 0, 0.2, 0, 0.2, speed);
    let rebound = 0;
    for (let i = 0; i < 360; i++) {
      scene.step(0, 0, 20);
      if (i > 10) rebound = Math.max(rebound, b.position.y - b.height);
    }
    return { travel: b.position.length(), rebound };
  }
  expect(run(5, fruit).travel).toBeGreaterThan(run(2, fruit).travel * 2);
  expect(run(6, looseShapes.ball).rebound).toBeGreaterThan(run(6, looseShapes.carton).rebound);
});

test('rolls down a ramp and drops to the next tread without sinking', () => {
  const ground = (x: number) => (x < 1 ? 0.42 - 0.3 * x : 0);
  const scene = new LooseBodies({ ground, walls: flat.walls });
  const b = new LooseBody(fruit, 0, 0, 0, paint);
  scene.add(b);
  scene.sweep(-0.1, 0.7, 0, 0.1, 0, 0.2, 1.8);
  let airborne = false;
  for (let i = 0; i < 240; i++) {
    scene.step(0, 0, 16);
    if (b.position.x >= 1 && b.position.y > b.height + 0.05) airborne = true;
    expect(b.position.y).toBeGreaterThanOrEqual(ground(b.position.x) + b.height);
  }
  expect(airborne).toBe(true);
  expect(b.position.y).toBe(b.height);
  expect(b.active).toBe(false);
});

test('the real view adapter leaves the full simulation state hash unchanged', async () => {
  async function replay(withView: boolean) {
    const world = new SimWorld();
    await world.init();
    world.loadScenario('survivor', 42);
    const district = { groundAt: flat.ground, world: { groundHeight: flat.ground } } as unknown as DistrictView;
    const view = new LooseView(district, {} as Materials);
    const apple = new LooseBody(fruit, 0.5, 0, 0, paint);
    view.physics.add(apple);
    const hashes = [];
    try {
      for (let tick = 0; tick < 100; tick++) {
        world.setInput({ move: { x: 1, z: 0 } });
        world.update();
        if (withView) view.update(world, false);
        if (tick % 10 === 0) hashes.push(stateHash(world.getState()));
      }
      expect(apple.touched).toBe(withView);
      return hashes;
    } finally {
      view.dispose();
      world.dispose();
    }
  }
  expect(await replay(true)).toEqual(await replay(false));
});
