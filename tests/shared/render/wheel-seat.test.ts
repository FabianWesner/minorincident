import { expect, test } from 'vitest';
import {
  BoxGeometry,
  type BufferGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  Quaternion,
  Vector3,
} from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { onItsWheels, restPlacement, seatOnWheels, wheelGaps, wheelsOf } from '../../../src/render/district/wheelSeat';
import { InstancedGroup } from '../../../src/render/InstancedGroup';

const material = new MeshBasicMaterial();
/** A body on four round wheels, 2.7 m long between the axles and 1.5 m wide. */
function car(missing = 0, tyre: BufferGeometry = new CylinderGeometry(0.4, 0.4, 0.2, 48).rotateX(Math.PI / 2)) {
  const model = new Group(),
    body = new Mesh(new BoxGeometry(4.2, 1, 1.8), material);
  body.position.y = 0.85;
  model.add(body);
  [-1.3, 1.4]
    .flatMap(x => [-0.75, 0.75].map(z => [x, z]))
    .slice(missing)
    .forEach(([x, z]) => {
      const wheel = new Mesh(tyre, material);
      wheel.position.set(x, 0.4, z);
      model.add(wheel);
    });
  const ref = new Object3D();
  return { ref, batch: new InstancedGroup(model, [ref]) };
}
const origin = [0, 0] as const;
/** A road with a pavement 13 cm higher from z = `edge` on. */
const kerb =
  (edge: number) =>
  (_x: number, z: number): number =>
    z > edge ? 0.13 : 0;

test('a car with two wheels on the kerb leans onto all four, at any turn', () => {
  const { ref, batch } = car(),
    wheels = wheelsOf(batch)!;
  expect(wheels.map(w => [+w.x.toFixed(2), +w.z.toFixed(2)])).toEqual([
    [-1.3, -0.75],
    [-1.3, 0.75],
    [1.4, -0.75],
    [1.4, 0.75],
  ]);
  for (const yaw of [0, 0.06, Math.PI, Math.PI - 0.05]) {
    ref.position.set(2, 0, 0);
    ref.rotation.set(0, yaw, 0);
    expect(seatOnWheels(wheels, ref, origin, kerb(0))).toBe(true);
    for (const gap of wheelGaps(wheels, ref, origin, kerb(0))) expect(Math.abs(gap)).toBeLessThan(0.011);
    const up = new Vector3(0, 1, 0).applyQuaternion(ref.quaternion);
    expect(Math.acos(up.y)).toBeCloseTo(Math.atan(0.13 / 1.5), 1);
    expect(ref.position.x).toBe(2);
  }
  batch.dispose();
});

test('the round flank of a simple tyre does not go into the kerb beside it', () => {
  // It touches the road on its middle line only; 20 cm further out it is 6 cm higher.
  const round = new CylinderGeometry(0.34, 0.4, 0.2, 24, 1, true).translate(0, 0.1, 0),
    other = new CylinderGeometry(0.4, 0.34, 0.2, 24, 1, true).translate(0, -0.1, 0);
  const tyre = mergeGeometries([round, other]).rotateX(Math.PI / 2);
  const { ref, batch } = car(0, tyre),
    wheels = wheelsOf(batch)!;
  expect(seatOnWheels(wheels, ref, origin, kerb(0.85))).toBe(true);
  ref.updateMatrix();
  for (const x of [-1.3, 1.4]) {
    const flank = new Vector3(x, 0.06, 0.95).applyMatrix4(ref.matrix);
    expect(flank.z).toBeGreaterThan(0.85);
    expect(flank.y).toBeGreaterThan(0.13 - 0.012);
  }
  batch.dispose();
});

test('one wheel on the kerb: none sinks in, and the air is shared out', () => {
  const { ref, batch } = car(),
    wheels = wheelsOf(batch)!,
    corner = (x: number, z: number) => (x > 1 && z > 0 ? 0.13 : 0);
  expect(seatOnWheels(wheels, ref, origin, corner)).toBe(true);
  const gaps = wheelGaps(wheels, ref, origin, corner);
  expect(Math.min(...gaps)).toBeGreaterThan(-0.011);
  // Level on the one wheel, three would hang 13 cm up.
  expect(Math.max(...gaps)).toBeLessThan(0.07);
  batch.dispose();
});

test('the body keeps its own pose, a moving car its own motion, and a car without four wheels stands level', () => {
  const { ref, batch } = car(),
    turn = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), 0.1);
  Object.assign(ref.userData, { propEnabled: true, propSimY: 0, propSimTurn: turn, propContactDirty: true });
  const rest = (b = batch) => restPlacement(ref, b, origin, true, kerb(0), () => -0.13);
  rest();
  expect(ref.userData.seated).toBe(true);
  expect(ref.quaternion.angleTo(turn)).toBeGreaterThan(0.07);
  expect(turn.y).toBeCloseTo(Math.sin(0.05));
  const leaning = ref.quaternion.clone();
  rest();
  expect(ref.quaternion.angleTo(leaning)).toBe(0);
  Object.assign(ref.userData, { propAwake: true, propContactDirty: true });
  rest();
  expect(ref.userData.seated).toBe(false);
  expect(ref.quaternion.angleTo(turn)).toBeCloseTo(0);
  expect(ref.position.y).toBeCloseTo(0.13);
  const wreck = car(1);
  expect(wheelsOf(wreck.batch)).toBeNull();
  Object.assign(ref.userData, { propAwake: false, propContactDirty: true });
  rest(wreck.batch);
  expect(ref.quaternion.angleTo(turn)).toBeCloseTo(0);
  expect(onItsWheels(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), Math.PI / 2))).toBe(false);
  batch.dispose();
  wreck.batch.dispose();
});

test('where the ground is missing or far too steep the pose is left alone', () => {
  const { ref, batch } = car(),
    wheels = wheelsOf(batch)!;
  ref.position.y = 0.4;
  expect(seatOnWheels(wheels, ref, origin, (x: number) => (x > 0 ? 0 : null))).toBe(false);
  expect(seatOnWheels(wheels, ref, origin, (x: number) => (x > 0 ? 2 : 0))).toBe(false);
  expect(ref.position.y).toBe(0.4);
  expect(ref.quaternion.w).toBe(1);
  batch.dispose();
});
