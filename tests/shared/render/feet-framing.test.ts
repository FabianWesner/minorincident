import { Vector3 } from 'three';
import { expect, test } from 'vitest';
import { frameFeet } from '../../../src/render/game/Boom';

test('Behind leaves room under the feet without changing heading or taking over an upward look', () => {
  const feet = new Vector3(2.5, -1.67, -0.46);
  const direction = new Vector3(Math.cos(0.1), -Math.sin(0.1), 0);
  const up = direction.clone().setY(-direction.y);
  const unchanged = up.clone();
  frameFeet(up, feet, -0.1, 50);
  expect(up).toEqual(unchanged);
  frameFeet(direction, feet, 0.1, 50);
  const lower = Math.tan(Math.atan2(-feet.y, feet.x) + Math.asin(direction.y));
  expect(lower / Math.tan(25 * Math.PI / 180)).toBeLessThan(0.9);
  expect(direction.length()).toBeCloseTo(1);
  expect(direction.z).toBe(0);
});
