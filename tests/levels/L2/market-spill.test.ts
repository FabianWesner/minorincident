import { expect, test } from 'vitest';
import { LooseBodies, LooseBody, looseLimit, type Surface } from '../../../src/render/loose/LooseBodies';
import { fruit } from '../../../src/render/loose/scatter';
import { marketSpill } from '../../../src/levels/L2/views/marketSpill';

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
