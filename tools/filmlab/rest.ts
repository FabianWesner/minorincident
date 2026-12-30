import {
  BufferAttribute,
  BufferGeometry,
  InterleavedBuffer,
  InterleavedBufferAttribute,
  Matrix4,
  SkinnedMesh,
  type Mesh,
} from 'three/webgpu';
import { restPositions } from './prepare';

export function describe(meshes: Mesh[]) {
  return meshes.map(m => {
    const mesh = m as SkinnedMesh;
    const attributes = ['position', 'skinIndex', 'skinWeight'].map(name => {
      const a = mesh.geometry.attributes[name];
      const layout = a instanceof InterleavedBufferAttribute ? { stride: a.data.stride, offset: a.offset } : undefined;
      return { name, layout, array: a.array, size: a.itemSize, normalized: a.normalized };
    });
    const { bones, boneInverses } = mesh.skeleton;
    return {
      attributes,
      bind: mesh.bindMatrix.elements,
      bones: bones.map(b => b.matrixWorld.elements),
      inverse: boneInverses.map(m => m.elements),
    };
  });
}
export type Rest = ReturnType<typeof describe>;
export function calculate(data: Rest) {
  const identity = new Matrix4();
  return data.map(({ attributes, bind, bones, inverse }) => {
    const geometry = new BufferGeometry();
    for (const { name, layout, array, size, normalized } of attributes) {
      const a = layout
        ? new InterleavedBufferAttribute(new InterleavedBuffer(array, layout.stride), size, layout.offset, normalized)
        : new BufferAttribute(array, size, normalized);
      geometry.setAttribute(name, a);
    }
    const mesh = new SkinnedMesh(geometry);
    mesh.bindMatrix.fromArray(bind);
    mesh.skeleton = {
      bones: bones.map(matrix => ({ matrixWorld: new Matrix4().fromArray(matrix) })),
      boneInverses: inverse.map(m => new Matrix4().fromArray(m)),
    } as unknown as SkinnedMesh['skeleton'];
    return restPositions(mesh, identity);
  });
}
