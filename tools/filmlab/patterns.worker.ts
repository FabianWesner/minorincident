import { Bone, BufferAttribute, BufferGeometry, Matrix4, MeshStandardMaterial, Skeleton, SkinnedMesh, Texture } from 'three/webgpu';
import { patterns } from './cut';
import type { Fabric } from './patterns';

self.onmessage = ({ data }: { data: { input: Fabric; limbs: string[]; fly: boolean } }) => {
  const { input, limbs, fly } = data;
  const bones = input.bones.map(b => Object.assign(new Bone(), { name: b.name }));
  input.bones.forEach(({ parent }, i) => {
    if (parent >= 0) bones[parent].add(bones[i]);
  });
  const skeleton = new Skeleton(
    bones,
    input.inverse.map(a => new Matrix4().fromArray(a)),
  );
  const meshes = input.meshes.map(part => {
    const geometry = new BufferGeometry(),
      material = new MeshStandardMaterial();
    for (const { key, array, size } of part.data) geometry.setAttribute(key, new BufferAttribute(array, size));
    geometry.setIndex(new BufferAttribute(part.index, 1));
    material.name = part.material;
    material.color.copy(part.color);
    if (part.plain) {
      material.map = new Texture();
      material.map.image = { plain: part.plain };
    }
    const m = new SkinnedMesh(geometry, material);
    m.name = part.name;
    m.visible = part.visible;
    m.skeleton = skeleton;
    m.userData.rest = geometry.attributes._rest.array;
    return m;
  });
  self.postMessage(Object.fromEntries(limbs.map(l => [l, patterns({ meshes }, l, fly)])));
};
