import { expect, test } from 'vitest';
import { BufferGeometry, Float32BufferAttribute, Group, Mesh } from 'three';
import { weaponPoints } from '../../../tools/filmmotion/crowd/street/weaponPoints';

test('a hit halfway through weapon preparation gets every transformed point in order', () => {
  const holder = new Group(), parent = new Group();
  holder.add(parent);
  parent.position.set(1, 2, 3);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(Array.from({ length: 2700 }, (_, i) => i), 3));
  parent.add(new Mesh(geometry));
  expect(weaponPoints(holder, true)).toBeUndefined();
  const result = weaponPoints(holder);
  expect(result).toEqual(Array.from({ length: 900 }, (_, i) => [3 * i + 5, 3 * i + 3, -(3 * i + 1)]));
  expect(weaponPoints(holder)).toBe(result);
});
