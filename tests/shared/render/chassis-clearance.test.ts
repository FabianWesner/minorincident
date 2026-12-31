import { Box3, Matrix4, Vector3 } from 'three';
import { expect, test } from 'vitest';
import { clearChassis } from '../../../src/render/game/chassisClearance';

test('Behind stays on the walking side of a rotated vehicle at minimum reach', () => {
  const box = new Box3(new Vector3(-3, 0, -1.5), new Vector3(3, 2, 1.5));
  const pose = new Matrix4().makeRotationY(1.2).setPosition(14, 1, 21);
  const feet = new Vector3(0, 0, -2).applyMatrix4(pose);
  const lens = new Vector3(1, 1.6, -1.42).applyMatrix4(pose);
  clearChassis(feet, lens, box, pose);
  const local = lens.clone().applyMatrix4(pose.clone().invert());
  expect(local.z).toBeLessThan(-1.8);
  expect(local.y).toBeCloseTo(1.6);
  const clear = new Vector3(1, 3, 0).applyMatrix4(pose);
  const above = clear.clone();
  clearChassis(feet, above, box, pose);
  expect(above).toEqual(clear);
});
