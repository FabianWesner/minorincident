import { Box3, Matrix4, Vector3, type BufferGeometry } from 'three';
import { ConvexHull } from 'three/addons/math/ConvexHull.js';
import type { CrowdPosePalette } from './CrowdPosePalette';
import { EntityCache, fixedEpoch, type EpochClock } from '../EntityCache';

/** World points of a drawn body: feet midpoint, hips, head centre (metres). */
export interface PickBody {
  feet: Vector3;
  hip: Vector3;
  head: Vector3;
}

interface Entry {
  frame: number;
  instance: Matrix4;
  palette: CrowdPosePalette;
  pose: number;
  outgoing: number;
  weight: number;
  geometry?: BufferGeometry;
  worldParts?: Matrix4[];
  skinParts?: Matrix4[];
  skinPartsReady?: boolean;
  boundsReady?: boolean;
  vertices?: Float32Array;
  verticesReady?: boolean;
  fullSamples?: Float64Array;
  fullVertices?: Float32Array;
  cutMask?: number;
  revision?: number;
  worldBounds?: Box3;
  worldBoundsReady?: boolean;
  topProjection?: Matrix4;
  projectedTop?: number;
}

/** The bodies the crowd renderers drew last frame, for click picking against what the player sees (not the sim
 * capsule): a lunging, hunched or lying infected is clicked where it is drawn. Recording copies one matrix per
 * figure; the rig joints are evaluated only when a click asks for them (the palette rows stay valid until the next
 * render, which runs after input sampling). */
export class PickBodies {
  /** The pick registry is one module instance; GameView points it at the live world's entity store. */
  epochs: EpochClock = fixedEpoch;
  private readonly entries = new EntityCache<Entry>(() => this.epochs());
  private frame = 0;
  private readonly skinSupports = new WeakMap<BufferGeometry, Map<number, Float64Array>>();
  private readonly topBounds = new Box3();
  private readonly part = new Matrix4();
  private readonly world = new Matrix4();
  private readonly point = new Vector3();
  private readonly inverseBind = new Matrix4();
  reset(): void {
    this.entries.clear();
    this.frame++;
  }
  begin(): void {
    this.frame++;
    if (this.entries.size > 2048) this.entries.clear();
  }
  add(
    id: number,
    instance: Matrix4,
    palette: CrowdPosePalette,
    pose: number,
    outgoing: number,
    weight: number,
    geometry?: BufferGeometry,
    cutMask = 0,
  ): void {
    if (!geometry?.hasAttribute('_skin') || !palette.clip.binds) throw new Error('Crowd picking requires the v2 skinned contract');
    let entry = this.entries.get(id);
    if (!entry) {
      entry = { frame: 0, instance: new Matrix4(), palette, pose, outgoing, weight };
      this.entries.set(id, entry);
    }
    const revision = palette.revision(pose, outgoing, weight);
    // Low presentation may reuse the complete pose and world transform. Its exact
    // vertices/bounds remain valid until a sampled atlas row or input changes.
    const samePose =
      revision >= 0 &&
      entry.revision === revision &&
      entry.palette === palette &&
      entry.pose === pose &&
      entry.outgoing === outgoing &&
      entry.weight === weight;
    const unchanged = samePose && entry.geometry === geometry && entry.cutMask === cutMask && entry.instance.equals(instance);
    if (!samePose) entry.skinPartsReady = false;
    entry.frame = this.frame;
    entry.instance.copy(instance);
    entry.palette = palette;
    entry.pose = pose;
    entry.outgoing = outgoing;
    entry.weight = weight;
    if (entry.geometry !== geometry || entry.cutMask !== cutMask) {
      entry.fullSamples = undefined;
      entry.fullVertices = undefined;
    }
    entry.geometry = geometry;
    entry.cutMask = cutMask;
    entry.revision = revision;
    if (!unchanged) {
      entry.boundsReady = false;
      entry.verticesReady = false;
      entry.worldBoundsReady = false;
      entry.projectedTop = undefined;
    }
  }
  /** The drawn body of `id` in the last rendered frame, or null when it was not drawn. */
  body(id: number, out: PickBody): PickBody | null {
    const entry = this.entries.get(id);
    if (!entry || entry.frame !== this.frame) return null;
    const parts = entry.palette.clip.parts,
      head = parts.indexOf('head'),
      hip = parts.indexOf('hip'),
      footL = parts.indexOf('footL'),
      footR = parts.indexOf('footR');
    if (head < 0 || hip < 0 || footL < 0 || footR < 0) return null;
    this.joint(entry, hip, out.hip);
    this.joint(entry, head, out.head);
    this.joint(entry, footL, out.feet);
    this.joint(entry, footR, this.point);
    out.feet.add(this.point).multiplyScalar(0.5);
    // The head pivot is the neck: the visible head centre sits ~0.12 m further along the hip-to-head axis.
    this.point.subVectors(out.head, out.hip);
    const length = this.point.length();
    if (length > 1e-6) out.head.addScaledVector(this.point, 0.12 / length);
    return out;
  }
  /** Animated part bounds use the same pose and instance matrices as the GPU. */
  bounds(id: number, out: Box3, projection?: Matrix4): Box3 | null {
    const entry = this.entries.get(id);
    if (!entry || entry.frame !== this.frame || !entry.geometry) return null;
    return this.skinBounds(entry, out, projection);
  }
  /** Health bars consume only projected max Y. Evaluate the same corner Y/W
   * values as bounds(), without calculating unused screen X/Z extrema. */
  top(id: number, projection: Matrix4): number | null {
    const entry = this.entries.get(id);
    if (!entry || entry.frame !== this.frame || !entry.geometry) return null;
    return this.skinTop(entry, projection);
  }
  private joint(entry: Entry, part: number, out: Vector3): void {
    entry.palette.part(entry.pose, entry.outgoing, entry.weight, part, this.part);
    out.setFromMatrixPosition(this.world.multiplyMatrices(entry.instance, this.part));
  }
  /** Single-joint vertices undergo one affine transform: only their convex hull
   * can contribute an extreme. Blended seam vertices remain explicit. This
   * preserves exact bounds while avoiding full body skinning for every bar. */
  private skinSupport(geometry: BufferGeometry, cutMask = 0): Float64Array {
    let byMask = this.skinSupports.get(geometry);
    if (!byMask) {
      byMask = new Map();
      this.skinSupports.set(geometry, byMask);
    }
    const cached = byMask.get(cutMask);
    if (cached) return cached;
    const positions = geometry.getAttribute('position'),
      parts = geometry.getAttribute('_parts'),
      skin = geometry.getAttribute('_skin');
    const groups = new Map<number, Vector3[]>(),
      indices = new Map<Vector3, number>(),
      selected = new Set<number>(),
      blended = new Set<string>();
    for (let i = 0; i < positions.count; i++) {
      if (parts.getW(i) >= 1024 || parts.getZ(i) > 1.5 || (cutMask && Math.floor(skin.getW(i)) & cutMask)) continue;
      if (skin.getY(i) || skin.getZ(i) || skin.getW(i) % 1) {
        const key = [
          positions.getX(i),
          positions.getY(i),
          positions.getZ(i),
          parts.getX(i),
          skin.getX(i),
          skin.getY(i),
          skin.getZ(i),
          skin.getW(i) % 1,
        ].join('/');
        if (!blended.has(key)) {
          blended.add(key);
          selected.add(i);
        }
        continue;
      }
      const joint = parts.getX(i),
        points = groups.get(joint) ?? [];
      groups.set(joint, points);
      const point = new Vector3().fromBufferAttribute(positions, i);
      points.push(point);
      indices.set(point, i);
    }
    for (const points of groups.values()) {
      let hull: ConvexHull | undefined;
      if (points.length >= 4) {
        try {
          hull = new ConvexHull().setFromPoints(points);
        } catch {
          /* Flat/degenerate parts retain all their vertices. */
        }
      }
      let volume = 0;
      for (const face of hull?.faces ?? []) {
        const a = face.edge.head().point,
          b = face.edge.next.head().point,
          c = face.edge.next.next.head().point;
        volume += a.x * (b.y * c.z - b.z * c.y) + a.y * (b.z * c.x - b.x * c.z) + a.z * (b.x * c.y - b.y * c.x);
      }
      if (!hull?.faces.length || !Number.isFinite(volume) || Math.abs(volume) < 1e-12) {
        for (const point of points) selected.add(indices.get(point)!);
        continue;
      }
      for (const face of hull.faces) {
        let edge = face.edge;
        do {
          selected.add(indices.get(edge.head().point)!);
          edge = edge.next;
        } while (edge !== face.edge);
      }
    }
    const result = samples(geometry, cutMask, selected);
    byMask.set(cutMask, result);
    return result;
  }
  private skinTop(entry: Entry, projection: Matrix4): number | null {
    if (entry.projectedTop !== undefined && entry.topProjection?.equals(projection)) return entry.projectedTop;
    if (!entry.verticesReady && !this.skinBounds(entry, this.topBounds)) return null;
    const vertices = entry.vertices!,
      p = projection.elements;
    let top = -Infinity,
      lowW = Infinity,
      highW = -Infinity;
    for (let i = 0; i < vertices.length; i += 3) {
      const x = vertices[i],
        y = vertices[i + 1],
        z = vertices[i + 2];
      const w = p[3] * x + p[7] * y + p[11] * z + p[15];
      lowW = Math.min(lowW, w);
      highW = Math.max(highW, w);
      top = Math.max(top, (p[1] * x + p[5] * y + p[9] * z + p[13]) / w);
    }
    const result =
      lowW <= 0 && highW >= 0 ? (this.skinBounds(entry, this.topBounds, projection)?.max.y ?? null) : Number.isFinite(top) ? top : null;
    if (result !== null) {
      (entry.topProjection ??= new Matrix4()).copy(projection);
      entry.projectedTop = result;
    }
    return result;
  }
  private skinBounds(entry: Entry, out: Box3, projection?: Matrix4): Box3 | null {
    if (!projection && entry.worldBoundsReady) return entry.worldBounds!.isEmpty() ? null : out.copy(entry.worldBounds!);
    const geometry = entry.geometry!,
      clip = entry.palette.clip,
      support = this.skinSupport(geometry, entry.cutMask);
    const matrices = (entry.worldParts ??= []);
    if (!entry.boundsReady) {
      const skinParts = (entry.skinParts ??= []);
      for (let p = 0; p < clip.parts.length; p++) {
        const local = (skinParts[p] ??= new Matrix4()),
          matrix = (matrices[p] ??= new Matrix4());
        // A held pose can move through the world. Reuse joint × inverse bind;
        // placement still updates exactly for this frame's instance matrix.
        if (!entry.skinPartsReady) {
          entry.palette.part(entry.pose, entry.outgoing, entry.weight, p, local);
          local.multiply(this.inverseBind.fromArray(clip.binds!, p * 16));
        }
        matrix.multiplyMatrices(entry.instance, local);
      }
      entry.skinPartsReady = true;
      entry.boundsReady = true;
      entry.verticesReady = false;
    }
    if (!entry.verticesReady) {
      if (!entry.vertices || entry.vertices.length !== (support.length / stride) * 3)
        entry.vertices = new Float32Array((support.length / stride) * 3);
      skinPoints(support, matrices, entry.vertices);
      entry.verticesReady = true;
    }
    const vertices = entry.vertices!;
    if (projection && crossesPole(vertices, projection)) {
      // Only a camera plane cutting the figure can make an interior point
      // exceed the hull in projection. Retain all visible vertices in this case.
      const all = (entry.fullSamples ??= samples(geometry, entry.cutMask));
      const full = (entry.fullVertices ??= new Float32Array((all.length / stride) * 3));
      skinPoints(all, matrices, full);
      vertexBounds(full, out, projection);
    } else vertexBounds(vertices, out, projection);
    if (!projection) {
      (entry.worldBounds ??= new Box3()).copy(out);
      entry.worldBoundsReady = true;
    }
    return out.isEmpty() ? null : out;
  }
}

// Consecutive xyz, primary joint and three optional (joint, weight) pairs.
// Decode once per geometry/cut combination. Posed output stays float32,
// identical to the vertex path, with no gaps for discarded vertices.
const stride = 10;
function samples(geometry: BufferGeometry, cutMask = 0, selection?: Set<number>) {
  const pos = geometry.getAttribute('position'),
    parts = geometry.getAttribute('_parts'),
    skin = geometry.getAttribute('_skin');
  const data = new Float64Array(stride * (selection?.size ?? pos.count));
  let k = 0;
  for (let i = 0; i < pos.count; i++) {
    if (selection ? !selection.has(i) : parts.getW(i) >= 1024 || parts.getZ(i) > 1.5 || (cutMask && Math.floor(skin.getW(i)) & cutMask))
      continue;
    const packed = skin.getX(i);
    data[k++] = pos.getX(i);
    data[k++] = pos.getY(i);
    data[k++] = pos.getZ(i);
    data[k++] = parts.getX(i);
    data[k++] = packed % 32;
    data[k++] = skin.getY(i);
    data[k++] = Math.floor(packed / 32) % 32;
    data[k++] = skin.getZ(i);
    data[k++] = Math.floor(packed / 1024);
    data[k++] = skin.getW(i) % 1;
  }
  return data.subarray(0, k);
}

function skinPoints(points: Float64Array, matrices: Matrix4[], vertices: Float32Array) {
  for (let k = 0, i = 0; k < points.length; k += stride, i += 3) {
    const x = points[k],
      y = points[k + 1],
      z = points[k + 2],
      m = matrices[points[k + 3]].elements,
      w1 = points[k + 5],
      w2 = points[k + 7],
      w3 = points[k + 9],
      w0 = 1 - w1 - w2 - w3;
    let px = (m[0] * x + m[4] * y + m[8] * z + m[12]) * w0;
    let py = (m[1] * x + m[5] * y + m[9] * z + m[13]) * w0;
    let pz = (m[2] * x + m[6] * y + m[10] * z + m[14]) * w0;
    if (w1 > 0) {
      const n = matrices[points[k + 4]].elements;
      px += (n[0] * x + n[4] * y + n[8] * z + n[12]) * w1;
      py += (n[1] * x + n[5] * y + n[9] * z + n[13]) * w1;
      pz += (n[2] * x + n[6] * y + n[10] * z + n[14]) * w1;
    }
    if (w2 > 0) {
      const n = matrices[points[k + 6]].elements;
      px += (n[0] * x + n[4] * y + n[8] * z + n[12]) * w2;
      py += (n[1] * x + n[5] * y + n[9] * z + n[13]) * w2;
      pz += (n[2] * x + n[6] * y + n[10] * z + n[14]) * w2;
    }
    if (w3 > 0) {
      const n = matrices[points[k + 8]].elements;
      px += (n[0] * x + n[4] * y + n[8] * z + n[12]) * w3;
      py += (n[1] * x + n[5] * y + n[9] * z + n[13]) * w3;
      pz += (n[2] * x + n[6] * y + n[10] * z + n[14]) * w3;
    }
    vertices[i] = px;
    vertices[i + 1] = py;
    vertices[i + 2] = pz;
  }
}

function crossesPole(vertices: Float32Array, projection: Matrix4) {
  const p = projection.elements;
  let low = Infinity,
    high = -Infinity;
  for (let i = 0; i < vertices.length; i += 3) {
    const w = p[3] * vertices[i] + p[7] * vertices[i + 1] + p[11] * vertices[i + 2] + p[15];
    low = Math.min(low, w);
    high = Math.max(high, w);
  }
  return low <= 0 && high >= 0;
}
function vertexBounds(vertices: Float32Array, out: Box3, projection?: Matrix4) {
  const p = projection?.elements;
  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity,
    maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;
  for (let i = 0; i < vertices.length; i += 3) {
    let x = vertices[i],
      y = vertices[i + 1],
      z = vertices[i + 2];
    if (p) {
      const w = 1 / (p[3] * x + p[7] * y + p[11] * z + p[15]);
      const px = (p[0] * x + p[4] * y + p[8] * z + p[12]) * w;
      const py = (p[1] * x + p[5] * y + p[9] * z + p[13]) * w;
      z = (p[2] * x + p[6] * y + p[10] * z + p[14]) * w;
      x = px;
      y = py;
    }
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    minZ = Math.min(minZ, z);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
    maxZ = Math.max(maxZ, z);
  }
  out.min.set(minX, minY, minZ);
  out.max.set(maxX, maxY, maxZ);
}
/** One game view draws one crowd; the input system reads it on click. */
export const pickBodies = new PickBodies();
