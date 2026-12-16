import { ActionProjectiles, emptyThrowHand } from '../../../src/render/actions/ActionProjectiles';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Object3D, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { gripTilt } from '../../../src/render/actionAppearance';
import { StepHeight } from '../../../src/render/characters/footSupport';
import { BikeTransfer } from '../../../src/render/vehicles/BikeTransfer';
import { parkedGap, rollOntoSide } from '../../../src/render/district/parkedContact';
import { TerrainView } from '../../../src/render/TerrainView';
import { GroundField } from '../../../src/render/GroundField';
import { InstancedGroup } from '../../../src/render/InstancedGroup';

test('dismount, reversal and an interrupted mount leave the sim position alone', () => {
  const bike = new BikeTransfer();
  const riding = Object.freeze({ x: 2, y: 1, z: 0, yaw: Math.PI - 0.1 });
  const parked = Object.freeze({ x: 3, y: 1, z: 1, yaw: -Math.PI + 0.1 });
  expect(bike.frame(riding, true, 110, false)).toEqual(riding);
  expect(bike.seat).toBe(1);
  expect(bike.frame(parked, false, 111, false)).toEqual(riding);
  const mid = { ...bike.frame(parked, false, 123, false) };
  expect(mid.x).toBe(2.5);
  expect(mid.yaw).toBeCloseTo(Math.PI);
  expect(bike.seat).toBe(0.5);
  expect(bike.frame(parked, false, 123, false)).toEqual(mid);
  expect(bike.frame(riding, true, 124, false)).toEqual(mid);
  expect(bike.seat).toBe(0.5);
  expect(bike.frame(riding, true, 148, false)).toEqual(riding);
  expect(bike.frame(parked, false, 150, true)).toEqual(parked);
  expect(bike.seat).toBe(0);
  expect(bike.frame(riding, true, 1, false)).toEqual(riding);
});

test('a seated rider stops the front tyre on the paving, then dismounts without a second jump', () => {
  const bike = new BikeTransfer([
    {
      assetId: 'prop.picket-fence',
      visualAabb: { min: [-38.843, 0, -26.375], max: [-36.772, 1.339, -26.125] },
    },
  ]);
  const rider = Object.freeze({ x: -37.9, y: 0.15, z: -27.226, yaw: -Math.PI / 2 });
  const parked = Object.freeze({ x: -38.52, y: 0.15, z: -27.54, yaw: Math.PI / 2 });
  const stop = { ...bike.frame(rider, true, 1399, false) };
  expect(stop.z + 1.01 + 0.262).toBeLessThan(-26.5);
  expect(bike.frame(rider, true, 1399, false)).toEqual(stop);
  expect(bike.frame(parked, false, 1400, false)).toEqual(stop);
  const halfway = { ...bike.frame(parked, false, 1412, false) };
  expect(bike.frame(rider, true, 1413, false)).toEqual(halfway);
  expect(bike.frame(parked, false, 1414, false)).toEqual(halfway);
  expect(bike.frame(parked, false, 1438, false)).toEqual(parked);
  for (const free of [{ ...rider, x: -34 }, { ...rider, yaw: 0 }, parked]) expect(bike.frame(free, true, 1, false)).toEqual(free);
});

test('bounding the search on a sloped kerb preserves the exact exhaustive contact and skips the body', () => {
  const road = new GroundField(),
    fallback = new GroundField();
  const material = new MeshBasicMaterial();
  const base = new Mesh(new BoxGeometry(12, 0.2, 12), material);
  base.position.set(-4, -0.1, 1.3);
  base.updateMatrixWorld(true);
  fallback.add(base);
  const kerb = new Mesh(new BoxGeometry(3, 0.2, 6), material);
  kerb.position.set(-5.1, 0.062, 1.3);
  kerb.rotation.z = 0.04;
  kerb.updateMatrixWorld(true);
  road.add(kerb);
  const body = new Mesh(new BoxGeometry(3.4, 1.1, 1.46, 12, 10, 9), material);
  body.position.y = 1.21;
  const prototype = new Group(),
    placement = new Object3D();
  prototype.add(body);
  const tyre = new BoxGeometry(0.18, 0.48, 0.12, 2, 2, 2);
  for (const x of [-1, 1])
    for (const z of [-0.62, 0.62]) {
      const wheel = new Mesh(tyre, material);
      wheel.position.set(x, 0.24, z);
      wheel.rotation.y = x * 0.09;
      prototype.add(wheel);
    }
  const group = new InstancedGroup(prototype, [placement]);
  const support = (x: number, z: number) => road.height(x, z, 0.208) ?? fallback.height(x, z);
  const uprightSamples = 14;
  for (let turn = 0; turn < 2 * uprightSamples; turn++) {
    // Roll onto the side and roof while sliding off the kerb. The lowest
    // vertex may now belong to the body rather than a wheel.
    const roll = Math.max(0, turn - uprightSamples + 1) / uprightSamples;
    placement.position.set(0.2 + roll, 0.11 + roll, 0.5);
    placement.rotation.set(0.033, turn * 0.42, roll * Math.PI - 0.021);
    placement.scale.set(0.94, 1.04, 1.13);
    placement.updateMatrix();
    let calls = 0;
    const min = parkedGap(group, placement.matrix, [-4, 1], road, fallback, (x, z) => {
      calls++;
      return support(x, z);
    });
    let measured = Infinity;
    for (const vertex of group.contactPoints()) {
      const p = vertex.clone().applyMatrix4(placement.matrix);
      const y = support(p.x - 4, p.z + 1);
      if (y !== null) measured = Math.min(measured, p.y - y);
    }
    expect(min).toBe(measured);
    if (!roll) expect(calls).toBeLessThan(group.contactPoints().length / 3);
  }
  group.dispose();
  for (const g of [body.geometry, tyre, base.geometry, kerb.geometry]) g.dispose();
  material.dispose();
});

test('rolling a scaled wreck keeps its footprint centre and road contact at any yaw', () => {
  const size = { y: 1.65, z: 2.2 };
  for (const yaw of [0, Math.PI / 2, -0.74]) {
    const body = new Object3D();
    body.scale.set(0.9, 0.8, 0.7);
    body.rotation.y = yaw;
    body.position.set(6, 3.2, -1.3);
    const road = body.position.clone();
    rollOntoSide(body, size);
    const lowerDoor = body.localToWorld(new Vector3(0, size.y / 2, size.z / 2));
    expect(lowerDoor.distanceTo(road)).toBeLessThan(1e-8);
  }
});

test('grip and stair transfer depend on elapsed time and hold still on repeated draws', () => {
  const grip = gripTilt(0, 0, 2, true);
  expect(gripTilt(grip, 2, 2, false)).toBeCloseTo(grip);
  expect(gripTilt(grip, 2, 5, true)).toBeCloseTo(gripTilt(0, 0, 5, true));
  expect(gripTilt(grip, 5, 0, false)).toBe(0);

  const step = new StepHeight();
  expect(step.follow(1, 0)).toBe(1);
  const mid = step.follow(1.1, 1 / 60);
  expect(mid).toBeGreaterThan(1);
  expect(mid).toBeLessThan(1.1);
  expect(step.follow(1.1, 1 / 60)).toBe(mid);
  const end = step.follow(1.1, 2 / 60);
  step.reset();
  step.follow(1, 0);
  expect(step.follow(1.1, 1 / 30)).toBeCloseTo(end);
  expect(step.follow(3, 0)).toBe(3);
});

test('a replacement surface keeps streamed support heights without submitting an extra mesh', async () => {
  const slab = new BoxGeometry(4, 0.2, 4);
  const scene = new Group();
  const tile = new Mesh(slab, new MeshBasicMaterial());
  tile.position.set(2, 0.1, 2);
  scene.add(tile);
  let leases = 0;
  const registry = {
    leaseGlb() {
      leases++;
      return {
        ready: Promise.resolve(scene),
        release() {
          leases--;
        },
      };
    },
  };
  const view = new TerrainView([{ id: 'tile', origin: [10, 20], max: [14, 24] }], 4, id => id, registry, 'low', true);
  view.update([12, 22]);
  await view.ready();
  expect(view.height(12, 22)).toBeCloseTo(0.2);
  expect(view.children).toHaveLength(0);
  expect(leases).toBe(1);
  view.update([40, 40]);
  expect(view.height(12, 22)).toBeNull();
  expect(leases).toBe(0);
  view.dispose();
  slab.dispose();
  tile.material.dispose();
});

test('one visible throw transfers from palm to flight and returns to the rack after recovery', () => {
  const parent = new Group();
  const view = new ActionProjectiles(parent);
  const attack = { actionId: 'item', combo: 0, started: 20, activeAt: 20, recoveryAt: 21, endsAt: 33 };
  const palm = new Object3D();
  palm.position.set(1, 1, 0);
  const position = new Vector3(2, 1, 0);
  const visible = () => parent.children.filter(child => child.visible);
  view.thrown.register(parent, 'item', new Mesh(new BoxGeometry()), 0.4);
  const sample = (tick: number) => {
    view.thrown.begin(tick);
    expect(view.thrown.draw('item', 20, 12, position, palm)).toBe(true);
    return visible();
  };
  expect(emptyThrowHand(attack, 'item', 20)).toBe(false);
  expect(sample(20)).toHaveLength(0);
  expect(emptyThrowHand(attack, 'item', 21)).toBe(true);
  expect(sample(21)).toHaveLength(1);
  expect(visible()[0].position).toEqual(palm.position);
  palm.position.set(-5, 1, 0);
  expect(sample(21)[0].position.x).toBe(1);
  expect(sample(24)[0].position.x).toBeCloseTo(1.5);
  expect(sample(27)[0].position).toEqual(position);
  expect(emptyThrowHand(attack, 'other', 27)).toBe(false);
  expect(emptyThrowHand(attack, 'item', 33)).toBe(false);
  view.update(undefined, 34);
  expect(visible()).toHaveLength(0);
  view.dispose();
});
