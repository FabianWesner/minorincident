import {
  InstancedMesh,
  Matrix3,
  Matrix4,
  Mesh,
  Raycaster,
  Sphere,
  Vector3,
  type BufferGeometry,
  type Intersection,
  type Object3D,
} from 'three/webgpu';
import { paletteTokens } from '../../data/palette';
import semantic from '../../data/destructionParts.json' with { type: 'json' };
import { groundHit } from '../OcclusionGeometry';
import { InstancedGroup } from '../InstancedGroup';

export const REACH_RAYS = 16;
const MAX_REACH = 0.45;
const REACH_INSET = 0.006;
const upAxis = new Vector3(0, 1, 0);
const altAxis = new Vector3(0, 0, 1);

/** Canonical tangent basis around `normal` shared by surface measurement and stamp placement. */
export function tangentBasis(normal: Vector3, u: Vector3, v: Vector3): void {
  u.crossVectors(Math.abs(normal.y) > 0.95 ? altAxis : upAxis, normal).normalize();
  v.crossVectors(normal, u);
}

interface Tri2D {
  u0: number;
  v0: number;
  u1: number;
  v1: number;
  u2: number;
  v2: number;
  hit: boolean;
}

function pointInTri2D(u: number, v: number, t: Tri2D, eps: number): boolean {
  const c0 = (t.u1 - t.u0) * (v - t.v0) - (t.v1 - t.v0) * (u - t.u0);
  const c1 = (t.u2 - t.u1) * (v - t.v1) - (t.v2 - t.v1) * (u - t.u1);
  const c2 = (t.u0 - t.u2) * (v - t.v2) - (t.v0 - t.v2) * (u - t.u2);
  const hasNeg = c0 < -eps || c1 < -eps || c2 < -eps;
  const hasPos = c0 > eps || c1 > eps || c2 > eps;
  return !(hasNeg && hasPos);
}

function ptSegDistSq(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax,
    dy = by - ay,
    lenSq = dx * dx + dy * dy;
  const t = lenSq > 1e-10 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lenSq)) : 0;
  const qx = ax + t * dx - px,
    qy = ay + t * dy - py;
  return qx * qx + qy * qy;
}

function trisTouch2D(a: Tri2D, b: Tri2D, tolSq: number): boolean {
  const ax = [a.u0, a.u1, a.u2],
    ay = [a.v0, a.v1, a.v2];
  const bx = [b.u0, b.u1, b.u2],
    by = [b.v0, b.v1, b.v2];
  for (let i = 0; i < 3; i++) {
    for (let j = 0; j < 3; j++) {
      if (ptSegDistSq(ax[i], ay[i], bx[j], by[j], bx[(j + 1) % 3], by[(j + 1) % 3]) <= tolSq) return true;
      if (ptSegDistSq(bx[i], by[i], ax[j], ay[j], ax[(j + 1) % 3], ay[(j + 1) % 3]) <= tolSq) return true;
    }
  }
  return false;
}

const _inv = new Matrix4();
const _lp = new Vector3();
const _u0 = new Vector3();
const _v0 = new Vector3();
const _wa = new Vector3();
const _wb = new Vector3();
const _wc = new Vector3();
const _e1 = new Vector3();
const _e2 = new Vector3();
const _tn = new Vector3();

function collectCoplanar(
  geometry: BufferGeometry,
  matrixWorld: Matrix4,
  point: Vector3,
  normal: Vector3,
  flipped: boolean,
  hitFaceIndex?: number,
): Tri2D[] {
  const pos = geometry.getAttribute('position');
  if (!pos || pos.count < 3) return [];
  const index = geometry.index;
  const triCount = Math.floor((index ? index.count : pos.count) / 3);
  if (!triCount) return [];

  _inv.copy(matrixWorld).invert();
  _lp.copy(point).applyMatrix4(_inv);
  const e = matrixWorld.elements;
  const minScale = Math.min(Math.hypot(e[0], e[1], e[2]), Math.hypot(e[4], e[5], e[6]), Math.hypot(e[8], e[9], e[10]));
  if (minScale < 1e-4) return [];
  const localLimit = (MAX_REACH + 0.15) / minScale;

  tangentBasis(normal, _u0, _v0);
  const normalSign = flipped ? -1 : 1;
  const cands: Tri2D[] = [];

  for (let ti = 0; ti < triCount; ti++) {
    const i0 = index ? index.getX(ti * 3) : ti * 3;
    const i1 = index ? index.getX(ti * 3 + 1) : ti * 3 + 1;
    const i2 = index ? index.getX(ti * 3 + 2) : ti * 3 + 2;
    const ax = pos.getX(i0),
      bx = pos.getX(i1),
      cx = pos.getX(i2);
    if (Math.max(ax, bx, cx) < _lp.x - localLimit || Math.min(ax, bx, cx) > _lp.x + localLimit) continue;
    const ay = pos.getY(i0),
      by = pos.getY(i1),
      cy = pos.getY(i2);
    if (Math.max(ay, by, cy) < _lp.y - localLimit || Math.min(ay, by, cy) > _lp.y + localLimit) continue;
    const az = pos.getZ(i0),
      bz = pos.getZ(i1),
      cz = pos.getZ(i2);
    if (Math.max(az, bz, cz) < _lp.z - localLimit || Math.min(az, bz, cz) > _lp.z + localLimit) continue;

    _wa.set(ax, ay, az).applyMatrix4(matrixWorld);
    _wb.set(bx, by, bz).applyMatrix4(matrixWorld);
    _wc.set(cx, cy, cz).applyMatrix4(matrixWorld);

    _e1.subVectors(_wb, _wa);
    _e2.subVectors(_wc, _wa);
    _tn.crossVectors(_e1, _e2);
    const area2 = _tn.length();
    if (area2 < 1e-8 || (_tn.dot(normal) * normalSign) / area2 < 0.78) continue;

    _wa.sub(point);
    _wb.sub(point);
    _wc.sub(point);
    if (Math.abs(_wa.dot(normal)) > 0.06 || Math.abs(_wb.dot(normal)) > 0.06 || Math.abs(_wc.dot(normal)) > 0.06) continue;

    cands.push({
      u0: _wa.dot(_u0),
      v0: _wa.dot(_v0),
      u1: _wb.dot(_u0),
      v1: _wb.dot(_v0),
      u2: _wc.dot(_u0),
      v2: _wc.dot(_v0),
      hit: ti === hitFaceIndex,
    });
  }
  return cands;
}

function connectedComponent(cands: Tri2D[]): Tri2D[] {
  const visited = new Uint8Array(cands.length);
  const queue: number[] = [];
  for (let i = 0; i < cands.length; i++) {
    if (cands[i].hit || pointInTri2D(0, 0, cands[i], 0.008)) {
      visited[i] = 1;
      queue.push(i);
    }
  }
  const tolSq = 0.012 * 0.012;
  for (let head = 0; head < queue.length; head++) {
    const cur = cands[queue[head]];
    for (let j = 0; j < cands.length; j++) {
      if (visited[j]) continue;
      if (trisTouch2D(cur, cands[j], tolSq)) {
        visited[j] = 1;
        queue.push(j);
      }
    }
  }
  return queue.map(i => cands[i]);
}

function triRayInterval(t: Tri2D, dx: number, dy: number): [number, number] | undefined {
  const ss = [t.u0 * dx + t.v0 * dy, t.u1 * dx + t.v1 * dy, t.u2 * dx + t.v2 * dy];
  const ww = [-t.u0 * dy + t.v0 * dx, -t.u1 * dy + t.v1 * dx, -t.u2 * dy + t.v2 * dx];
  let lo = Infinity,
    hi = -Infinity;
  for (let edge = 0; edge < 3; edge++) {
    const a = edge,
      b = (edge + 1) % 3;
    const wa = ww[a],
      wb = ww[b];
    if ((wa <= 1e-4 && wb >= -1e-4) || (wb <= 1e-4 && wa >= -1e-4)) {
      const dw = wb - wa;
      if (Math.abs(dw) < 1e-6) {
        lo = Math.min(lo, ss[a], ss[b]);
        hi = Math.max(hi, ss[a], ss[b]);
      } else {
        const frac = -wa / dw;
        if (frac >= -1e-4 && frac <= 1 + 1e-4) {
          const s = ss[a] + frac * (ss[b] - ss[a]);
          lo = Math.min(lo, s);
          hi = Math.max(hi, s);
        }
      }
    }
  }
  return hi > 0 && lo <= hi ? [Math.max(0, lo), hi] : undefined;
}

/** Measure how far the connected coplanar surface extends from `point` along 16 tangent rays. */
function surfaceReach(
  geometry: BufferGeometry,
  matrixWorld: Matrix4,
  point: Vector3,
  normal: Vector3,
  flipped: boolean,
  hitFaceIndex?: number,
): Float32Array | undefined {
  const cands = collectCoplanar(geometry, matrixWorld, point, normal, flipped, hitFaceIndex);
  if (!cands.length) return undefined;
  const patch = connectedComponent(cands);
  if (!patch.length) return undefined;

  const reach = new Float32Array(REACH_RAYS);
  const intervals: [number, number][] = [];
  const step = (Math.PI * 2) / REACH_RAYS;

  for (let k = 0; k < REACH_RAYS; k++) {
    const angle = k * step;
    const dx = Math.cos(angle),
      dy = Math.sin(angle);
    intervals.length = 0;
    for (const t of patch) {
      const iv = triRayInterval(t, dx, dy);
      if (iv) intervals.push(iv);
    }
    intervals.sort((a, b) => a[0] - b[0]);
    let cur = 0;
    for (const [lo, hi] of intervals) {
      if (lo <= cur + 0.008) cur = Math.max(cur, hi);
    }
    reach[k] = Math.max(0, Math.min(MAX_REACH, cur - REACH_INSET));
  }
  return reach;
}

export const finishes = {
  plaster: [0xffe6bc, 0xb45939, 0x502f27],
  brick: [0xf8c595, 0xa9442d, 0x432820],
  stone: [0xffefd0, 0x998e81, 0x443d39],
  metal: [0xfff3cf, 0x84969e, 0x182635],
  wood: [0xffdc92, 0xb37337, 0x4b261d],
  glass: [0xf2ffff, 0x97e2ef, 0x24455a],
  hedge: [0xcfe86c, 0x628b39, 0x203622],
  cloth: [0xffdca9, 0xb18968, 0x412b33],
  earth: [0xe8c384, 0xa37548, 0x513524],
  water: [0xeeffff, 0xa2e9fa, 0x35788b],
} as const;
export type Finish = keyof typeof finishes;

/** Named model parts win over the placement's primary finish. */
export function surfaceFinish(asset: string, part = ''): Finish {
  const name = part.toLowerCase();
  if (/glass|window|windshield|pane\b/.test(name)) return 'glass';
  if (/awning|fabric|canvas|curtain/.test(name)) return 'cloth';
  if (/door|shutter|timber|plank|wood/.test(name) && !asset.startsWith('veh.')) return 'wood';
  if (/steel|rail|iron|metal|balcony|pipe/.test(name)) return 'metal';
  if (/pond|river-water|pool|water-surface/.test(name + ' ' + asset)) return 'water';
  if (/foliage|leaves|hedge|bush|reeds|flower/.test(name + ' ' + asset)) return 'hedge';
  if (/gravel|grass|dirt|soil|earth|mud/.test(name + ' ' + asset)) return 'earth';
  if (/picket|privacy|wood|barn|timber|shed|crate|bench|chair|[.-]tree|pole|stall|table|log-|feeder|pallet|barricade|cross$/.test(asset))
    return 'wood';
  if (/sandbag|tent|stretcher|laundry|umbrella|cloth/.test(asset)) return 'cloth';
  if (/brick|collapsed-facade|apartment|storefront/.test(asset + ' ' + name)) return 'brick';
  if (/stone|concrete|pillar|rock|wall|bridge|rubble|jersey|tunnel|metro|crater/.test(asset + ' ' + name)) return 'stone';
  if (/glass/.test(asset)) return 'glass';
  return asset.startsWith('bld.') ? 'plaster' : 'metal';
}

export interface Contact {
  point: Vector3;
  normal: Vector3;
  finish: Finish;
  rail?: boolean;
  owner?: Object3D;
  motion?: (out: Matrix4) => Matrix4 | undefined;
  id?: string;
  /** Safe in-plane reach from `point` along 16 canonical tangent rays around `normal`. */
  reach?: Float32Array;
}

/** Query the current partition including just the live indices of a sliced instance. The broad phase
 * runs once per volley. No cloning of a placement, no persistent copies of streamed meshes. */
export class ImpactSurface {
  private readonly ray = new Raycaster();
  private readonly probe = new Mesh();
  private readonly scratch = new Vector3();
  private readonly sphere = new Sphere();
  private readonly hits: Intersection[] = [];
  private readonly surfaces: { mesh: Mesh; asset: string; group?: InstancedGroup }[] = [];
  private scene?: Object3D;
  collect(scene: Object3D, ridden?: number | null): void {
    this.scene = scene;
    this.surfaces.length = 0;
    scene.traverseVisible(node => {
      if (!(node instanceof Mesh)) return;
      const group = node.parent instanceof InstancedGroup ? node.parent : undefined;
      const asset = group?.name.startsWith('inst:') ? group.name.slice(5) : node.userData.scenery;
      // A hatch gun can fire from inside its own hull.
      if (!asset || (ridden != null && node.userData.sceneryVehicle === ridden)) return;
      if (!group && node.matrixWorldAutoUpdate) node.updateWorldMatrix(true, false);
      this.surfaces.push({ mesh: node, asset, group });
    });
  }
  trace(origin: Vector3, direction: Vector3, range: number): Contact | undefined {
    const { ray, probe, sphere, hits } = this;
    ray.set(origin, direction);
    ray.far = range;
    let contact: Contact | undefined;
    let bestGeo: BufferGeometry | undefined;
    let bestWorld: Matrix4 | undefined;
    let bestFlipped = false;
    let bestFaceIndex: number | undefined;
    for (const { mesh, asset, group } of this.surfaces) {
      const instanced = mesh instanceof InstancedMesh;
      if (instanced && !mesh.count) continue;
      const geometry = mesh.geometry;
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      if (instanced && mesh.boundingSphere && !this.close(sphere.copy(mesh.boundingSphere).applyMatrix4(mesh.matrixWorld))) continue;
      probe.geometry = geometry;
      probe.material = mesh.material;
      const count = instanced ? mesh.count : 1;
      for (let index = 0; index < count; index++) {
        if (instanced) {
          mesh.getMatrixAt(index, probe.matrixWorld);
          probe.matrixWorld.premultiply(mesh.matrixWorld);
        } else probe.matrixWorld.copy(mesh.matrixWorld);
        if (!this.close(sphere.copy(geometry.boundingSphere!).applyMatrix4(probe.matrixWorld))) continue;
        if (!instanced) {
          if (!geometry.boundingBox) geometry.computeBoundingBox();
          const local = ray.ray.clone().applyMatrix4(mesh.matrixWorld.clone().invert());
          if (!local.intersectBox(geometry.boundingBox!, this.scratch)) continue;
        }
        hits.length = 0;
        const ground = instanced ? undefined : groundHit(mesh, ray);
        if (ground === undefined) probe.raycast(ray, hits);
        else if (ground) hits.push(ground);
        for (const hit of hits) {
          if (!hit.face || hit.distance > ray.far) continue;
          const normal = hit.face.normal.clone().applyMatrix3(new Matrix3().getNormalMatrix(probe.matrixWorld)).normalize();
          const flipped = normal.dot(direction) > 0;
          if (flipped) normal.negate();
          const owner: Object3D | undefined = group?.referenceFor(mesh, index) ?? mesh.userData.sceneryOwner;
          ray.far = hit.distance;
          // Static batching merges doors and windows with the shell. Recover their authored
          // semantic zone in prototype space and consult the original per-vertex swatch.
          const zones = semantic[asset as keyof typeof semantic];
          const model = owner && group ? group.matrixWorld.clone().multiply(owner.matrixWorld) : probe.matrixWorld;
          const local = zones && hit.point.clone().applyMatrix4(model.clone().invert()).toArray();
          const zone = zones?.find(z => z.min.every((v, i) => local[i] >= v - 0.01 && local[i] <= z.max[i] + 0.01));
          const token = paletteTokens[geometry.getAttribute('_palette')?.getX(hit.face.a)];
          const detail = zone?.name ?? (asset.startsWith('bld.') || asset.startsWith('veh.') ? token : '');
          const finish = surfaceFinish(asset, mesh.name + ' ' + (detail ?? ''));
          contact = {
            point: hit.point,
            normal,
            finish,
            rail: finish === 'metal' && (/fence|rail/.test(asset) || asset === 'metal'),
            owner,
            motion: owner && group ? group.impactPose(mesh, owner) : this.meshMotion(mesh),
            id: owner?.userData.placementId,
          };
          bestGeo = ground ? undefined : geometry;
          bestWorld = ground ? undefined : probe.matrixWorld.clone();
          bestFlipped = flipped;
          bestFaceIndex = hit.faceIndex ?? undefined;
        }
      }
    }
    hits.length = 0;
    if (contact && bestGeo && bestWorld) {
      contact.reach = surfaceReach(bestGeo, bestWorld, contact.point, contact.normal, bestFlipped, bestFaceIndex);
    }
    return contact;
  }
  /** Loose interaction meshes can move, close or be replaced independently of the district batches. */
  private meshMotion(mesh: Mesh): Contact['motion'] {
    if (!mesh.matrixWorldAutoUpdate || mesh instanceof InstancedMesh) return;
    const scene = this.scene;
    return out => {
      for (let node: Object3D = mesh; node !== scene; node = node.parent) {
        if (!node.visible || !node.parent) return;
      }
      mesh.updateWorldMatrix(true, false);
      return out.copy(mesh.matrixWorld);
    };
  }
  private close(sphere: Sphere): boolean {
    const ray = this.ray;
    return (
      sphere.radius > 0 &&
      ray.ray.origin.distanceToSquared(sphere.center) < (ray.far + sphere.radius) ** 2 &&
      ray.ray.intersectsSphere(sphere)
    );
  }
  clear(): void {
    this.scene = undefined;
    this.surfaces.length = 0;
  }
}
