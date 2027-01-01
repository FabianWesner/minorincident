import { Color, Group, Matrix4, Object3D } from 'three/webgpu';
import { worldAssets } from '../../content/assets/worldDefinitions';
import { FIXED_DT } from '../../core/Clock';
import { actionTraits } from '../../data/actions/catalog';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { LodBatch } from '../district/DistrictBuild';
import { ImpactBits } from '../district/ImpactBits';
import type { DistrictView } from '../DistrictView';
import { breakBed, fenceBlast, fenceBlow, fenceCar, flattenHedge, formFor, formSpec, hedgeBlow, newPiece, wearKind, type WearDims, type WearPiece } from './wearRules';
import { WearForms } from './WearForms';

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
  reach: number;
  form?: string;
  scorched?: boolean;
}
interface Track {
  x: number;
  z: number;
  tick: number;
}
const ash = new Color('#635144');
const intact = new Color(0xffffff);
const leafInks = ['#628b39', '#94b84a', '#3f6a33', '#cfe86c'];
const blossomInks = ['#628b39', '#ff7b78', '#476332', '#fff3c2', '#94b84a'];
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
  private readonly grid = new Map<number, Target[]>();
  private readonly damaged = new Set<Target>();
  private readonly capacity = new Map<string, number>();
  private readonly forms: WearForms;
  private readonly player: Track = { x: 0, z: 0, tick: -1 };
  private readonly vehicleTracks = new Map<number, Track>();
  private readonly nearby = { x: 0, z: 0, r: 20 };
  private readonly ids: number[] = [];
  private readonly local = new Matrix4();
  private readonly scratch = new Matrix4();
  private readonly bits = new ImpactBits();

  constructor(private readonly district: DistrictView) {
    super();
    this.name = 'landscape-wear';
    this.forms = new WearForms(this, this.capacity);
    this.bits.mesh.castShadow = true;
    this.add(this.bits.mesh);
  }
  /** Test/telemetry view of the persistent damage states. */
  states(): ReadonlyMap<string, WearPiece> {
    return this.pieces;
  }
  /** Counts every change of the worn garden. */
  get version(): number {
    return this.stamp;
  }
  /** Whether a world point lies where a worn piece has lost its boards or leaves. */
  gone(point: { x: number; y: number; z: number }): boolean {
    let inside = false;
    const local = [0, 0, 0];
    if (this.damaged.size)
      this.near(point.x, point.z, 3, t => {
        if (inside || !this.damaged.has(t) || Math.hypot(t.x - point.x, t.z - point.z) > t.reach + 0.3) return;
        this.localPoint(t, point.x, point.y, point.z, local);
        if (Math.abs(local[0]) > t.dims.x / 2 + 0.08 || Math.abs(local[2]) > t.dims.z / 2 + 0.08) return;
        inside = formSpec(formFor(t.piece), t.dims).cuts.some(c => local.every((v, i) => v >= c.min[i] && v <= c.max[i]));
      });
    return inside;
  }
  /** Sorted form + cut signature, used to prove LOW and HIGH carry the same wear state. */
  snapshot(): { id: string; form: string; cuts: WearPiece['cuts'] }[] {
    return [...this.pieces.values()]
      .filter(p => p.revision > 0)
      .map(p => ({ id: p.id, form: formFor(p), cuts: structure(p.cuts) }))
      .sort((a, b) => (a.id < b.id ? -1 : 1));
  }
  private bind() {
    this.built = true;
    this.targets.length = 0;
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
  private ground = (x: number, z: number) => Math.max(this.district.groundAt(x, z) ?? 0, this.district.world.groundHeight(x, z));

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
        this.bits.add(t.x, t.z, 3, t.reach + 0.25, leafInks, this.ground);
      }
    } else if (t.piece.kind === 'fence') {
      if (fenceBlow(t.piece, at, t.dims)) {
        this.mark(t);
        const [x, z] = this.at(t, at[2]);
        this.bits.add(x, z, 3, 0.4, splinterInks, this.ground);
      }
    } else if (breakBed(t.piece, at, t.dims)) {
      this.mark(t);
      const [x, z] = this.at(t, at[2]);
      this.bits.add(x, z, 10, t.reach + 0.15, bedInks, this.ground);
    }
  }
  scatterLeaves(x: number, z: number) {
    this.bits.add(x, z, 7, 0.55, blossomInks, this.ground);
  }
  private flatten(t: Target) {
    if (t.piece.kind === 'hedge') {
      if (flattenHedge(t.piece, t.dims)) {
        this.mark(t);
        this.bits.add(t.x, t.z, 9, t.reach + 0.5, leafInks, this.ground);
      }
    }
  }
  private breakPlanters(out: number[]) {
    for (let i = 0; i + 1 < out.length; i += 2) this.bits.add(out[i], out[i + 1], 6, 0.55, bedInks, this.ground);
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
        // The procedural crown is a separate draw on high detail. Strip it
        // at the blast centre even when a vehicle flattened the bush first.
        if (close && !t.scorched) {
          t.scorched = true;
          if (t.piece.flattened) this.mark(t);
        }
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
          this.bits.add(bx, bz, close ? 6 : 3, 0.6, splinterInks, this.ground);
        }
      } else if (d < radius * 0.85) {
        this.localPoint(t, x, 0.4, z, local);
        if (breakBed(t.piece, [local[0], 0.4, local[2]], t.dims)) {
          this.mark(t);
          this.bits.add(t.x, t.z, 12, t.reach + 0.3, bedInks, this.ground);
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
                  this.bits.add(bx, bz, 5, 0.55, splinterInks, this.ground);
                }
              } else if (breakBed(t.piece, [lx, 0.4, lz], t.dims)) {
                this.mark(t);
                this.bits.add(t.x, t.z, 12, t.reach + 0.3, bedInks, this.ground);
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

  /** The detail level this piece can be cut from now. Until a closer model has loaded its batch holds a coarser stand-in,
   * and a form cut from that would stay coarse for good. */
  private band({ entry, index }: Target): 'lod0' | 'lod1' | 'lod2' {
    const band = entry.bands[index] ?? 'lod1';
    if (band === 'lod0' && entry.loaded) return band;
    return band !== 'lod2' && entry.nearLoaded ? 'lod1' : 'lod2';
  }
  private formKey(t: Target): string {
    return `${t.asset}|${formFor(t.piece)}|${this.band(t)}`;
  }
  /** Build all far (lod2) forms during loading and prepare worn leaf crowns; remaining LODs warm in quiet steps. */
  prewarmLoad(): void {
    this.bind();
    this.district.foliage.prepareWorn();
    this.forms.prewarm(this.district.lodBatches);
    this.forms.prepare(true);
  }
  private syncForms() {
    let changed = this.stamp !== this.lastStamp;
    if (!changed)
      for (const t of this.damaged)
        if (this.formKey(t) !== t.form) {
          changed = true;
          break;
        }
    if (!changed) return;
    this.lastStamp = this.stamp;
    const groups = new Map<string, Target[]>();
    for (const t of this.damaged) {
      const key = (t.form = this.formKey(t));
      let list = groups.get(key);
      if (!list) groups.set(key, (list = []));
      list.push(t);
    }
    for (const batch of this.forms.forms.values())
      for (const mesh of batch.meshes) this.forms.hide(mesh);
    for (const [key, list] of groups) {
      list.sort((a, b) => (a.piece.id < b.piece.id ? -1 : 1));
      const first = list[0],
        sep = key.indexOf('|'),
        asset = key.slice(0, sep),
        rest = key.slice(sep + 1),
        form = rest.slice(0, rest.lastIndexOf('|'));
      const batch = this.forms.ensure(key, asset, form, sources[this.band(first)](first.entry));
      // Whatever finds no place in a worn form shows its whole model again: never a hole in the garden.
      const count = Math.min(list.length, batch?.capacity ?? 0);
      for (let i = 0; i < list.length; i++) {
        const t = list[i],
          hidden = i < count;
        if (!!t.ref.userData.destructed !== hidden) {
          t.ref.userData.destructed = hidden;
          this.district.dirtyEntries.add(t.entry);
        }
        if (wearKind(t.asset) === 'hedge') this.district.foliage.setWorn(t.piece.id, hidden ? (t.scorched ? 'hedge|bare' : form) : null);
      }
      for (const mesh of batch?.meshes ?? []) {
        this.forms.use(mesh);
        mesh.count = count;
        for (let i = 0; i < mesh.count; i++) {
          const t = list[i];
          this.local.compose(t.ref.position, t.ref.quaternion, t.ref.scale);
          this.scratch.makeTranslation(t.entry.origin[0], 0, t.entry.origin[1]).multiply(this.local);
          mesh.setMatrixAt(i, this.scratch);
          if (t.scorched || mesh.instanceColor) mesh.setColorAt(i, t.scorched ? ash : intact);
        }
        if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
        mesh.instanceMatrix.needsUpdate = true;
        mesh.visible = mesh.count > 0;
      }
    }
  }
  private lastStamp = -1;

  private reset() {
    for (const batch of this.forms.forms.values())
      for (const mesh of batch.meshes) this.forms.hide(mesh);
    for (const t of this.targets) {
      if (t.ref.userData.destructed) {
        t.ref.userData.destructed = false;
        this.district.dirtyEntries.add(t.entry);
      }
    }
    this.pieces.clear();
    this.targets.length = 0;
    this.grid.clear();
    this.damaged.clear();
    this.built = false;
    this.vehicleTracks.clear();
    this.player.tick = -1;
    this.district.foliage.resetWear();
    this.district.foliage.clearWorn();
    this.bits.reset();
    this.stamp++;
    this.lastStamp = -1;
  }
  update(world: SimWorld): void {
    const player = world.entities.get(1);
    if (!player) return;
    if (this.epoch !== world.entities.restoreEpoch || this.sim !== world || this.tick > world.tick) {
      if (this.sim) this.reset();
      this.sim = world;
      this.epoch = world.entities.restoreEpoch;
      this.tick = world.tick - 1;
      this.player.tick = -1;
    }
    // SceneryView drains the hit queue after every picture. A blast can
    // arrive between two pictures of the same tick, even while paused.
    if (this.tick === world.tick) {
      if (world.systems.combat?.scenery.pending.length) {
        this.processRays(world, player.transform.x, player.transform.z);
        if (this.damaged.size) this.syncForms();
      }
      return;
    }
    if (!this.built) {
      if (!this.district.lodBatches.length) return;
      this.bind();
    }
    const previous = this.tick;
    this.tick = world.tick;
    const { x, z } = player.transform;
    this.forms.warm(1.4, x, z);
    this.forms.prepare();
    this.processRays(world, x, z);
    this.walk(world, { x, z }, previous);
    if (this.damaged.size) this.syncForms();
  }
  dispose(): void {
    this.forms.dispose();
    this.bits.dispose();
    this.clear();
  }
}

const sources = {
  lod0: (entry: Target['entry']) => entry.hero,
  lod1: (entry: Target['entry']) => entry.near,
  lod2: (entry: Target['entry']) => entry.far,
};

function structure(cuts: WearPiece['cuts']): WearPiece['cuts'] {
  return cuts.map(c => ({
    min: c.min.map(v => +v.toFixed(4)) as [number, number, number],
    max: c.max.map(v => +v.toFixed(4)) as [number, number, number],
  }));
}
