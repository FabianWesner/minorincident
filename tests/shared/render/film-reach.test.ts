import { BufferGeometry, Float32BufferAttribute, Mesh, Uint16BufferAttribute } from 'three/webgpu';
import { expect, test } from 'vitest';
import { B, type Skeleton } from '../../../tools/filmmotion/core/skeleton';
import { sleeves } from '../../../tools/filmmotion/page/sleeves';

test('a reach in Eyes shows only the forearms and hands and leaves the normal view and shadow intact', () => {
  const carrier: number[] = [B.head, B.chest, B.arm[0], B.fore[0], B.hand[0], B.hand[1], B.fore[1], B.arm[1]];
  const geometry = new BufferGeometry();
  geometry.setAttribute('skinIndex', new Uint16BufferAttribute(carrier.flatMap((_, i) => [i, 0, 0, 0]), 4));
  geometry.setAttribute('skinWeight', new Float32BufferAttribute(carrier.flatMap(() => [1, 0, 0, 0]), 4));
  geometry.setIndex([0, 1, 2, 1, 2, 3, 3, 4, 5, 4, 5, 6, 5, 6, 7]);
  const mesh = new Mesh(geometry);
  const skeleton = { carrier } as Skeleton;
  const normal = sleeves(mesh, skeleton);
  expect(normal?.geometry.index?.count).toBe(12);
  expect(Array.from(sleeves(mesh, skeleton, true)!.geometry.index!.array)).toEqual([3, 4, 5, 4, 5, 6]);
  expect(sleeves(mesh, skeleton)).toBe(normal);
  expect(geometry.index?.count).toBe(15);
});
