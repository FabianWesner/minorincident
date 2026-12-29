import { InstancedBufferAttribute, InstancedMesh, Matrix4, type BufferGeometry, type Material } from 'three/webgpu';
import { PaletteMaterial } from './PaletteMaterial';
import { staticInstanceAttributes } from './StaticInstanceAttributes';

/** Keep every perimeter post, but traverse/cull nearby posts together. Spatial
 * batches avoid submitting the whole town's fence at one camera.
 * Cell size (10-20, level handover): three builds one node graph per InstancedMesh (its cache key carries the object
 * uuid), so every cell costs a shader build at level load: 16 m cells meant 252 builds in one level and 536, about a
 * third of those levels' loading-screen time. 128 m cells retain spatial culling;
 * named placement attributes now let every cell share its material's node graph. */
export const perimeterCellSize = 128;
export type PerimeterBox = [number, number, number, [number, number, number]?];
/** Optional local sizes let the same spatial batches retain all rails/panels,
 * including the short physics spans needed on long streamed map edges. */
export function batchPerimeterPosts(points: readonly PerimeterBox[], geometry: BufferGeometry, material: Material): InstancedMesh[] {
  const cells = new Map<string, PerimeterBox[]>();
  for (const point of points) {
    const key = `${Math.floor(point[0] / perimeterCellSize)}:${Math.floor(point[2] / perimeterCellSize)}`;
    let cell = cells.get(key);
    if (!cell) {
      cell = [];
      cells.set(key, cell);
    }
    cell.push(point);
  }
  const matrix = new Matrix4();
  if (material instanceof PaletteMaterial) material.userData.batchFeatures = 'perimeter-posts';
  return [...cells.values()].map(cell => {
    const mesh = new InstancedMesh(geometry, material, cell.length);
    mesh.name = 'perimeter-posts';
    mesh.userData.scenery = 'metal';
    mesh.castShadow = false;
    mesh.receiveShadow = true;
    cell.forEach((point, i) => mesh.setMatrixAt(i, matrix.makeScale(...(point[3] ?? [1, 1, 1])).setPosition(point[0], point[1], point[2])));
    if (material instanceof PaletteMaterial) {
      mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(cell.length * 3).fill(1), 3);
      staticInstanceAttributes(mesh);
      // These batches have no per-placement occluder stream. Apply the
      // foreground cut to the frozen material after the static conversion.
      if (mesh.material instanceof PaletteMaterial) mesh.material.seeThrough();
    }
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    mesh.matrixAutoUpdate = false;
    return mesh;
  });
}
