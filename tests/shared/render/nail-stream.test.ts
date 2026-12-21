import { Matrix4, Vector3, type InstancedMesh } from 'three/webgpu';
import { expect, test } from 'vitest';
import { action } from '../../../src/data/actions/catalog';
import { Wounds } from '../../../src/render/characters/combat/Wounds';
import { NailStream } from '../../../src/render/vfx/NailStream';
import type { EntitySnapshot } from '../../../src/sim/world/types';

const speed = action('weapon.nail-gun').projectile!.speed;
function sizes(mesh: InstancedMesh) {
  const m = new Matrix4();
  return Array.from({ length: mesh.count }, (_, i) => {
    mesh.getMatrixAt(i, m);
    const scale = new Vector3().setFromMatrixScale(m);
    return { diameter: 2 * Math.max(scale.x, scale.z), length: scale.y, centre: new Vector3().setFromMatrixPosition(m) };
  });
}
test('a discharge draws several spaced steel streaks, with short, thin nails at a wall and no lingering rod', () => {
  const stream = new NailStream();
  stream.fire(0, { x: 1, y: 1.2, z: 0 }, { x: 1, y: 0, z: 0 }, 9, speed, true);
  stream.update(0.1);
  const flight = sizes(stream.mesh);
  expect(flight.length).toBe(8);
  expect(new Set(flight.filter((_, i) => !(i % 2)).map(s => s.centre.x)).size).toBe(4);
  for (const [i, s] of flight.entries()) {
    expect(s.diameter).toBeLessThan(i % 2 ? 0.03 : 0.015);
    expect(s.length).toBeLessThan(0.22);
    expect(s.centre.x).toBeGreaterThan(1);
  }
  stream.update(0.25);
  for (const s of sizes(stream.mesh)) {
    expect(s.centre.x).toBeGreaterThan(9.9);
    expect(s.centre.x).toBeLessThan(10);
    expect(s.length).toBeLessThan(0.1);
  }
  expect(stream.mesh.count).toBe(8);
  stream.update(0.97);
  expect(sizes(stream.mesh)[0].length).toBeLessThan(0.05);
  stream.update(1.3);
  expect(stream.mesh.count).toBe(0);
  stream.fire(2, { x: 0, y: 1, z: 1 }, { x: 0, y: 0, z: -1 }, 9, speed, false);
  stream.update(2.26);
  expect(stream.mesh.count).toBe(0);
  stream.dispose();
});

test.each([true, false])('a wall pin follows the posed body at fixed size and fades before release (high=%s)', high => {
  const wounds = new Wounds();
  const e = {
    body: {
      v: 1,
      missing: [],
      wounds: [],
      lodged: {
        zone: 'torso',
        tick: 20,
        actionId: 'weapon.nail-gun',
        sites: [{ zone: 'torso', heightM: 1.1 }],
        pin: { x: -1.6, y: 1, z: 0, wall: true, zone: 'torso', until: 320 },
      },
    },
  } as unknown as EntitySnapshot;
  const clip = { parts: ['torso'], matrices: new Matrix4().elements, frames: 1, duration: 1 };
  const sample = (tick: number, x: number, gore = true) => {
    wounds.begin(high, gore, false, undefined, tick);
    wounds.frozen(e, clip, 0, new Matrix4().makeScale(2, 2, 2).setPosition(x, 1, 0));
    return sizes(wounds.mesh.children[0] as InstancedMesh);
  };
  const [shank, head] = sample(21, 0);
  expect(shank.length).toBeLessThanOrEqual(0.1);
  expect(shank.diameter).toBeLessThan(0.015);
  expect(head.diameter).toBeLessThan(0.03);
  expect(sample(32, 1)[0].centre.x - shank.centre.x).toBeCloseTo(1);
  expect(sample(34, 1, false)).toHaveLength(6);
  expect(sample(80, 1)[0].length).toBeLessThan(shank.length);
  expect(sample(90, 1)).toEqual([]);
  wounds.dispose();
});
