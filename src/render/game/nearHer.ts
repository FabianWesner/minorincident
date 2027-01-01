import { BufferAttribute, BufferGeometry, Matrix4, Mesh, Sphere, Vector3, type InstancedMesh } from 'three';

const size = new Sphere(),
  inverse = new Matrix4(),
  place = new Vector3();
/** Below this many corners a cut saves nothing. */
const fewCorners = 1500;

/**
 * What a ray near her can meet of a mesh: nothing when all of it is further than `reach` metres from her, the mesh itself when it
 * is small, and of the large merged ones only the triangles around her. A ray asks every triangle of a mesh it enters.
 */
export function nearHer(mesh: Mesh, her: Vector3, reach: number): Mesh | undefined {
  // Instances, batches and skins keep the size of all they draw themselves.
  const own = mesh as unknown as Partial<Pick<InstancedMesh, 'boundingSphere' | 'computeBoundingSphere'>>;
  if (own.computeBoundingSphere && !own.boundingSphere) own.computeBoundingSphere();
  if (!own.boundingSphere && !mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
  size.copy(own.boundingSphere ?? mesh.geometry.boundingSphere!).applyMatrix4(mesh.matrixWorld);
  if (size.distanceToPoint(her) > reach) return undefined;
  const { index, drawRange, attributes, morphAttributes } = mesh.geometry,
    corners = index ?? attributes.position,
    end = Math.min(corners.count, drawRange.start + drawRange.count);
  if (own.computeBoundingSphere || morphAttributes.position || Array.isArray(mesh.material) || end - drawRange.start < fewCorners) return mesh;
  // In the mesh's own space, so that each sheet keeps the side it is seen from.
  inverse.copy(mesh.matrixWorld).invert();
  place.copy(her).applyMatrix4(inverse);
  const points = new Float32Array(attributes.position.count * 3),
    around = new Uint8Array(attributes.position.count),
    room = reach * inverse.getMaxScaleOnAxis();
  // On which sides of the cube around her a corner lies: a triangle with all three beyond one side does not reach it.
  for (let i = 0; i < around.length; i++) {
    const x = (points[i * 3] = attributes.position.getX(i)) - place.x,
      y = (points[i * 3 + 1] = attributes.position.getY(i)) - place.y,
      z = (points[i * 3 + 2] = attributes.position.getZ(i)) - place.z;
    around[i] = +(x < -room) | (+(x > room) << 1) | (+(y < -room) << 2) | (+(y > room) << 3) | (+(z < -room) << 4) | (+(z > room) << 5);
  }
  const kept: number[] = [];
  for (let i = drawRange.start; i + 2 < end; i += 3) {
    const a = index ? index.getX(i) : i,
      b = index ? index.getX(i + 1) : i + 1,
      c = index ? index.getX(i + 2) : i + 2;
    if (!(around[a] & around[b] & around[c])) kept.push(a, b, c);
  }
  if (!kept.length) return undefined;
  const cut = new Mesh(new BufferGeometry().setAttribute('position', new BufferAttribute(points, 3)).setIndex(kept), mesh.material);
  cut.matrixWorld.copy(mesh.matrixWorld);
  return cut;
}
