import { Bone, BufferGeometry, Float32BufferAttribute, Skeleton, SkinnedMesh } from 'three/webgpu';
import { expect, test } from 'vitest';
import { clothOf, type Dressing } from '../../../tools/filmmotion/crowd/street/meeting';

test('copies reuse stock contact weights until a cut changes the mesh', () => {
  const mesh = new SkinnedMesh(new BufferGeometry());
  const bone = new Bone();
  bone.name = 'head';
  mesh.bind(new Skeleton([bone]));
  mesh.geometry.setAttribute('skinIndex', new Float32BufferAttribute([0, 0, 0, 0], 4));
  mesh.geometry.setAttribute('skinWeight', new Float32BufferAttribute([1, 0, 0, 0], 4));
  mesh.userData.rest = new Float32Array([0, 1, 0]);
  const rig = { joints: ['neck', 'head'] };
  const contact = (m: SkinnedMesh) => clothOf({ figure: { s: rig }, model: { meshes: [m] } } as unknown as Dressing)![0];
  const initial = contact(mesh);
  const copy = mesh.clone();
  copy.userData.rest = mesh.userData.rest;
  expect(contact(copy)).toBe(initial);
  copy.geometry = mesh.geometry.clone();
  copy.userData.rest = new Float32Array([0, 0, 0]);
  expect(contact(copy)).not.toBe(initial);
  expect(contact(copy).rest).toBe(copy.userData.rest);
  expect(contact(mesh)).toBe(initial);
});
