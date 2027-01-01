import { DamageCutaway, damageMaterial, damageModes } from './DamageCutaway';
import { BufferGeometry, Color, DoubleSide, Group, Matrix4, Mesh, MeshLambertNodeMaterial, Vector3, type Object3D } from 'three/webgpu';
import { attribute } from 'three/tsl';
import { worldAssets } from '../../content/assets/worldDefinitions';
import type { FacadeDamage, FacadeState, Fracture } from '../../sim/destruction/FacadeDamage';
import { split } from '../DestructionView';
import { InstancedGroup } from '../InstancedGroup';
import type { Materials } from '../Materials';
import { particleShape } from '../vfx/FxPool';
import type { VfxState } from '../vfx/effects/VfxState';
import type { LodBatch } from './DistrictBuild';
import { cutGeometry, cutMesh, placementBatch, type DamageBinding } from './damageSource';
import type { SceneryView } from './SceneryView';
import type { DistrictWorld } from '../../sim/world/DistrictWorld';
import { rubbleGround } from './rubbleGround';
import { ruinDetails } from './RuinDetails';
import { extractDebrisColors, type DebrisContext } from './debrisPieces';
import { HullTop } from './hullTop';

function shallow(state: FacadeState, cut: Fracture) {
  return cut.kind === 'patch' && (state.role === 'facade' || state.role === 'shed');
}

function surfaceCuts(state: FacadeState) {
  return (
    state.cuts
      .filter(c => !c.remaining)
      // Clip through-holes first, so a later blast also removes earlier chips.
      .sort((a, b) => Number(shallow(state, a)) - Number(shallow(state, b)))
      .map(c => {
        if (!shallow(state, c)) return c;
        const axis = c.normal[0] ? 2 : 0;
        // The simulator groups hits over a wide area. Keep the actual chip local.
        const bounds = { min: [...c.bounds.min] as Fracture['at'], max: [...c.bounds.max] as Fracture['at'] };
        for (const i of [1, axis]) {
          bounds.min[i] = Math.max(bounds.min[i], c.at[i] - 0.19);
          bounds.max[i] = c.at[i] + 0.19;
        }
        return { bounds, recess: c };
      })
  );
}

interface Drop {
  vertices: Float32Array;
  up: Vector3;
}

interface Ruin extends DamageBinding {
  source: InstancedGroup;
  state: FacadeState;
  revision: number;
  batch: InstancedGroup;
  detail: Mesh;
  cutaway: DamageCutaway;
  buffers: BufferGeometry[];
  lastFx: number;
  since: number;
  drops: Drop[];
  /** A small object came down just now, not in a saved game. */
  fell: boolean;
}

/** Only nearby broken placements leave the shared LOD batches. At most one new
 * replacement is built per frame, even when a blast takes out an entire row. */
export class FacadeView extends Group {
  private readonly material: MeshLambertNodeMaterial;
  private readonly shown = new WeakMap<FacadeState, number>();
  constructor(
    private readonly world: DistrictWorld,
    materials?: Materials,
  ) {
    super();
    // PaletteMaterial applies placement cutaway inside outputNode; setting maskNode on a lit
    // MeshLambertNodeMaterial evaluates normalWorld before setupLighting and renders pure black.
    this.material = materials
      ? materials.shaded(attribute('color', 'vec3')).seeThrough('placement')
      : damageMaterial(new MeshLambertNodeMaterial({ emissive: 0x20110c, vertexColors: true }));
    this.material.side = DoubleSide;
  }
  collapseCount = 0;
  prewarm(focus: Vector3): () => void {
    const geometry = ruinDetails(
      { id: '', role: 'fixture', cuts: [], revision: 1, blasts: 1, collapsed: true },
      { x: 1, y: 1, z: 1 },
      undefined,
      { assetId: 'prop.bench' },
    );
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
  private readonly bindings = new Map<string, DamageBinding>();
  private indexed = 0;
  private lastRevision = -1;
  private lastEye = new Vector3(Infinity, 0, 0);
  private wanted: FacadeState[] = [];
  sync(
    damage: FacadeDamage | undefined,
    entries: LodBatch[],
    dirty: Set<LodBatch>,
    viewer: Vector3,
    marks: SceneryView,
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
      const source = placementBatch(entry, ref);
      if ((!ruin || ruin.revision !== state.revision || ruin.source !== source) && !built) {
        const changed = !ruin || ruin.revision !== state.revision;
        if (ruin) this.release(ruin, dirty);
        ruin = this.build(binding, source, state, fx?.time ?? 0);
        if (changed) this.discardRemoved(ruin, marks);
        if (ruin.fell) this.leaveTrace(ruin, marks);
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
  /** A hole in one panel must not erase the hits on its neighbour. */
  private discardRemoved({ state, ref, batch }: Ruin, marks: SceneryView): void {
    if (state.collapsed) return marks.discard(state.id);
    const removed = state.cuts.filter(c => !c.remaining && !shallow(state, c));
    if (!removed.length) return;
    const local = new Vector3();
    const inverse = new Matrix4().compose(ref.position.clone().add(batch.position), ref.quaternion, ref.scale).invert();
    marks.discard(state.id, point => {
      local.copy(point).applyMatrix4(inverse);
      return removed.some(({ bounds }) => bounds.min.every((v, i) => local.getComponent(i) >= v && local.getComponent(i) <= bounds.max[i]));
    });
  }
  /** A blast throws a light thing far away. Some splinters of it stay where it stood. */
  private leaveTrace({ source, ref, entry }: Ruin, { bits, ground }: SceneryView): void {
    const inks = extractDebrisColors(source.sourceModel).primary.slice(0, 3),
      { x, z } = worldAssets[entry.id].dimensions;
    bits.add(
      ref.position.x + entry.origin[0],
      ref.position.z + entry.origin[1],
      10,
      Math.min(1.3, 0.35 + Math.max(x, z) * 0.4),
      inks.map(([r, g, b]) => new Color(r, g, b)),
      ground,
      2.1,
    );
  }
  /** Tall sections accelerate down to independent landing heights. The last
   * frame releases the temporary vertical offsets. Rubble never enters Rapier. */
  private fall(ruin: Ruin, seconds: number): void {
    let landed = true;
    for (const [i, surface] of ruin.batch.contactSurfaces.entries()) {
      const pos = surface.mesh.geometry.getAttribute('position'),
        { vertices, up } = ruin.drops[i];
      for (let j = 0; j < pos.count; j++) {
        const k = 4 * j;
        const left = Math.max(0, vertices[k + 3] - 9.8 * seconds * seconds);
        if (left > 0) landed = false;
        pos.setXYZ(j, vertices[k] + left * up.x, vertices[k + 1] + left * up.y, vertices[k + 2] + left * up.z);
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
  private build(binding: DamageBinding, source: InstancedGroup, state: FacadeState, time: number): Ruin {
    const { entry, ref } = binding;
    const size = worldAssets[entry.id].dimensions;
    // Wrecks and furniture keep moving with their physics hull. Only fixed shells use baked walk cells.
    const small = state.role === 'fixture' || state.role === 'wreck';
    const lane = small ? undefined : rubbleGround(this.world, ref, entry.origin);
    const hull = small && state.collapsed ? new HullTop(size) : undefined;
    const fresh = this.shown.get(state) !== state.revision;
    this.shown.set(state, state.revision);
    const drops: Drop[] = [];
    const model = new Group(),
      buffers: BufferGeometry[] = [];
    const cuts = surfaceCuts(state);
    const modelSource = source.sourceModel;
    modelSource.updateWorldMatrix(true, true);
    const inverse = modelSource.matrixWorld.clone().invert();
    let index = 0;
    modelSource.traverseVisible(node => {
      if (!(node instanceof Mesh)) return;
      const drawn = source.children[index++];
      const local = new Matrix4().multiplyMatrices(inverse, node.matrixWorld);
      let geometry: BufferGeometry = cutGeometry(node, local);
      if (!state.collapsed) {
        const { geometry: sliced } = split(geometry, cuts, true);
        geometry.dispose();
        geometry = sliced;
      }
      if (!geometry.getAttribute('position').count) {
        geometry.dispose();
        return;
      }
      let drop: Float32Array | undefined;
      if (state.collapsed || state.blasts >= 2) {
        const pos = geometry.getAttribute('position');
        if (fresh) drop = new Float32Array(pos.count * 4);
        const ground = state.collapsed ? 0.12 : size.y * 0.42;
        const height = state.collapsed ? Math.min(1.45, size.y * 0.38) : size.y * 0.36;
        for (let i = 0; i < pos.count; i++) {
          const x = pos.getX(i),
            y = pos.getY(i),
            z = pos.getZ(i);
          if (y < ground && !state.collapsed) continue;
          const fall = Math.max(0, (y - ground) / (size.y - ground));
          const slope = 0.68 + 0.29 * Math.sin(x * 1.35 + z * 0.81) + 0.18 * Math.cos(z * 1.7);
          const dx = x + fall * height * 0.35;
          const dz = z - fall * height * 0.22;
          const paving = state.collapsed ? lane?.(dx, dz) : undefined;
          const end = paving === undefined ? Math.min(y, ground) + fall * height * slope : paving + 0.008 + fall * 0.018;
          if (drop) drop[i * 4 + 3] = Math.max(0, (state.collapsed && state.role === 'facade' ? y * 0.68 : y) - end);
          pos.setXYZ(i, dx, end, dz);
        }
        geometry.computeBoundingBox();
        geometry.computeBoundingSphere();
      }
      hull?.add(geometry);
      buffers.push(geometry);
      model.add(cutMesh(node, geometry, local, drawn));
      if (drop) {
        // Gravity is vertical in model space, even for rotated child meshes.
        const pos = geometry.getAttribute('position');
        for (let j = 0; j < pos.count; j++) {
          drop[j * 4] = pos.getX(j);
          drop[j * 4 + 1] = pos.getY(j);
          drop[j * 4 + 2] = pos.getZ(j);
        }
        drops.push({ vertices: drop, up: new Vector3().setFromMatrixColumn(local.clone().invert(), 1) });
      }
    });
    const batch = new InstancedGroup(model, [ref], 1);
    if (state.collapsed) this.collapseCount++;
    batch.name = 'inst:' + entry.id;
    batch.position.set(entry.origin[0], 0, entry.origin[1]);
    const debris: DebrisContext | undefined = small
      ? {
          assetId: entry.id,
          palette: extractDebrisColors(modelSource),
          floor: state.role === 'fixture' ? this.pavingUnder(ref, entry.origin) : 0,
          hull,
        }
      : undefined;
    const detail = new Mesh(ruinDetails(state, size, lane, debris), this.material);
    detail.userData.scenery = entry.id;
    detail.userData.sceneryOwner = ref;
    const cutaway = new DamageCutaway(detail.geometry, [batch]);
    this.add(batch, detail);
    return {
      ...binding,
      source,
      cutaway,
      state,
      revision: state.revision,
      batch,
      detail,
      buffers,
      lastFx: -1,
      since: fresh ? time : -Infinity,
      fell: small && fresh && state.collapsed,
      drops,
    };
  }
  /** A kerb slab over the foot of a lamp or sign. Anything higher is the object itself. */
  private pavingUnder(ref: Object3D, origin: readonly number[]): number {
    const { x, y, z } = ref.position;
    const rise = this.world.supportBelow(x + origin[0], z + origin[1], y) - y;
    // A thing out of sight is drawn with no size at all.
    return rise > 0 && rise < 0.25 ? rise / (ref.scale.y || 1) : 0;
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
    for (const r of this.active.values()) this.release(r);
    this.material.dispose();
    this.bindings.clear();
  }
}
