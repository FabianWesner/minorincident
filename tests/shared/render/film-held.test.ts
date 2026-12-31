import { Vector3 } from 'three';
import { expect, test } from 'vitest';
import { laid } from '../../../tools/filmmotion/page/doll';

// Visual QA 2026-12-31: the crowbar stood upright before her face, and both hands were closed round nothing.
test('a model whose handle stands along Y lies in the fist along the line of the others, its hook below', () => {
  // As loaded, what points ahead in the file (+X) points along +Z, and every other weapon lies that way.
  const inFist = (file: Vector3) => file.applyAxisAngle(new Vector3(0, 1, 0), -Math.PI / 2).applyQuaternion(laid);
  expect(inFist(new Vector3(0, 1, 0)).distanceTo(new Vector3(0, 0, 1))).toBeLessThan(1e-9);
  expect(inFist(new Vector3(1, 0, 0)).distanceTo(new Vector3(0, -1, 0))).toBeLessThan(1e-9);
});
