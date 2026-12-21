import { Mesh, type Object3D, BufferGeometry, Matrix4, Ray, Vector3, type Material, type Raycaster } from 'three/webgpu';
import { MeshBVH, type SerializedBVH } from 'three-mesh-bvh';

const trees = new WeakMap<BufferGeometry, MeshBVH>();
const inverse = new Matrix4(),
  localRay = new Ray(),
  point = new Vector3();

/** Static drawn triangles only. Build while loading and borrow immutable vertex
 * arrays; an independent index keeps BVH construction out of the render geometry. */
export function prepareOcclusionGeometry(source: BufferGeometry): MeshBVH | undefined {
  if ((source.index?.count ?? source.getAttribute('position').count) <= 192) return;
  let tree = trees.get(source);
  if (!tree) {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', source.getAttribute('position'));
    geometry.setIndex(source.getIndex());
    geometry.groups = source.groups.map(group => ({ ...group }));
    geometry.drawRange = { ...source.drawRange };
    tree = new MeshBVH(geometry, { indirect: true });
    trees.set(source, tree);
  }
  return tree;
}

/** Same finite ray and material sides as Mesh.raycast, in the placement's local
 * space. Scale the range along this ray, including nonuniform placement scale. */
function firstHit(tree: MeshBVH, matrixWorld: Matrix4, material: Material | Material[], ray: Raycaster) {
  inverse.copy(matrixWorld).invert();
  localRay.copy(ray.ray).applyMatrix4(inverse);
  point.copy(ray.ray.origin).add(ray.ray.direction).applyMatrix4(inverse);
  const scale = point.distanceTo(localRay.origin);
  return tree.raycastFirst(localRay, material, ray.near * scale, ray.far * scale);
}

export function geometryOccludes(tree: MeshBVH, matrixWorld: Matrix4, material: Material | Material[], ray: Raycaster): boolean {
  return firstHit(tree, matrixWorld, material, ray) !== null;
}

/** Baked ground has no moving vertices. Return undefined for the ordinary mesh fallback, null for a BVH miss. */
export function groundHit(mesh: Mesh, ray: Raycaster) {
  const tree = trees.get(mesh.geometry);
  if (!tree) return;
  const hit = firstHit(tree, mesh.matrixWorld, mesh.material, ray);
  if (hit) {
    hit.point.applyMatrix4(mesh.matrixWorld);
    hit.distance = hit.point.distanceTo(ray.ray.origin);
  }
  return hit;
}

/** One queue per district, only for large streamed meshes. The current LOD
 * stays live until both its successor and exact triangle queries are ready.
 * Transfer copies because other LOD slots can already use the source. */
export class OcclusionStream {
  private worker?: Worker;
  private stopped = false;
  private pending = Promise.resolve();
  private cancel?: () => void;

  prepare(model: Object3D) {
    if (this.stopped || typeof Worker === 'undefined') return;
    const pending: Promise<void>[] = [];
    model.traverseVisible(node => {
      if (!(node instanceof Mesh)) return;
      const source: BufferGeometry = node.geometry;
      if (trees.has(source) || (source.index?.count ?? source.getAttribute('position').count) < 12000) return;
      this.pending = this.pending.then(() => this.build(source)).catch(() => this.dispose());
      pending.push(this.pending);
    });
    if (pending.length) return Promise.all(pending);
  }
  private async build(source: BufferGeometry) {
    if (this.stopped || trees.has(source)) return;
    const worker = (this.worker ??= new Worker(new URL('./occlusion.worker.ts', import.meta.url), { type: 'module' }));
    const attr = source.getAttribute('position');
    // Keep quantized and interleaved formats on the ordinary constructor.
    if (!('isBufferAttribute' in attr) || attr.normalized || attr.itemSize !== 3 || !(attr.array instanceof Float32Array)) return;
    const position = attr.array.slice(),
      index = source.index?.array.slice();
    const result = await new Promise<SerializedBVH | undefined>((resolve, reject) => {
      this.cancel = () => resolve(undefined);
      worker.onmessage = e => resolve(e.data);
      worker.onerror = worker.onmessageerror = reject;
      worker.postMessage(
        { position, index, groups: source.groups, drawRange: source.drawRange },
        index ? [position.buffer, index.buffer] : [position.buffer],
      );
    });
    this.cancel = undefined;
    worker.onmessage = null;
    worker.onerror = worker.onmessageerror = null;
    if (result && !this.stopped && !trees.has(source)) trees.set(source, MeshBVH.deserialize(result, source, { setIndex: false }));
  }
  dispose() {
    this.stopped = true;
    this.cancel?.();
    this.cancel = undefined;
    this.worker?.terminate();
    this.worker = undefined;
  }
}
