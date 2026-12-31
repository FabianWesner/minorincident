import {
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  Color,
  Float32BufferAttribute,
  DynamicDrawUsage,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertNodeMaterial,
  Object3D,
  Quaternion,
  Vector3,
} from 'three/webgpu';
import { worldAssets } from '../../content/assets/worldDefinitions';
import { FIXED_DT } from '../../core/Clock';
import { actionTraits } from '../../data/actions/catalog';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { LodBatch } from '../district/DistrictBuild';
import { placementBatch } from '../district/damageSource';
import type { DistrictView } from '../DistrictView';
import type { InstancedGroup } from '../InstancedGroup';
import { breakBed, fenceBlast, fenceBlow, fenceCar, flattenHedge, formFor, formSpec, hedgeBlow, newPiece, wearKind, wearLimit, type WearDims, type WearKind, type WearPiece } from './wearRules';
import type { Aabb } from '../../content/districts/types';

interface Target {
  entry: LodBatch;
  ref: Object3D;
  index: number;
  piece: WearPiece;
  asset: string;
  dims: WearDims;
  x: number;
  y: number;
  z: number;
  yaw: number;
  c: number;
  s: number;
  sx: number;
  sy: number;
  sz: number;
  reach: number; form?: string;
}
interface FormBatch {
  capacity: number;
  meshes: InstancedMesh[];
}
interface FormNode {
  node: Mesh;
  local: Matrix4;
  attrs: { name: string; size: number; attr: BufferAttribute }[];
  index: BufferGeometry['index'];
  count: number;
  cursor: number;
  out: number[][];
  outputs: InstancedMesh[];
}
interface FormTask {
  key: string;
  asset: string;
  form: string;
  source: InstancedGroup;
  nodes: FormNode[];
  cuts: Aabb[];
  widen: [number, number, number];
  capacity: number;
  node: number;
}
interface Track {
  x: number;
  z: number;
  tick: number;
}
interface PendingForm {
  key: string;
  form: string;
  band: 'lod0' | 'lod1' | 'lod2';
  entry: LodBatch;
}
function formsFor(kind: WearKind): string[] {
  return kind === 'hedge' ? ['hedge|bite', 'hedge|flat'] : kind === 'fence' ? ['fence|gap1', 'fence|gap2'] : ['bed|broken'];
}

const leafInks = ['#628b39', '#94b84a', '#3f6a33', '#cfe86c'];
const splinterInks = ['#b37337', '#ffdc92', '#804132', '#d78441'];
const bedInks = ['#a55a34', '#d78441', '#b45939', '#4a3526', '#ff8294', '#fff3bb', '#628b39'];

/** Cosmetic landscape damage. Every worn piece is drawn as instances of a few ready forms cut
 * from the asset's own prototype mesh (no boxes or lumps), identical on LOW and HIGH. */
export class WearView extends Group {
  private sim?: SimWorld;
  private epoch = -1;
  private tick = -1;
  private built = false;
  private stamp = -1;
  private readonly pieces = new Map<string, WearPiece>();
  private readonly targets: Target[] = [];
  private readonly bindings = new Map<string, Target>();
  private readonly grid = new Map<number, Target[]>();
  private readonly damaged = new Set<Target>();
  private readonly forms = new Map<string, FormBatch>();
  private readonly tasks: FormTask[] = [];
  private readonly pending: PendingForm[] = [];
  private readonly queued = new Set<string>();
  private readonly capacity = new Map<string, number>();
  private readonly player: Track = { x: 0, z: 0, tick: -1 };
  private readonly vehicleTracks = new Map<number, Track>();
  private readonly nearby = { x: 0, z: 0, r: 20 };
  private readonly ids: number[] = [];
  private readonly point = new Vector3();
  private readonly local = new Matrix4();
  private readonly scratch = new Matrix4();
  private readonly rot = new Quaternion();
  private readonly vec = new Vector3();
  private readonly size = new Vector3();
  private readonly color = new Color();
  private readonly bits: InstancedMesh;
  private bitCount = 0;
  private bitCursor = 0;
  private serial = 0;
  private readonly undrawn: InstancedMesh[] = [];
  private readonly preparing = new Set<InstancedMesh>();

  constructor(private readonly district: DistrictView) {
    super();
    this.name = 'landscape-wear';
    this.bits = new InstancedMesh(new BoxGeometry(1, 1, 1), new MeshLambertNodeMaterial({ color: '#ffffff' }), wearLimit.bits);
    this.bits.name = 'wear-bits';
    this.bits.frustumCulled = false;
    this.bits.castShadow = this.bits.receiveShadow = true;
    this.emptyBits();
    this.bits.instanceMatrix.setUsage(DynamicDrawUsage);
    this.bits.setColorAt(0, this.color.set('#ffffff'));
    this.add(this.bits);
  }
  get piecesCount() {
    return this.pieces.size;
  }
  /** Test/telemetry view of the persistent damage states. */
  states(): ReadonlyMap<string, WearPiece> {
    return this.pieces;
  }
  /** Sorted form + cut signature, used to prove LOW and HIGH carry the same wear state. */
  snapshot(): { id: string; form: string; cuts: WearPiece['cuts'] }[] {
    return [...this.pieces.values()]
      .filter(p => p.revision > 0)
      .map(p => ({ id: p.id, form: formFor(p), cuts: structure(p.cuts) }))
      .sort((a, b) => (a.id < b.id ? -1 : 1));
  }
  instanceCount(): number {
    let n = 0;
    for (const batch of this.forms.values()) for (const mesh of batch.meshes) n = Math.max(n, mesh.count);
    return n;
  }
  formCount() {
    return this.forms.size;
  }
  drawnInstances(): number {
    let n = 0;
    for (const batch of this.forms.values()) if (batch.meshes[0]?.count) n += batch.meshes[0].count;
    return n;
  }

  private bind() {
    this.built = true;
    this.targets.length = 0;
    this.bindings.clear();
    this.grid.clear();
    this.capacity.clear();
    const hedges = new Set<string>();
    for (const entry of this.district.lodBatches) {
      const kind = wearKind(entry.id);
      if (!kind) continue;
      this.capacity.set(entry.id, (this.capacity.get(entry.id) ?? 0) + entry.refs.length);
      const dims = worldAssets[entry.id].dimensions;
      for (const [index, ref] of entry.refs.entries()) {
        const id = ref.userData.placementId as string | undefined;
        if (!id) continue;
        if (kind === 'hedge') hedges.add(id);
        let piece = this.pieces.get(id);
        if (!piece) this.pieces.set(id, (piece = newPiece(id, kind, entry.id)));
        const yaw = 2 * Math.atan2(ref.quaternion.y, ref.quaternion.w);
        const x = ref.position.x + entry.origin[0],
          z = ref.position.z + entry.origin[1],
          sx = Math.abs(ref.scale.x),
          sy = Math.abs(ref.scale.y),
          sz = Math.abs(ref.scale.z);
        const t: Target = {
          entry,
          ref,
          index,
          piece,
          asset: entry.id,
          dims,
          x,
          y: ref.position.y,
          z,
          yaw,
          c: Math.cos(yaw),
          s: Math.sin(yaw),
          sx,
          sy,
          sz,
          reach: Math.hypot(dims.x * sx, dims.z * sz) * 0.5,
        };
        this.targets.push(t);
        this.bindings.set(id, t);
        const key = Math.floor(x / 4) * 65536 + Math.floor(z / 4);
        let list = this.grid.get(key);
        if (!list) this.grid.set(key, (list = []));
        list.push(t);
      }
    }
    this.district.foliage.setWearable?.(hedges);
  }
  private near(x: number, z: number, radius: number, visit: (t: Target) => void) {
    const span = Math.ceil(radius / 4),
      cx = Math.floor(x / 4),
      cz = Math.floor(z / 4);
    for (let i = cx - span; i <= cx + span; i++)
      for (let j = cz - span; j <= cz + span; j++) {
        const list = this.grid.get(i * 65536 + j);
        if (list) for (const t of list) visit(t);
      }
  }
  /** World point to prototype coordinates (inverse of placement yaw and scale). */
  private localPoint(t: Target, x: number, y: number, z: number, out: number[]) {
    const dx = x - t.x,
      dz = z - t.z;
    out[0] = (t.c * dx - t.s * dz) / t.sx;
    out[1] = (y - t.y) / t.sy;
    out[2] = (t.s * dx + t.c * dz) / t.sz;
  }
  private mark(t: Target) {
    this.damaged.add(t);
    this.stamp++;
  }
  private ground(x: number, z: number) {
    return Math.max(this.district.groundAt(x, z) ?? 0, this.district.world.groundHeight(x, z));
  }
  /** One bit of no size stays in the pool: an empty pool is never drawn, and its shader would be built at the first blow. */
  private emptyBits(): void {
    this.bits.setMatrixAt(0, new Matrix4().makeScale(0, 0, 0));
    this.bits.instanceMatrix.needsUpdate = true;
    this.bits.count = 1;
  }
  private dropBits(x: number, z: number, count: number, inks: readonly string[], spread: number, baseY = -1) {
    const y = baseY >= 0 ? baseY : this.ground(x, z);
    for (let n = 0; n < count; n++) {
      const seed = ++this.serial;
      const a = seed * 2.39996,
        r = Math.sqrt((seed % 7) / 7) * spread;
      const w = 0.045 + ((seed * 13) % 7) * 0.012,
        h = 0.018 + ((seed * 5) % 4) * 0.008,
        d = 0.035 + ((seed * 11) % 6) * 0.011;
      const slot = this.bitCursor++ % wearLimit.bits;
      this.point.set(x + Math.cos(a) * r, y + h * 0.5 + 0.012, z + Math.sin(a) * r);
      this.rot.setFromAxisAngle(this.vec.set(0, 1, 0), a * 1.7);
      this.scratch.compose(this.point, this.rot, this.size.set(w, h, d));
      this.bits.setMatrixAt(slot, this.scratch);
      this.bits.setColorAt(slot, this.color.set(inks[seed % inks.length]));
      if (slot >= this.bitCount) this.bitCount = slot + 1;
    }
    this.bits.count = this.bitCount;
    this.bits.instanceMatrix.needsUpdate = true;
    if (this.bits.instanceColor) this.bits.instanceColor.needsUpdate = true;
  }
  private resetBits() {
    this.bitCount = 0;
    this.bitCursor = 0;
    this.emptyBits();
  }

  private ray(ray: { action: string; origin: { x: number; y: number; z: number }; direction: { x: number; y: number; z: number }; range: number }) {
    const dx = ray.direction.x,
      dy = ray.direction.y,
      dz = ray.direction.z;
    const len = Math.hypot(dx, dy, dz);
    if (len < 1e-5) return;
    const nx = dx / len,
      ny = dy / len,
      nz = dz / len;
    const range = ray.range * len;
    let best: Target | undefined,
      bestT = Infinity;
    const hit: number[] = [0, 0, 0],
      local: number[] = [0, 0, 0];
    const margin = 3.2;
    this.near(
      ray.origin.x + nx * Math.min(range, 10),
      ray.origin.z + nz * Math.min(range, 10),
      Math.min(range, 10) + margin,
      t => {
        const d = t.reach + range + margin;
        if (Math.hypot(t.x - ray.origin.x, t.z - ray.origin.z) > d) return;
        this.localPoint(t, ray.origin.x, ray.origin.y, ray.origin.z, local);
        const ldx = (t.c * nx - t.s * nz) / t.sx,
          ldy = ny / t.sy,
          ldz = (t.s * nx + t.c * nz) / t.sz;
        const h = t.dims.x / 2,
          d2 = t.dims.z / 2,
          minY = -0.5,
          maxY = t.piece.kind === 'bed' ? 1.6 : t.dims.y;
        let near = 0,
          far = range;
        for (const [o, dir, lo, hi] of [
          [local[0], ldx, -h, h],
          [local[1], ldy, minY, maxY],
          [local[2], ldz, -d2, d2],
        ] as const) {
          if (Math.abs(dir) < 1e-8) {
            if (o < lo || o > hi) return;
            continue;
          }
          let a = (lo - o) / dir,
            b = (hi - o) / dir;
          if (a > b) [a, b] = [b, a];
          if (a > near) near = a;
          if (b < far) far = b;
          if (near > far) return;
        }
        if (near >= bestT) return;
        bestT = near;
        best = t;
        hit[0] = local[0] + ldx * near;
        hit[1] = local[1] + ldy * near;
        hit[2] = local[2] + ldz * near;
      },
    );
    if (!best) {
      const planter = this.district.foliage.planterHit(ray.origin.x, ray.origin.z, nx * range, nz * range, range);
      if (planter) this.breakPlanters([planter.x, planter.z]);
      return;
    }
    this.blow(best, hit, true);
  }
  private at(t: Target, lz: number) {
    return [t.x + t.s * lz * t.sz, t.z + t.c * lz * t.sz];
  }
  private blow(t: Target, at: readonly number[], heavy: boolean) {
    if (t.piece.kind === 'hedge') {
      if (hedgeBlow(t.piece, at, heavy, t.dims)) {
        this.mark(t);
        this.dropBits(t.x, t.z, 3, leafInks, t.reach + 0.25);
      }
    } else if (t.piece.kind === 'fence') {
      if (fenceBlow(t.piece, at, t.dims)) {
        this.mark(t);
        const [x, z] = this.at(t, at[2]);
        this.dropBits(x, z, 3, splinterInks, 0.4);
      }
    } else if (breakBed(t.piece, at, t.dims)) {
      this.mark(t);
      const [x, z] = this.at(t, at[2]);
      this.dropBits(x, z, 10, bedInks, t.reach + 0.15);
    }
  }
  private flatten(t: Target) {
    if (t.piece.kind === 'hedge') {
      if (flattenHedge(t.piece, t.dims)) {
        this.mark(t);
        this.dropBits(t.x, t.z, 9, leafInks, t.reach + 0.5);
      }
    }
  }
  private breakPlanters(out: number[]) {
    for (let i = 0; i + 1 < out.length; i += 2) this.dropBits(out[i], out[i + 1], 6, bedInks, 0.55);
  }
  private blast(ray: { origin: { x: number; y: number; z: number }; blast: number }) {
    const radius = Math.min(ray.blast, 2.6),
      x = ray.origin.x,
      z = ray.origin.z,
      local: number[] = [0, 0, 0];
    this.near(x, z, radius + 3, t => {
      const dx = t.x - x,
        dz = t.z - z,
        d = Math.max(0, Math.hypot(dx, dz) - t.reach * 0.6);
      if (d > radius) return;
      const close = d < radius * 0.62;
      if (t.piece.kind === 'hedge') {
        if (t.piece.flattened) return;
        this.localPoint(t, x, 0.7, z, local);
        const ox = Math.max(0, Math.abs(local[0]) - t.dims.x / 2),
          oz = Math.max(0, Math.abs(local[2]) - t.dims.z / 2),
          foot = Math.hypot(ox, oz) * Math.max(t.sx, t.sz);
        if (foot <= 2.5) this.flatten(t);
        else if (d <= radius) this.blow(t, [Math.max(-t.dims.x / 2, Math.min(t.dims.x / 2, local[0])), 0.9, local[2]], true);
      } else if (t.piece.kind === 'fence') {
        this.localPoint(t, x, 0.8, z, local);
        if (fenceBlast(t.piece, local, t.dims, close)) {
          this.mark(t);
          const [bx, bz] = this.at(t, local[2]);
          this.dropBits(bx, bz, close ? 6 : 3, splinterInks, 0.6);
        }
      } else if (d < radius * 0.85) {
        this.localPoint(t, x, 0.4, z, local);
        if (breakBed(t.piece, [local[0], 0.4, local[2]], t.dims)) {
          this.mark(t);
          this.dropBits(t.x, t.z, 12, bedInks, t.reach + 0.3);
        }
      }
    });
    const broken: number[] = [];
    const foliage = this.district.foliage;
    for (let i = 1; i <= 3; i++)
      foliage.wear(x + Math.cos(i * 2.1) * i * 0.7, z + Math.sin(i * 2.1) * i * 0.7, 1.5, true, broken);
    foliage.wear(x, z, 1.5, true, broken);
    this.breakPlanters(broken);
  }
  private processRays(world: SimWorld, x: number, z: number) {
    const queue = world.systems.combat?.scenery.pending;
    if (!queue?.length) return;
    for (const ray of queue) {
      if (Math.abs(ray.origin.x - x) > 18 + ray.blast || Math.abs(ray.origin.z - z) > 18 + ray.blast) continue;
      if (ray.blast && !ray.range) {
        this.blast(ray as never);
        continue;
      }
      if (!ray.range) continue;
      const def = actionTraits(ray.action);
      if (!def || !(def.view?.dismember === 'blade' || def.kick || def.category === 'melee')) continue;
      this.ray(ray);
    }
  }

  /** Player feet flatten ground cover; vehicles flatten cover and hedges along their sweep. */
  private walk(world: SimWorld, player: { x: number; z: number }, previous: number) {
    const foliage = this.district.foliage;
    if (this.player.tick === previous) {
      const dx = player.x - this.player.x,
        dz = player.z - this.player.z,
        distance = Math.hypot(dx, dz),
        speed = distance / FIXED_DT;
      if (distance > 0.015 && speed > 0.3 && speed < 18) {
        const steps = Math.min(6, Math.ceil(distance / 0.2)),
          radius = speed > 4.4 ? 0.58 : 0.5;
        for (let i = 1; i <= steps; i++)
          foliage.wear(this.player.x + (dx * i) / steps, this.player.z + (dz * i) / steps, radius, false);
      }
    }
    this.player.x = player.x;
    this.player.z = player.z;
    this.player.tick = this.tick;
    this.nearby.x = player.x;
    this.nearby.z = player.z;
    this.ids.length = 0;
    world.spatial.query(this.nearby, this.ids, false);
    for (const id of this.ids) {
      const e = world.entities.get(id);
      if (!e || e.hidden || !(e.vehicle || e.traffic)) continue;
      const x = e.transform.x,
        z = e.transform.z;
      let track = this.vehicleTracks.get(id);
      if (!track) this.vehicleTracks.set(id, (track = { x, z, tick: previous }));
      if (track.tick === previous) {
        const dx = x - track.x,
          dz = z - track.z,
          distance = Math.hypot(dx, dz),
          speed = distance / FIXED_DT;
        if (distance > 0.02 && speed > 0.7 && speed < 60) {
          const width = world.systems.vehicles?.cars.get(id)?.physics.def.width ?? 1.8,
            radius = width * 0.5 + 0.28,
            steps = Math.min(8, Math.ceil(distance / 0.45));
          const broken: number[] = [];
          for (let i = 1; i <= steps; i++) {
            const px = track.x + (dx * i) / steps,
              pz = track.z + (dz * i) / steps;
            foliage.wear(px, pz, radius + 0.25, true, broken);
            this.near(px, pz, radius + 2.2, t => {
              const lx = (t.c * (px - t.x) - t.s * (pz - t.z)) / t.sx,
                lz = (t.s * (px - t.x) + t.c * (pz - t.z)) / t.sz;
              if (Math.abs(lx) > t.dims.x / 2 + radius * 0.6 || Math.abs(lz) > t.dims.z / 2 + radius * 0.6) return;
              if (t.piece.kind === 'hedge') this.flatten(t);
              else if (t.piece.kind === 'fence') {
                if (fenceCar(t.piece, [0, 0, lz], t.dims)) {
                  this.mark(t);
                  const [bx, bz] = this.at(t, lz);
                  this.dropBits(bx, bz, 5, splinterInks, 0.55);
                }
              } else if (breakBed(t.piece, [lx, 0.4, lz], t.dims)) {
                this.mark(t);
                this.dropBits(t.x, t.z, 12, bedInks, t.reach + 0.3);
              }
            });
          }
          this.breakPlanters(broken);
        }
      }
      track.x = x;
      track.z = z;
      track.tick = this.tick;
    }
  }

  private formKey(t: Target): string {
    return `${t.asset}|${formFor(t.piece)}|${t.entry.bands[t.index] ?? 'lod1'}`;
  }
  /** Queue one worn form for a loaded prototype source; no geometry is cut until a warm slice runs. */
  private want(key: string, asset: string, form: string, source: InstancedGroup): void {
    if (this.forms.has(key) || this.queued.has(key)) return;
    this.queued.add(key);
    const spec = formSpec(form, worldAssets[asset].dimensions),
      prototype = source.sourceModel;
    prototype.updateWorldMatrix(true, true);
    const inverse = prototype.matrixWorld.clone().invert(),
      nodes: FormNode[] = [];
    prototype.traverseVisible(node => {
      if (!(node instanceof Mesh)) return;
      const geometry = node.geometry,
        attrs = (Object.entries(geometry.attributes) as [string, BufferAttribute][]).map(([name, attr]) => ({ name, size: attr.itemSize, attr }));
      if (!attrs.length || !geometry.getAttribute('position')) return;
      nodes.push({
        node,
        local: new Matrix4().multiplyMatrices(inverse, node.matrixWorld),
        attrs,
        index: geometry.index,
        count: (geometry.index?.count ?? geometry.getAttribute('position').count) / 3,
        cursor: 0,
        out: attrs.map(() => [] as number[]),
        outputs: [],
      });
    });
    if (!nodes.length) {
      this.queued.delete(key);
      return;
    }
    this.tasks.push({
      key,
      asset,
      form,
      source,
      nodes,
      cuts: spec.cuts,
      widen: spec.scale,
      capacity: Math.max(1, this.capacity.get(asset) ?? 16),
      node: 0,
    });
  }
  /** Cut at most `budgetMs` of triangles from queued forms. */
  private warm(budgetMs: number, x: number, z: number): void {
    if (!this.pending.length) return;
    let kept = 0,
      last: LodBatch | undefined,
      near = false;
    for (const p of this.pending) {
      if (this.forms.has(p.key)) continue;
      const entry = p.entry;
      if (entry !== last) {
        last = entry;
        near = entry.refs.some(r => Math.abs(r.position.x + entry.origin[0] - x) < 34 && Math.abs(r.position.z + entry.origin[1] - z) < 34);
      }
      if (!this.queued.has(p.key)) {
        const ok = p.band === 'lod0' ? entry.loaded : entry.nearLoaded;
        if (ok && near) this.want(p.key, entry.id, p.form, p.band === 'lod0' ? entry.hero : entry.near);
      }
      this.pending[kept++] = p;
    }
    this.pending.length = kept;
    if (!this.tasks.length) return;
    const t0 = performance.now();
    while (this.tasks.length && performance.now() - t0 < budgetMs) this.slice(this.tasks[0], 72);
  }
  private slice(task: FormTask, limit: number): void {
    let left = limit;
    while (task.node < task.nodes.length && left > 0) {
      const n = task.nodes[task.node],
        start = n.cursor,
        end = Math.min(n.count, start + left),
        e = n.local.elements,
        sx = task.widen[0],
        sy = task.widen[1],
        sz = task.widen[2],
        pos = n.attrs.findIndex(a => a.name === 'position'),
        pAttr = n.attrs[pos].attr as unknown as { getX(i: number): number; getY(i: number): number; getZ(i: number): number };
      for (; n.cursor < end; n.cursor++) {
        const tri = n.cursor * 3;
        let kept = true;
        let cx = 0,
          cy = 0,
          cz = 0;
        const vi = [0, 0, 0];
        for (let k = 0; k < 3; k++) {
          const v = n.index ? n.index.getX(tri + k) : tri + k;
          vi[k] = v;
          const px = pAttr.getX(v), py = pAttr.getY(v), pz = pAttr.getZ(v);
          cx += (e[0] * px + e[4] * py + e[8] * pz + e[12]) / 3;
          cy += (e[1] * px + e[5] * py + e[9] * pz + e[13]) / 3;
          cz += (e[2] * px + e[6] * py + e[10] * pz + e[14]) / 3;
        }
        if (cy > 0.17)
          for (const c of task.cuts) {
            if (cx > c.min[0] && cx < c.max[0] && cy > c.min[1] && cy < c.max[1] && cz > c.min[2] && cz < c.max[2]) {
              kept = false;
              break;
            }
          }
        if (!kept) continue;
        for (let k = 0; k < 3; k++) {
          const v = vi[k];
          for (let ai = 0; ai < n.attrs.length; ai++) {
            const at = n.attrs[ai],
              out = n.out[ai];
            for (let c = 0; c < at.size; c++) {
              let value = at.attr.getComponent(v, c);
              if (ai === pos) {
                const pe = e;
                const px = at.attr.getComponent(v, 0), py = at.attr.getComponent(v, 1), pz = at.attr.getComponent(v, 2);
                const world = c === 0 ? pe[0] * px + pe[4] * py + pe[8] * pz + pe[12] : c === 1 ? pe[1] * px + pe[5] * py + pe[9] * pz + pe[13] : pe[2] * px + pe[6] * py + pe[10] * pz + pe[14];
                value = world * (c === 0 ? sx : c === 1 ? sy : sz);
              }
              out.push(value);
            }
          }
        }
      }
      left -= n.cursor - start;
      if (n.cursor < n.count) break;
      const geometry = new BufferGeometry();
      for (let ai = 0; ai < n.attrs.length; ai++) {
        const at = n.attrs[ai];
        geometry.setAttribute(at.name, new Float32BufferAttribute(new Float32Array(n.out[ai]), at.size));
      }
      if (!geometry.getAttribute('position').count) {
        geometry.dispose();
      } else {
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
        const mesh = new InstancedMesh(geometry, n.node.material, task.capacity);
        mesh.name = 'wear:' + task.key + ':' + n.node.name;
        mesh.castShadow = n.node.castShadow;
        mesh.receiveShadow = n.node.receiveShadow;
        mesh.frustumCulled = false;
        mesh.instanceMatrix.setUsage(DynamicDrawUsage);
        mesh.count = 0;
        mesh.visible = false;
        this.undrawn.push(mesh);
        this.add(mesh);
        n.outputs.push(mesh);
      }
      n.out = n.attrs.map(() => []);
      task.node++;
    }
    if (task.node < task.nodes.length) return;
    const index = this.tasks.indexOf(task);
    if (index >= 0) this.tasks.splice(index, 1);
    this.queued.delete(task.key);
    const meshes = task.nodes.flatMap(n => n.outputs);
    if (meshes.length) this.forms.set(task.key, { capacity: task.capacity, meshes });
  }
  /** Build all far (lod2) forms during loading and prepare worn leaf crowns; remaining LODs warm in quiet steps. */
  prewarmLoad(): void {
    this.bind();
    this.district.foliage.prepareWorn();
    for (const entry of this.district.lodBatches) {
      const kind = wearKind(entry.id);
      if (!kind) continue;
      const forms = formsFor(kind);
      for (const form of forms) {
        const key = `${entry.id}|${form}|lod2`;
        this.want(key, entry.id, form, entry.far);
        while (this.tasks.length) this.slice(this.tasks[0], 1e9);
      }
      for (const form of forms)
        for (const band of ['lod0', 'lod1'] as const) this.pending.push({ key: `${entry.id}|${form}|${band}`, form, band, entry });
    }
    this.prepare(true);
  }
  /** The renderer builds a shader for every form the first time it is drawn (some 9 ms each). So each new form is drawn
   * once with one piece of no size, one form a tick, and goes out of the scene again as soon as a picture has shown it. */
  private prepare(all = false): void {
    for (const mesh of this.preparing) {
      if (!mesh.userData.drawn) continue;
      this.preparing.delete(mesh);
      this.hide(mesh);
    }
    while (this.undrawn.length && (all || !this.preparing.size)) {
      const mesh = this.undrawn.shift()!;
      if (mesh.visible) continue;
      // WebGPURenderer calls no onAfterRender on a mesh. The shadow pass draws it too, so wait for the picture itself.
      mesh.onBeforeRender = (_renderer, _scene, camera) => {
        if ((camera as { isPerspectiveCamera?: boolean }).isPerspectiveCamera) mesh.userData.drawn = true;
      };
      this.preparing.add(mesh);
      this.hide(mesh);
    }
  }
  /** Out of the scene, or down to one piece of no size while its shader still has to be built. */
  private hide(mesh: InstancedMesh): void {
    const waits = this.preparing.has(mesh);
    if (waits) {
      mesh.setMatrixAt(0, this.scratch.makeScale(0, 0, 0));
      mesh.instanceMatrix.needsUpdate = true;
    }
    mesh.count = waits ? 1 : 0;
    mesh.visible = waits;
  }
  private syncForms() {
    let changed = this.stamp !== this.lastStamp;
    if (!changed) for (const t of this.damaged) if (this.formKey(t) !== t.form) { changed = true; break; }
    if (!changed) return;
    this.lastStamp = this.stamp;
    const groups = new Map<string, Target[]>();
    for (const t of this.damaged) {
      const key = (t.form = this.formKey(t));
      let list = groups.get(key);
      if (!list) groups.set(key, (list = []));
      list.push(t);
    }
    for (const batch of this.forms.values())
      for (const mesh of batch.meshes) this.hide(mesh);
    for (const [key, list] of groups) {
      list.sort((a, b) => (a.piece.id < b.piece.id ? -1 : 1));
      const first = list[0],
        sep = key.indexOf('|'),
        asset = key.slice(0, sep),
        rest = key.slice(sep + 1),
        form = rest.slice(0, rest.lastIndexOf('|'));
      let batch = this.forms.get(key);
      if (!batch) {
        this.want(key, asset, form, placementBatch(first.entry, first.ref));
        while (this.tasks.some(t => t.key === key)) this.slice(this.tasks.find(t => t.key === key)!, 1e9);
        batch = this.forms.get(key);
      }
      if (!batch) continue;
      const count = Math.min(list.length, batch.capacity);
      for (let i = 0; i < list.length; i++) {
        const t = list[i], hidden = i < count;
        if (t.ref.userData.destructed !== hidden) { t.ref.userData.destructed = hidden; this.district.dirtyEntries.add(t.entry); }
        if (wearKind(t.asset) === 'hedge') this.district.foliage.setWorn(t.piece.id, hidden ? form : null);
      }
      for (const mesh of batch.meshes) {
        this.preparing.delete(mesh);
        mesh.count = count;
        for (let i = 0; i < mesh.count; i++) {
          const t = list[i];
          this.local.compose(t.ref.position, t.ref.quaternion, t.ref.scale);
          this.scratch.makeTranslation(t.entry.origin[0], 0, t.entry.origin[1]).multiply(this.local);
          mesh.setMatrixAt(i, this.scratch);
        }
        mesh.instanceMatrix.needsUpdate = true;
        mesh.visible = mesh.count > 0;
      }
    }
  }
  private lastStamp = -1;

  private reset() {
    for (const batch of this.forms.values())
      for (const mesh of batch.meshes) this.hide(mesh);
    for (const t of this.targets) {
      if (t.ref.userData.destructed) {
        t.ref.userData.destructed = false;
        this.district.dirtyEntries.add(t.entry);
      }
    }
    this.pieces.clear();
    this.bindings.clear();
    this.targets.length = 0;
    this.grid.clear();
    this.damaged.clear();
    this.built = false;
    this.vehicleTracks.clear();
    this.player.tick = -1;
    this.district.foliage.resetWear();
    this.district.foliage.clearWorn();
    this.resetBits();
    this.stamp++;
    this.lastStamp = -1;
  }
  update(world: SimWorld, viewer: Vector3, low = false): void {
    void viewer;
    void low;
    const player = world.entities.get(1);
    if (!player) return;
    if (this.epoch !== world.entities.restoreEpoch || this.sim !== world || this.tick > world.tick) {
      if (this.sim) this.reset();
      this.sim = world;
      this.epoch = world.entities.restoreEpoch;
      this.tick = world.tick - 1;
      this.player.tick = -1;
    }
    if (this.tick === world.tick) return;
    if (!this.built) {
      if (!this.district.lodBatches.length) return;
      this.bind();
    }
    const previous = this.tick;
    this.tick = world.tick;
    const { x, z } = player.transform;
    this.warm(1.4, x, z);
    this.prepare();
    this.processRays(world, x, z);
    this.walk(world, { x, z }, previous);
    if (this.damaged.size) this.syncForms();
  }
  dispose(): void {
    for (const batch of this.forms.values())
      for (const mesh of batch.meshes) {
        this.remove(mesh);
        mesh.geometry.dispose();
        mesh.dispose();
      }
    this.forms.clear();
    this.undrawn.length = 0;
    this.preparing.clear();
    this.bits.geometry.dispose();
    (this.bits.material as MeshLambertNodeMaterial).dispose();
    this.clear();
  }
}

function structure(cuts: WearPiece['cuts']): WearPiece['cuts'] {
  return cuts.map(c => ({
    min: c.min.map(v => +v.toFixed(4)) as [number, number, number],
    max: c.max.map(v => +v.toFixed(4)) as [number, number, number],
  }));
}
