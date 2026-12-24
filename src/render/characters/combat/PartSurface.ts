import {
  BufferAttribute,
  BufferGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshLambertNodeMaterial,
  Vector3,
  Vector4,
} from 'three/webgpu';
import type { CrowdClip } from '../../assets/crowd';
import { PaletteMaterial } from '../../PaletteMaterial';
import { staticInstanceAttributes } from '../../StaticInstanceAttributes';
import { crowdSurfaceBindings, interleaveCrowdSurface } from '../crowdTexture';
import { posedGeometry } from '../posedGeometry';
import { removedJoints } from './ChangedBody';
import type { LoosePart } from '../../../sim/combat/BodyDamage';

export const maxDrawnParts = 64;

/** One frozen pose per donor surface and cut. Only the placement and packed appearance differ between instances. */
export class PartSurface {
  readonly mesh: InstancedMesh;
  readonly cutPoint = new Vector3();
  readonly cutNormal = new Vector3();
  readonly centre = new Vector3();
  readonly vertices: number;
  private readonly appearances: Vector4[] = [];
  private readonly owned?: MeshLambertNodeMaterial;
  constructor(
    readonly clip: CrowdClip,
    geometry: BufferGeometry,
    material: MeshLambertNodeMaterial,
    cut: LoosePart,
  ) {
    const names = new Set<string>(cut.includes);
    for (const root of cut.includes) if (root.startsWith('shin')) for (const child of removedJoints([root])) names.add(child);
    const shape = posedGeometry(
      geometry,
      clip,
      0,
      clip.parts.filter(name => !names.has(name)),
      false,
      true,
    );
    this.vertices = shape.index?.count ?? shape.attributes.position.count;
    shape.computeBoundingBox();
    shape.boundingBox!.getCenter(this.centre);
    shape.center();
    // A fitted sleeve can end well short of the skeleton pivot. Anchor the blood to the
    // exposed mesh at that end, so the patch stays attached through the entire rotation.
    const joint = new Vector3().fromArray(clip.matrices, clip.parts.indexOf(cut.part) * 16 + 12).sub(this.centre);
    // A vertex from a triangle discarded at the seam can remain in the indexed buffer.
    // Fit only to triangles that survived the cut.
    const position = shape.attributes.position;
    const vertex = (i: number) => shape.index?.getX(i) ?? i;
    const point = new Vector3();
    let nearest = Infinity,
      count = 0;
    for (let i = 0; i < this.vertices; i++)
      nearest = Math.min(nearest, point.fromBufferAttribute(position, vertex(i)).distanceToSquared(joint));
    for (let i = 0; i < this.vertices; i++) {
      if (point.fromBufferAttribute(position, vertex(i)).distanceToSquared(joint) > nearest + 0.008) continue;
      this.cutPoint.add(point);
      count++;
    }
    this.cutPoint.divideScalar(count || 1);
    // A bent elbow puts the hand off the upper arm's axis. Follow the first segment.
    const child = clip.parts.indexOf(cut.includes[1]);
    this.cutNormal.copy(this.cutPoint);
    if (child >= 0) this.cutNormal.sub(point.fromArray(clip.matrices, child * 16 + 12).sub(this.centre));
    this.cutNormal.normalize();
    const copy = frozen.get(material) ?? freeze(material);
    this.mesh = partMesh(geometry, shape, copy);
    if (!frozen.has(material)) this.owned = copy;
  }
  add(matrix: Matrix4, tint: Vector4, overlay: Vector4) {
    const { mesh } = this;
    const i = mesh.count++;
    // A settled piece reuses its row without dirtying the placement and appearance buffers.
    const changed = this.appearances[i] !== tint || mesh.geometry.attributes._overlay.getY(i) !== Math.fround(overlay.y);
    if (changed) {
      this.appearances[i] = tint;
      const attributes = mesh.geometry.attributes;
      attributes._variant.setXYZW(i, tint.x, tint.y, tint.z, tint.w);
      attributes._overlay.setXYZW(i, overlay.x, overlay.y, overlay.z, 0);
      attributes._variant.needsUpdate = attributes._overlay.needsUpdate = true;
    }
    for (let j = 0; j < 16; j++) {
      if (!changed && mesh.instanceMatrix.array[i * 16 + j] === Math.fround(matrix.elements[j])) continue;
      mesh.setMatrixAt(i, matrix);
      mesh.instanceMatrix.needsUpdate = true;
      break;
    }
    mesh.visible = true;
  }
  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.dispose();
    this.owned?.dispose();
  }
}

// Keep the live palette, weather and face shader, removing the pose atlas and missing-limb mask.
function freeze(material: MeshLambertNodeMaterial) {
  const copy = material instanceof PaletteMaterial ? material.frozenCopy() : new MeshLambertNodeMaterial().copy(material);
  copy.positionNode = copy.normalNode = null;
  copy.maskNode = material.userData.frozenSurfaceMask ?? null;
  return copy;
}

function partMesh(geometry: BufferGeometry, shape: BufferGeometry, copy: MeshLambertNodeMaterial) {
  interleaveCrowdSurface(shape);
  for (const key of ['_state', '_variant', '_overlay'])
    shape.setAttribute(key, new InstancedBufferAttribute(new Float32Array(maxDrawnParts * 4), 4));
  const mesh = new InstancedMesh(shape, copy, maxDrawnParts);
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.visible = false;
  mesh.receiveShadow = true;
  if (copy instanceof PaletteMaterial) {
    copy.userData.batchFeatures = 'loose-parts';
    mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(maxDrawnParts * 3).fill(1), 3);
    if (staticInstanceAttributes(mesh)) shape.dispose();
  }
  const surface = crowdSurfaceBindings.get(geometry);
  if (surface) {
    crowdSurfaceBindings.set(mesh.geometry, surface);
    const before = mesh.onBeforeRender;
    mesh.onBeforeRender = function (...args) {
      before.apply(this, args);
      surface.bind();
    };
  }
  return mesh;
}

const frozen = new WeakMap<MeshLambertNodeMaterial, MeshLambertNodeMaterial>();

/** One hidden triangle per donor palette. Keep its render object alive with the
 * donor, including when a checkpoint clears all the visible pieces. Its vertex
 * layout must match posedGeometry(fragment) on both backends. */
export function preparePartSurface(source: BufferGeometry, material: MeshLambertNodeMaterial): InstancedMesh | undefined {
  if (!(material instanceof PaletteMaterial) || frozen.has(material)) return;
  const shape = new BufferGeometry();
  shape.setAttribute('position', new BufferAttribute(new Float32Array([-1, 0, 0, 1, 0, 0, 0, 1, 0]), 3));
  shape.setAttribute('normal', new BufferAttribute(new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]), 3));
  for (const name of ['color', '_parts', 'uv']) {
    const size = source.getAttribute(name)?.itemSize;
    if (size) shape.setAttribute(name, new BufferAttribute(new Float32Array(3 * size), size));
  }
  if (source.index) shape.setIndex([0, 1, 2]);
  const copy = freeze(material);
  frozen.set(material, copy);
  const sample = partMesh(source, shape, copy);
  sample.name = 'loose-part-warmup';
  sample.userData.preRenderSolo = true;
  function dispose() {
    material.removeEventListener('dispose', dispose);
    frozen.delete(material);
    sample.removeFromParent();
    sample.geometry.dispose();
    sample.dispose();
    copy.dispose();
  }
  material.addEventListener('dispose', dispose);
  return sample;
}
