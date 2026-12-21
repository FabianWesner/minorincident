import { DamageCutaway, damageMaterial, damageModes } from './DamageCutaway';
import { BufferGeometry, DoubleSide, Group, Matrix4, Mesh, MeshLambertNodeMaterial, Object3D, Vector3 } from 'three/webgpu';
import { worldAssets } from '../../content/assets/worldDefinitions';
import type { FacadeDamage, FacadeState } from '../../sim/destruction/FacadeDamage';
import type { DistrictAssets } from '../assets/DistrictAssets';
import { split } from '../DestructionView';
import { InstancedGroup } from '../InstancedGroup';
import { particleShape } from '../vfx/FxPool';
import type { VfxState } from '../vfx/effects/VfxState';
import type { LodBatch } from './DistrictBuild';
import type { ImpactMarks } from './ImpactMarks';
import type { DistrictWorld } from '../../sim/world/DistrictWorld';
import { rubbleGround } from './rubbleGround';
import { ruinDetails } from './RuinDetails';

interface Binding {
  entry: LodBatch;
  ref: Object3D;
}
interface Ruin extends Binding {
  state: FacadeState;
  revision: number;
  batch: InstancedGroup;
  detail: Mesh;
  cutaway: DamageCutaway;
  buffers: BufferGeometry[];
  lastFx: number;
  since: number;
  drops: Float32Array[];
}

/** Only nearby broken placements leave the shared LOD batches. At most one new
 * replacement is built per frame, even when a blast takes out an entire row. */
export class FacadeView extends Group {
  private readonly material = damageMaterial(new MeshLambertNodeMaterial({ emissive: 0x20110c, vertexColors: true, side: DoubleSide }));
  private readonly shown = new WeakMap<FacadeState, number>();
  constructor(private readonly world: DistrictWorld) {
    super();
  }
  collapseCount = 0;
  prewarm(focus: Vector3): () => void {
    const geometry = ruinDetails({ id: '', role: 'fixture', cuts: [], revision: 1, blasts: 1, collapsed: true }, { x: 1, y: 1, z: 1 });
    damageModes(geometry);
    const sample = new Mesh(geometry, this.material);
    sample.position.copy(focus);
    this.add(sample);
    return () => {
      this.remove(sample);
      geometry.dispose();
    };
  }
  private readonly active = new Map<string, Ruin>();
  private readonly bindings = new Map<string, Binding>();
  private readonly sources = new Map<LodBatch, Group | null>();
  private indexed = 0;
  private disposed = false;
  private lastRevision = -1;
  private lastEye = new Vector3(Infinity, 0, 0);
  private wanted: FacadeState[] = [];
  sync(
    damage: FacadeDamage | undefined,
    entries: LodBatch[],
    dirty: Set<LodBatch>,
    registry: DistrictAssets,
    viewer: Vector3,
    marks: ImpactMarks,
    fx?: VfxState | null,
  ): void {
    if (!damage || (!damage.revision && !this.active.size)) return;
    if (this.lastRevision !== damage.revision || this.indexed !== entries.length || viewer.distanceToSquared(this.lastEye) > 9) {
      this.lastRevision = damage.revision;
      this.lastEye.copy(viewer);
      if (this.indexed !== entries.length) {
        this.bindings.clear();
        for (const entry of entries) for (const ref of entry.refs) this.bindings.set(ref.userData.placementId, { entry, ref });
        this.indexed = entries.length;
      }
      const close = [];
      for (const state of damage.states.values()) {
        const binding = this.bindings.get(state.id);
        if (!state.revision || !binding) continue;
        const { ref, entry } = binding;
        const distance = Math.hypot(viewer.x - ref.position.x - entry.origin[0], viewer.z - ref.position.z - entry.origin[1]);
        if (distance < 42 + entry.radius) close.push({ state, distance });
      }
      this.wanted = close
        .sort((a, b) => a.distance - b.distance)
        .slice(0, 16)
        .map(c => c.state);
      for (const r of this.active.values()) if (!this.wanted.includes(r.state)) this.release(r, dirty);
    }
    let built = false;
    for (const state of this.wanted) {
      const binding = this.bindings.get(state.id)!;
      const { entry, ref } = binding;
      let ruin = this.active.get(state.id);
      if ((!ruin || ruin.revision !== state.revision) && !built) {
        if (!this.sources.has(entry)) {
          this.sources.set(entry, null);
          void registry
            .asset(entry.id, entry.lit, 'lod1', entry.decay)
            .then(g => {
              if (!this.disposed) this.sources.set(entry, g);
            })
            .catch(error => console.error('Facade asset', entry.id, error));
        }
        const source = this.sources.get(entry);
        if (!source) continue;
        if (ruin) this.release(ruin, dirty);
        ruin = this.build(binding, source, state, fx?.time ?? 0);
        marks.discard(state.id);
        this.active.set(state.id, ruin);
        ref.userData.destructed = true;
        dirty.add(entry);
        built = true;
      }
      if (!ruin) continue;
      const { detail, batch } = ruin;
      if (entry.hero.parent?.visible === false) continue;
      if (ref.userData.propSimY !== undefined) batch.update();
      if (ruin.drops.length) this.fall(ruin, (fx?.time ?? Infinity) - ruin.since);
      detail.position.copy(ref.position).add(batch.position);
      detail.quaternion.copy(ref.quaternion);
      detail.scale.copy(ref.scale);
      if (state.blasts && fx?.enabled && fx.time - ruin.since < 15 && fx.time - ruin.lastFx > 0.065) this.embers(ruin, fx);
    }
  }
  /** Tall sections accelerate down to independent landing heights. The last
   * frame releases the temporary vertical offsets. Rubble never enters Rapier. */
  private fall(ruin: Ruin, seconds: number): void {
    let landed = true;
    for (const [i, surface] of ruin.batch.contactSurfaces.entries()) {
      const pos = surface.mesh.geometry.getAttribute('position'),
        drop = ruin.drops[i];
      for (let j = 0; j < pos.count; j++) {
        const end = drop[2 * j],
          distance = drop[2 * j + 1];
        const left = Math.max(0, distance - 9.8 * seconds * seconds);
        if (left > 0) landed = false;
        pos.setY(j, end + left);
      }
      pos.needsUpdate = true;
    }
    if (landed) ruin.drops.length = 0;
  }
  updateCutaway(): void {
    for (const { ref, batch, detail, entry, cutaway } of this.active.values()) {
      detail.visible = batch.visible = !ref.userData.interiorHidden && entry.hero.parent?.visible !== false;
      cutaway.update(ref);
    }
  }
  private build(binding: Binding, source: Group, state: FacadeState, time: number): Ruin {
    const { entry, ref } = binding;
    const size = worldAssets[entry.id].dimensions;
    // Wrecks and furniture keep moving with their physics hull. Only fixed shells use baked walk cells.
    const lane = state.role === 'facade' || state.role === 'shed' ? rubbleGround(this.world, ref, entry.origin) : undefined;
    const fresh = this.shown.get(state) !== state.revision;
    this.shown.set(state, state.revision);
    const drops: Float32Array[] = [];
    const model = new Group(),
      buffers: BufferGeometry[] = [];
    const cuts = state.cuts.filter(c => !c.remaining);
    source.updateWorldMatrix(true, true);
    const inverse = source.matrixWorld.clone().invert();
    source.traverseVisible(node => {
      if (!(node instanceof Mesh)) return;
      let geometry: BufferGeometry = node.geometry.clone().applyMatrix4(new Matrix4().multiplyMatrices(inverse, node.matrixWorld));
      if (!state.collapsed) {
        const { geometry: sliced } = split(geometry, cuts, true);
        geometry.dispose();
        geometry = sliced;
      }
      if (!geometry.getAttribute('position').count) {
        geometry.dispose();
        return;
      }
      if (state.collapsed || state.blasts >= 2) {
        const pos = geometry.getAttribute('position');
        const drop = fresh ? new Float32Array(pos.count * 2) : undefined;
        if (drop) drops.push(drop);
        const ground = state.collapsed ? 0.12 : size.y * 0.42;
        const height = state.collapsed ? Math.min(1.45, size.y * 0.38) : size.y * 0.36;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i),
            y = pos.getY(i),
            z = pos.getZ(i);
          if (drop) drop[i * 2] = y;
          if (y < ground && !state.collapsed) continue;
          const fall = Math.max(0, (y - ground) / (size.y - ground));
          const slope = 0.68 + 0.29 * Math.sin(x * 1.35 + z * 0.81) + 0.18 * Math.cos(z * 1.7);
          const dx = x + fall * height * 0.35;
          const dz = z - fall * height * 0.22;
          const paving = state.collapsed ? lane?.(dx, dz) : undefined;
          const end = paving === undefined ? Math.min(y, ground) + fall * height * slope : paving + 0.008 + fall * 0.018;
          if (drop) {
            drop[i * 2] = end;
            drop[i * 2 + 1] = Math.max(0, (state.collapsed && state.role === 'facade' ? y * 0.68 : y) - end);
          }
          pos.setXYZ(i, dx, end, dz);
        }
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
      }
      buffers.push(geometry);
      const mesh = new Mesh(geometry, node.material);
      mesh.name = node.name;
      mesh.userData.interior = node.userData.interior;
      mesh.castShadow = node.castShadow;
      mesh.receiveShadow = node.receiveShadow;
      model.add(mesh);
    });
    const batch = new InstancedGroup(model, [ref], 1);
    if (state.collapsed) this.collapseCount++;
    batch.name = 'inst:' + entry.id;
    batch.position.set(entry.origin[0], 0, entry.origin[1]);
    const detail = new Mesh(ruinDetails(state, size, lane), this.material);
    detail.userData.scenery = entry.id;
    detail.userData.sceneryOwner = ref;
    const cutaway = new DamageCutaway(detail.geometry, [batch]);
    this.add(batch, detail);
    return {
      ...binding,
      cutaway,
      state,
      revision: state.revision,
      batch,
      detail,
      buffers,
      lastFx: -1,
      since: fresh ? time : -Infinity,
      drops,
    };
  }
  private embers(ruin: Ruin, fx: VfxState): void {
    ruin.lastFx = fx.time;
    const at = new Vector3().fromArray(ruin.state.cuts.at(-1)!.at);
    at.y = ruin.state.collapsed ? 0.75 : 0.31;
    at.multiply(ruin.detail.scale).applyQuaternion(ruin.detail.quaternion).add(ruin.detail.position);
    const wiggle = Math.sin(fx.time * 31);
    for (let i = 0; i < 3; i++)
      fx.particles.spawn(
        fx.time,
        0.44,
        at.x + 0.41 * Math.sin(i + fx.time * 16),
        at.y,
        at.z + 0.48 * Math.cos(i),
        wiggle * 0.28,
        1.3 + 0.8 * i,
        0,
        0.34 + 0.1 * wiggle,
        0,
        i === 0 ? 0xffbe38 : 0xfd601b,
        0,
        1.8,
      );
    if (Math.sin(fx.time * 24) < 0.3) return;
    fx.particles.spawn(
      fx.time,
      1.12,
      at.x,
      at.y + 0.45,
      at.z,
      0.63 + 0.29 * wiggle,
      1.7,
      0.12,
      0.81,
      particleShape.smoke,
      0x514b49,
      -0.13,
      1,
    );
  }
  private release(r: Ruin, dirty?: Set<LodBatch>): void {
    r.ref.userData.destructed = false;
    dirty?.add(r.entry);
    this.remove(r.batch, r.detail);
    r.batch.dispose();
    for (const g of r.buffers) g.dispose();
    r.detail.geometry.dispose();
    this.active.delete(r.state.id);
  }
  dispose(): void {
    this.disposed = true;
    for (const r of this.active.values()) this.release(r);
    this.material.dispose();
    this.sources.clear();
    this.bindings.clear();
  }
}
