import { levelViewConfig } from '../sim/missions/levelPresentation';
import { GroundField } from './GroundField';
import {
  Box3,
  Group,
  Frustum,
  Matrix4,
  Sphere,
  type PerspectiveCamera,
  Vector3,
  InstancedMesh,
  Mesh,
  MeshBasicNodeMaterial,
  Object3D,
  type Material,
} from 'three/webgpu';
import { DestructionView } from './DestructionView';
import type { Destruction } from '../sim/destruction/Destruction';
import { attribute, luminance, uniform } from 'three/tsl';
import type { DistrictWorld } from '../sim/world/DistrictWorld';
import type { PushProp } from '../sim/interact/PropSystem';
import type { DistrictAssets } from '../assets/DistrictAssets';
import { spinNodes } from '../data/spinNodes';
import { buildingDoors, doorwayOf, doorZone, doorSwingS } from '../data/buildingDoors';
import type { Materials } from './Materials';
import { worldAssets } from '../assets/worldDefinitions';
import { InstancedGroup } from './InstancedGroup';
import type { Grass, windPhase } from './Grass';
import type { View } from './View';
import { Foliage } from './Foliage';
import { pickLod, propLod, lodPolicy, type Lod } from './lodPolicy';
import { seeThrough } from './SeeThrough';
import { terrainPrefetchSeconds } from '../sim/world/TerrainChunks';
import type { NightAccents } from './NightAccents';
import { buildDistrict, DistrictParts, freezeBatch, type DressingEntry, type LodBatch } from './district/DistrictBuild';
import { poseZooExitGate } from './district/zooExitGate';
import { DistrictOcclusion } from './district/DistrictOcclusion';
import type { DistrictOverview, LevelViews } from './levelView';
import { districtArts } from './districtArt';

// Repeated fence panels dominated V1 (109k faces in each view/shadow pass).
// Preserve the adjacent panels; farther boards need their silhouette, not fine bevels.
const privacyFenceLodPolicy = { lod1From: 6, lod2From: 45, hysteresis: 2 };
// Repeated sandbag lines are a key read. Keep their fabric folds and timber
// tones at the game-camera distances where the generic small-prop LOD2 becomes
// a nearly flat silhouette; the repeated meshes are instanced, so this costs
// little compared with promoting other prop families.
const sandbagLodPolicy = { lod1From: 14, lod2From: 40, hysteresis: 2 };
/** Low tier: hero interiors whose LOD1 alone is ≥ 50 k triangles (supermarket, civic centre) stay on their shadowless LOD2
 * even up close; the E20 rescue peak at the Grove Market otherwise spends ~100 k of the 500 k phone budget on one building. */
const heavyOnLow = (id: string) =>
  ((worldAssets[id] as { authoredLodTriangles?: { lod1?: number } }).authoredLodTriangles?.lod1 ?? 0) >= 50_000;

/** Shared static instances; detailed prototypes stream only into the close view. */
export class DistrictView extends Group {
  /** Built by load() (see district/DistrictBuild); the fields below alias its collections. */
  private readonly parts = new DistrictParts();
  readonly spots = this.parts.spots;
  readonly batches = this.parts.batches;
  private readonly dressingEntries = this.parts.dressingEntries;
  readonly windows = this.parts.windows;
  private readonly machineGuns = this.parts.machineGuns;
  private readonly machineGunPoint = new Vector3();
  private readonly machineGunHeading = new Vector3();
  private readonly machineGunInverse = new Matrix4();
  /** HMG nests retain their authored gun/muzzle hierarchy so shots rotate the
   * actual barrel and originate at its socket, including every nested transform. */
  machineGunState() {
    return this.machineGuns.map(n => ({
      muzzle: n.muzzle.getWorldPosition(new Vector3()).toArray(),
      gun: n.gun.getWorldPosition(new Vector3()).toArray(),
    }));
  }
  aimMachineGun(at: { x: number; z: number }, direction: { x: number; z: number }): Vector3 | null {
    let nest: (typeof this.machineGuns)[number] | undefined,
      distance = Infinity;
    for (const candidate of this.machineGuns) {
      const p = candidate.root.getWorldPosition(this.machineGunPoint),
        d = Math.hypot(p.x - at.x, p.z - at.z);
      if (d < distance) {
        nest = candidate;
        distance = d;
      }
    }
    if (!nest || distance > 3) return null;
    nest.root.updateWorldMatrix(true, true);
    const heading = this.machineGunHeading
      .set(direction.x, 0, direction.z)
      .transformDirection(this.machineGunInverse.copy(nest.gun.parent!.matrixWorld).invert());
    nest.gun.rotation.y = -Math.atan2(heading.z, heading.x);
    nest.root.updateWorldMatrix(true, true);
    return nest.muzzle.getWorldPosition(new Vector3());
  }
  private readonly lodBatches = this.parts.lodBatches;
  private readonly destructionView = new DestructionView();
  private readonly destructionActive = new Map<string, boolean>();
  private shelterRoofVisible = true;
  private overviewView?: DistrictOverview;
  private readonly destructionSources = new Map<string, Group>();
  private readonly pending = new Map<LodBatch, Promise<void>>();
  /** Reuse per-batch LOD partition lists. A crossing camera visits thousands of
   * authored placements every frame; fresh partition containers create GC load. */
  private readonly partitionScratch = new WeakMap<LodBatch, { hero: Object3D[]; near: Object3D[]; far: Object3D[] }>();
  private disposed = false;
  private readonly frustum = new Frustum();
  private readonly projection = new Matrix4();
  private readonly bounds = new Sphere(new Vector3(), 1);
  private readonly viewPoint = new Vector3();
  private cameraPosition = [Infinity, Infinity, Infinity];
  private cameraRotation = [Infinity, Infinity, Infinity, Infinity];
  private cameraAspect = 0;
  private cameraHeight = 0;
  private cameraGameLod = false;

  private readonly grass = this.parts.grass;
  private readonly foliage: Foliage;
  /** Night accents (studs, flares, lanterns, blinkers); render-only. */
  get accents(): NightAccents | undefined {
    return this.parts.accents;
  }
  private readonly districtRoots = this.parts.districtRoots;
  /** The drawn ground (baked roads, paving, lawns) for tyre contacts: see GroundField. */
  readonly ground = this.parts.ground;
  terrainState() {
    return this.parts.terrain?.snapshot() ?? null;
  }
  /** Borrowed geometry/materials: the caller warms and detaches this copy. */
  horizonForWarmup(): Group | null {
    return this.parts.terrainHorizon?.clone(true) ?? null;
  }
  /** The panorama enters only near the finale; its pipelines can prepare with that region. */
  prepareOverview(): Object3D | undefined {
    this.overviewView?.traverse(node => {
      delete node.userData.preventPreRender;
    });
    return this.overviewView;
  }
  private readonly mergedLayout = this.parts.mergedLayout;
  private readonly windowMask = new MeshBasicNodeMaterial({ color: '#ffffff' });
  private readonly black = new MeshBasicNodeMaterial({ color: '#000000' });
  private readonly saved = new Map<Mesh, Material | Material[]>();
  /** Courier see-through, interiors, roofs and the bar line of sight (district/DistrictOcclusion). */
  readonly occlusion: DistrictOcclusion;
  constructor(
    readonly world: DistrictWorld,
    private readonly materials: Materials,
    private readonly registry: DistrictAssets,
    readonly phase: ReturnType<typeof windPhase>,
    private readonly grassMaterial: ReturnType<typeof Grass.material>,
    private low = false,
    private readonly instanceCapacity?: number,
    /** The level's whole-district panorama model, drawn instead of the district art in the epilogue pull-out. */
    private readonly overviewFactory?: LevelViews['overview'],
  ) {
    super();
    this.occlusion = new DistrictOcclusion(
      this.parts,
      world,
      (entry, view) => {
        this.dirtyEntries.add(entry);
        this.partition(entry, view);
      },
      entry => this.partitionDressing(entry),
    );
    // The hole is module-global: a previous district (scene) must not leave it half open.
    seeThrough.strength.value = 0;
    seeThrough.cover.value = 0;
    this.add(this.destructionView);
    this.name = 'sunset-grove';
    this.matrixAutoUpdate = false;
    this.foliage = new Foliage(materials, phase);
    this.add(this.foliage);
    this.foliage.setQuality(low);
  }
  async load(seed: number, focus?: { x: number; z: number }, heroAtSpawn = false): Promise<void> {
    this.phase.value = 0;
    await buildDistrict(
      this.parts,
      {
        view: this,
        world: this.world,
        materials: this.materials,
        registry: this.registry,
        grassMaterial: this.grassMaterial,
        foliage: this.foliage,
        low: () => this.low,
        instanceCapacity: this.instanceCapacity,
      },
      seed,
      focus,
      heroAtSpawn,
    );
    if (this.overviewFactory) {
      this.overviewView = this.overviewFactory(this.world, this.materials);
      this.overviewView.traverse(node => {
        node.userData.preventPreRender = true;
      });
      this.add(this.overviewView);
    }
    this.occlusion.tagInteriors();
    // Destruction geometry is presentation-only until an object is first hit.
    // Load it on demand so untouched placements do not delay the playable scene.
  }

  /** Drawn ground at a world point (null outside the baked district ground). */
  groundAt(x: number, z: number): number | null {
    return this.parts.terrain?.height(x, z) ?? this.ground.height(x, z);
  }
  /** Whole-slab frustum culling avoids submitting invisible merged dressing on mobile. */
  cull(view: View, tier: 'high' | 'low'): void {
    this.frustum.setFromProjectionMatrix(this.projection.multiplyMatrices(view.camera.projectionMatrix, view.camera.matrixWorldInverse));
    for (const { root, bounds } of this.districtRoots) root.visible = tier === 'high' || this.frustum.intersectsBox(bounds);
  }
  setQuality(tier: 'high' | 'low'): void {
    if (this.low !== (tier === 'low')) {
      this.low = tier === 'low';
      this.cameraPosition = [Infinity, Infinity, Infinity];
    }
    this.parts.terrain?.setQuality(tier);
    for (const grass of this.grass)
      grass.setQuality(
        tier === 'low',
        tier === 'low' ? this.materials.look.values.grassDensityLow : this.materials.look.values.grassDensity,
      );
    this.foliage.setQuality(tier === 'low');
    this.parts.ambient?.setQuality(tier === 'low');
    // Merged rail/fence slabs span the district. Keep their visible art, without a second low-tier shadow submission.
    if (levelViewConfig(this.world.composition.id).mergedSlabShadows)
      for (const mesh of this.mergedLayout) {
        mesh.userData.qualityCastShadow ??= mesh.castShadow;
        mesh.castShadow = tier === 'high' && mesh.userData.qualityCastShadow;
      }
    // Measured cost: many small prop meshes render again into the sun shadow map.
    // Low preserves building/vehicle/hero shadows and omits detailed prop shadow casters.
    for (const batch of this.batches)
      if (worldAssets[batch.name.slice(5)].category === 'prop')
        batch.traverse(node => {
          if (node instanceof Mesh) {
            node.userData.qualityCastShadow ??= node.castShadow;
            node.castShadow = tier === 'high' && node.userData.qualityCastShadow;
          }
        });
  }
  setFoliageReveal(enabled: boolean): void {
    this.foliage.reveal = enabled;
  }
  /** Thin the leaf crowns over a world disc (radius 0 = off); GameView drives it for the enclosures. */
  setCanopyThinning(x: number, z: number, radius: number): void {
    this.foliage.setThinZone(x, z, radius);
  }
  updateFoliage(
    view: View,
    player?: { x: number; y: number; z: number },
    target?: { x: number; y: number; z: number },
    subject?: Box3,
    vehicleSilhouette = false,
    companion?: { x: number; y: number; z: number },
  ): void {
    this.foliage.update(view, player, target);
    this.occlusion.update(view, this.foliage.reveal, player, subject, vehicleSilhouette, companion);
  }
  private frameSeconds = 0;
  /** Enemy bars test drawn solid geometry: navigation boxes intentionally omit roofs and upper walls. */
  occludesBar(camera: PerspectiveCamera, target: Vector3): boolean {
    return this.occlusion.occludesBar(camera, target);
  }
  /** Scene Lab: the courier hole's live state and the placements it may cut. */
  seeThroughAudit() {
    return this.occlusion.seeThroughAudit();
  }
  /** Door openness (0 closed .. 1 open) per doored placement, eased toward its target. */
  private readonly doorOpen = new Map<Object3D, { entry: LodBatch; k: number; applied: number; way: ReturnType<typeof doorwayOf> }>();
  /**
   * Buildings with animated street doors (src/data/buildingDoors.ts) swing their leaves open while someone stands in or
   * walks up to the doorway and close behind them.
   * `held` doors (SimWorld.openDoors: a threshold point, e.g. a house the residents come out of) stay open. Each
   * placement swings on its own (several houses share one batch).
   */
  updateDoors(bodies: Iterable<{ x: number; z: number }>, held: Iterable<{ x: number; z: number }> = []): void {
    const seconds = this.frameSeconds;
    const doored = this.lodBatches.filter(entry => buildingDoors[entry.id]?.leaves.length);
    if (!doored.length) return;
    const list = [...bodies],
      holds = [...held];
    for (const entry of doored) {
      const def = buildingDoors[entry.id];
      for (const ref of entry.refs) {
        // Authored building placements do not move; only their leaf instance buffers do.
        let state = this.doorOpen.get(ref);
        if (!state) {
          const way = doorwayOf(
            {
              assetId: entry.id,
              position: [ref.position.x, ref.position.y, ref.position.z],
              yaw: 2 * Math.atan2(ref.quaternion.y, ref.quaternion.w),
              scale: [ref.scale.x, ref.scale.y, ref.scale.z],
            },
            entry.origin,
          );
          this.doorOpen.set(ref, (state = { entry, k: 0, applied: -1, way }));
        }
        const way = state.way;
        // Scripted single leaves sweep the full aperture width; reserve body clearance before allowing them to close.
        const open =
          !!way &&
          (holds.some(h => Math.hypot(h.x - way.centre.x, h.z - way.centre.z) < 1) ||
            list.some(
              b =>
                doorZone(way, b) &&
                (!def.scripted || (b.x - way.centre.x) * way.out.x + (b.z - way.centre.z) * way.out.z < way.width + 0.35),
            ));
        state.k = Math.max(0, Math.min(1, state.k + ((open ? 1 : -1) * seconds) / doorSwingS));
        const eased = state.k * state.k * (3 - 2 * state.k);
        if (state.applied === eased) continue;
        state.applied = eased;
        for (const group of [entry.hero, entry.near, entry.far])
          for (const leaf of def.leaves) {
            const closed = leaf.closed ?? 0;
            group.pose(leaf.node, closed + (leaf.open - closed) * eased, ref);
          }
      }
    }
  }
  /** The checkpoint can stream in after the mission first raises its arm; cache on each placement. */
  updateArmyBoom(open: number): void {
    for (const entry of this.lodBatches)
      if (entry.id === 'kit.army-checkpoint')
        for (const ref of entry.refs) {
          if (ref.userData.armyBoomPose === open) continue;
          ref.userData.armyBoomPose = open;
          for (const group of [entry.hero, entry.near, entry.far]) group.pose('gateArm', (Math.PI / 2) * open, ref, 'x');
        }
  }
  /** Tilt the authored billboard around its feet as the encounter opens. */
  updateCureBillboard(fall: number): void {
    for (const entry of this.lodBatches)
      if (entry.id === 'prop.l10-cure-billboard')
        for (const ref of entry.refs) {
          if (ref.userData.placementId !== 'D-CURE/l10-setpiece-billboard-frame' || ref.userData.cureBillboardFall === fall) continue;
          ref.userData.cureBillboardFall = fall;
          ref.rotation.z = (Math.PI / 2) * fall;
          ref.updateMatrix();
          this.dirtyEntries.add(entry);
        }
  }
  /** The warning effigies sway gently from the gantry at a deterministic simulation phase. */
  updateCureEffigies(tick: number): void {
    for (const entry of this.lodBatches)
      if (entry.id === 'prop.l10-warning-effigy')
        for (const [i, ref] of entry.refs.entries()) {
          const sway = Math.sin(tick / 90 + i * 1.7) * 0.08;
          for (const group of [entry.hero, entry.near, entry.far]) group.pose('swing', sway, ref, 'z');
        }
  }
  /** Open each tent entrance at the hospital encounter, including streamed LODs. */
  updateCureHospital(open: number): void {
    for (const entry of this.lodBatches)
      if (entry.id === 'prop.l10-field-tent')
        for (const ref of entry.refs) {
          if (ref.userData.cureHospitalOpen === open) continue;
          ref.userData.cureHospitalOpen = open;
          for (const group of [entry.hero, entry.near, entry.far]) {
            group.pose('flapL', (-Math.PI / 2) * open, ref);
            group.pose('flapR', (Math.PI / 2) * open, ref);
          }
        }
  }
  /** A level raises the authored half-open leaf to 1.9 m clearance, then lowers its bar onto the platform. */
  updateMetroShutter(closed: number): void {
    closed = Math.max(0, Math.min(1, closed));
    for (const entry of this.lodBatches)
      if (entry.id === 'bld.metro-entrance')
        for (const ref of entry.refs) {
          // Cache per placement so a late-streamed canopy still receives the current pose.
          if (ref.userData.metroShutterClosed === closed) continue;
          ref.userData.metroShutterClosed = closed;
          for (const group of [entry.hero, entry.near, entry.far]) group.slide('shutter', 0.7 - 1.9 * closed, ref);
        }
  }
  /** Openness of every doored placement (Scene Lab door gate). */
  doorState(): { assetId: string; position: [number, number, number]; open: number }[] {
    return [...this.doorOpen].map(([ref, state]) => ({
      assetId: state.entry.id,
      position: [ref.position.x + state.entry.origin[0], ref.position.y, ref.position.z + state.entry.origin[1]] as [
        number,
        number,
        number,
      ],
      open: state.k,
    }));
  }
  setFoliageVisible(visible: boolean): void {
    this.foliage.visible = visible;
  }
  applyLook(): void {
    const v = this.materials.look.values;
    this.foliage.applyLook();
    for (const grass of this.grass) grass.setQuality(this.low, this.low ? v.grassDensityLow : v.grassDensity);
    for (const entry of this.lodBatches)
      if (!!worldAssets[entry.id].foliage || /^prop\.(tree|bush|hedge)/.test(entry.id)) {
        for (const ref of entry.refs) {
          ref.userData.lookHeight ??= ref.scale.y;
          ref.scale.y = ref.userData.lookHeight * v.foliageHeight;
        }
      }
    this.cameraPosition = [Infinity, Infinity, Infinity];
  }
  advance(seconds: number): void {
    this.frameSeconds = seconds;
    this.phase.value += seconds;
    this.updateSpin(seconds);
  }
  private spinActive = false;
  private spinLevel = 0;
  private readonly spinAngles = new Map<string, number>();
  private cureCollected = false;
  /** The pedestal contains the terminal canister; consumed story props never remain beside the carried copy. */
  setCureCollected(collected: boolean): void {
    if (this.cureCollected === collected) return;
    this.cureCollected = collected;
    for (const entry of this.lodBatches) if (entry.id === 'prop.cure-canister-pedestal') this.dirtyEntries.add(entry);
  }
  /** Dispersal running (finale) or idle: fans, turbine rotors and valve wheels pick their rate from this. */
  setDispersalActive(on: boolean): void {
    this.spinActive = on;
  }
  /** Scene Lab reads the same rotation nodes that are written to the rendered batches. */
  dispersalProbe() {
    return { active: this.spinActive, level: this.spinLevel, angles: Object.fromEntries(this.spinAngles) };
  }
  /** One shared angle per rotation node, written only into that node's split batch (no extra draw calls per placement). */
  private updateSpin(seconds: number): void {
    this.spinLevel += (+this.spinActive - this.spinLevel) * (1 - Math.exp(-1.2 * seconds));
    for (const entry of this.lodBatches) {
      const nodes = spinNodes[entry.id];
      if (!nodes || !entry.refs.length) continue;
      for (const spin of nodes) {
        const key = `${entry.id}/${spin.node}`;
        const rate = spin.idle + (spin.active - spin.idle) * this.spinLevel;
        if (rate < 1e-4 && this.spinAngles.has(key)) continue;
        const angle = ((this.spinAngles.get(key) ?? 0) + rate * seconds) % (Math.PI * 2);
        this.spinAngles.set(key, angle);
        for (const group of [entry.hero, entry.near, entry.far]) group.pose(spin.node, angle, undefined, spin.axis);
      }
    }
  }
  private lodPrefetchMetres = 0;
  /** Ending panorama: retain the coarse whole-level terrain and a bounded set of LOD2 landmarks. */
  overview = false;
  setOverviewCureTide(x: number, z: number, radius: number): void {
    this.overviewView?.setCureTide(x, z, radius);
  }
  /** Static matrices are repartitioned only when the camera moves; far props use LOD2. */
  updateLods(view: View, velocity: { x: number; z: number } = { x: 0, z: 0 }): void {
    if (this.overviewView) this.overviewView.visible = this.overview;
    if (this.overviewView) {
      if (this.parts.backdrop) this.parts.backdrop.visible = !this.overview;
      for (const mesh of this.parts.mergedLayout)
        if ((mesh.material as { token?: string }).token === 'grass') mesh.visible = !this.overview;
    }
    this.foliage.visible = this.destructionView.visible = !this.overview;
    if (this.parts.accents) this.parts.accents.visible = !this.overview;
    if (this.parts.ambient) this.parts.ambient.visible = !this.overview;
    if (this.parts.stepEdges) this.parts.stepEdges.visible = !this.overview;
    if (this.parts.cureDecals) this.parts.cureDecals.visible = !this.overview;
    for (const grass of this.grass) grass.visible = !this.overview;
    this.parts.cureDecals?.update(view.cameraTarget, this.low, !this.shelterRoofVisible);
    this.lodPrefetchMetres = Math.hypot(velocity.x, velocity.z) * terrainPrefetchSeconds;
    if (this.parts.terrain) {
      this.parts.terrain.visible = !this.overview;
      this.parts.terrain.warm = this.warmHero;
      this.parts.terrain.swap = this.swapSlot;
      this.parts.terrain.update([view.cameraTarget.x, view.cameraTarget.z], [velocity.x, velocity.z]);
    }
    this.parts.ambient?.focus.value.set(view.focus.x, view.focus.z);
    const p = view.camera.position;
    const rotation = view.camera.quaternion.toArray();
    if (
      Math.hypot(p.x - this.cameraPosition[0], p.y - this.cameraPosition[1], p.z - this.cameraPosition[2]) < 0.5 &&
      rotation.every((value, i) => Math.abs(value - this.cameraRotation[i]) < 0.0001) &&
      this.cameraAspect === view.camera.aspect &&
      this.cameraHeight === view.viewportHeight &&
      this.cameraGameLod === view.inspectionGameLod
    ) {
      for (const entry of this.dirtyEntries) this.partition(entry, view);
      this.updateSigns();
      this.dirtyEntries.clear();
      return;
    }
    this.cameraPosition = p.toArray();
    this.cameraRotation = rotation;
    this.cameraAspect = view.camera.aspect;
    this.cameraHeight = view.viewportHeight;
    this.cameraGameLod = view.inspectionGameLod;
    this.frustum.setFromProjectionMatrix(this.projection.multiplyMatrices(view.camera.projectionMatrix, view.camera.matrixWorldInverse));
    for (const entry of this.lodBatches) this.partition(entry, view);
    for (const entry of this.dressingEntries) this.partitionDressing(entry);
    this.updateSigns();
    this.dirtyEntries.clear();
  }
  /** Collapse and darken crop instances as their field cells burn. */
  syncFieldFire(cells: readonly import('../sim/interact/FieldFire').FieldCell[]): void {
    const states = new Map(cells.map(cell => [cell.id, cell.state]));
    for (const grass of this.grass) grass.syncFire(states);
    for (const entry of this.lodBatches)
      if (entry.id === 'veg.corn-block') {
        let changed = false;
        for (const ref of entry.refs) {
          const state = states.get(ref.userData.placementId as string) ?? 'intact';
          if (ref.userData.fieldFireState === state) continue;
          ref.userData.fieldFireState = state;
          ref.userData.fieldOriginalHeight ??= ref.scale.y;
          ref.scale.y = ref.userData.fieldOriginalHeight * (state === 'scorched' ? 0.12 : state === 'burning' ? 0.65 : 1);
          ref.userData.tint = state === 'scorched' ? '#29231c' : state === 'burning' ? '#9c6030' : '#ffffff';
          ref.updateMatrix();
          changed = true;
        }
        if (changed) {
          for (const batch of [entry.hero, entry.near, entry.far]) if (batch.references.length) batch.update();
          this.dirtyEntries.add(entry);
        }
      }
  }
  syncVegetationFire(objects: readonly import('../sim/interact/VegetationFire').BurningObject[]): void {
    const states = new Map(objects.map(o => [o.id, o.state]));
    this.foliage.syncFire(states);
    for (const entry of this.lodBatches) {
      let changed = false;
      for (const ref of entry.refs) {
        const state = states.get(ref.userData.placementId as string);
        if (!state || ref.userData.vegetationFireState === state) continue;
        ref.userData.vegetationFireState = state;
        ref.userData.tint = state === 'charred' ? '#27231f' : state === 'burning' ? '#a36035' : '#ffffff';
        changed = true;
      }
      if (changed) for (const batch of [entry.hero, entry.near, entry.far]) if (batch.references.length) batch.update();
    }
  }
  /** Keep each atlas quad only while its supporting building has a real drawn LOD. */
  private updateSigns(): void {
    for (const batch of this.parts.signBatches) {
      const flags = batch.supports
        .map(support =>
          !this.overview &&
          this.lodBatches.some(
            entry =>
              entry.id === support.asset &&
              entry.origin[0] === batch.origin[0] &&
              entry.origin[1] === batch.origin[1] &&
              [entry.hero, entry.near, entry.far].some(
                lod =>
                  lod.visible &&
                  !lod.userData.placeholder &&
                  (support.asset !== 'bld.hospital' ||
                    lod === entry.far ||
                    (lod === entry.hero && entry.heroShown === 'lod2') ||
                    (lod === entry.near && !entry.nearLoaded)) &&
                  lod.references.some(
                    ref =>
                      !ref.userData.occluder &&
                      !ref.userData.lensOccluder &&
                      ref.position.distanceToSquared(this.signPosition.fromArray(support.position)) < 0.0001,
                  ),
              ),
          )
            ? '1'
            : '0',
        )
        .join('');
      if (batch.visible === flags) continue;
      batch.visible = flags;
      const indices: number[] = [];
      for (let i = 0; i < flags.length; i++) if (flags[i] === '1') indices.push(...batch.indicesBySign[i]);
      const index = batch.geometry.getIndex()!;
      index.array.set(indices);
      index.needsUpdate = true;
      batch.geometry.setDrawRange(0, indices.length);
    }
  }
  private readonly signPosition = new Vector3();
  private partitionDressing(entry: DressingEntry): void {
    const { batch, refs, origin, center, radius } = entry,
      next: Object3D[] = [];
    for (const ref of refs) {
      if (this.overview) continue;
      if (ref.userData.interiorHidden || ref.userData.destructed || (this.low && ref.userData.highOnly)) continue;
      if (this.low && ref.userData.farmScatter !== undefined && ref.userData.farmScatter % 2) continue;
      this.bounds.center.copy(center).applyMatrix4(ref.matrix);
      this.bounds.center.x += origin[0];
      this.bounds.center.z += origin[1];
      this.bounds.radius = radius * Math.max(ref.scale.x, ref.scale.y, ref.scale.z);
      if (this.frustum.intersectsSphere(this.bounds)) next.push(ref);
    }
    if (next.length === batch.references.length && next.every((ref, i) => ref === batch.references[i])) return;
    batch.references.length = 0;
    batch.references.push(...next);
    batch.visible = next.length > 0;
    for (const child of batch.children) if (child instanceof InstancedMesh) child.count = next.length;
    if (next.length) batch.update();
  }
  private partition(entry: LodBatch, view: View): void {
    const { hero, near, far, refs, origin, height, radius } = entry;
    let selectedRefs = this.partitionScratch.get(entry);
    if (!selectedRefs) {
      selectedRefs = { hero: [], near: [], far: [] };
      this.partitionScratch.set(entry, selectedRefs);
    }
    selectedRefs.hero.length = selectedRefs.near.length = selectedRefs.far.length = 0;
    const foliage = !!worldAssets[entry.id].foliage || /^prop\.(tree|bush|hedge)/.test(entry.id);
    let prefetchNear = false,
      prefetchHero = false;
    for (const [index, ref] of refs.entries()) {
      if (this.overview) {
        if (!this.overviewView?.landmarks.has(entry.id)) continue;
      }
      if (ref.userData.interiorHidden || ref.userData.destructed || (this.low && ref.userData.highOnly)) continue;
      if (this.low && ref.userData.farmScatter !== undefined && ref.userData.farmScatter % 2) continue;
      if (entry.id === 'prop.cure-canister-pedestal' && this.cureCollected) continue;
      if (foliage && index >= Math.ceil(refs.length * this.materials.look.values.foliageDensity)) continue;
      const x = ref.position.x + origin[0],
        z = ref.position.z + origin[1];
      this.bounds.center.set(x, ref.position.y + (height * ref.scale.y) / 2, z);
      this.bounds.radius = radius * Math.max(ref.scale.x, ref.scale.y, ref.scale.z);
      const distance =
        view.inspectionPose && !view.inspectionGameLod
          ? view.camera.position.distanceTo(this.bounds.center)
          : Math.hypot(x - view.cameraTarget.x, z - view.cameraTarget.z);
      // Bound detail by distance and projected size; preserve the independent low-tier policy.
      const prop = worldAssets[entry.id].category === 'prop',
        factor = prop && entry.id !== 'prop.sandbag-pallet' ? Math.min(1, radius / 5) : 1;
      const detailDistance = distance / factor;
      // Warm only tiers reachable within the shared two-second travel horizon, before
      // frustum entry or a band promotion can draw a coarser stand-in. Sandbags are the one low-tier prop exception.
      const policy =
        entry.id === 'prop.privacy-fence' ? privacyFenceLodPolicy : entry.id === 'prop.sandbag-pallet' ? sandbagLodPolicy : lodPolicy;
      if (this.lodPrefetchMetres > 0) {
        if (this.low)
          prefetchNear ||=
            (entry.id === 'veg.corn-block' && distance < 50) || (!prop && !heavyOnLow(entry.id) && distance <= 16 + this.lodPrefetchMetres);
        else {
          prefetchNear ||= distance <= policy.lod2From * factor + this.lodPrefetchMetres;
          prefetchHero ||= distance <= policy.lod1From * factor + this.lodPrefetchMetres;
        }
      }
      if (!this.frustum.intersectsSphere(this.bounds)) continue;
      let band = this.low
        ? entry.id === 'veg.corn-block'
          ? 'lod1'
          : entry.id === 'prop.sandbag-pallet'
            ? distance > 32
              ? 'lod2'
              : 'lod1'
            : distance > 16 || worldAssets[entry.id].category === 'prop' || heavyOnLow(entry.id)
              ? 'lod2'
              : 'lod1'
        : entry.id === 'veg.corn-block'
          ? 'lod0'
          : pickLod(detailDistance, entry.bands[index], policy);
      if (!this.low && entry.id !== 'veg.corn-block' && !foliage && worldAssets[entry.id].category === 'prop') {
        const size = worldAssets[entry.id].dimensions;
        const extent = Math.max(size.x * ref.scale.x, size.y * ref.scale.y, size.z * ref.scale.z);
        this.viewPoint.copy(this.bounds.center).applyMatrix4(view.lodCamera.matrixWorldInverse);
        const pixels =
          (extent * view.lodCamera.projectionMatrix.elements[5] * view.viewportHeight) / (2 * Math.max(0.1, -this.viewPoint.z));
        const screenBand =
          entry.id === 'prop.sandbag-pallet'
            ? pixels > 112
              ? 'lod0'
              : pixels > 24
                ? 'lod1'
                : 'lod2'
            : propLod(pixels, entry.bands[index]);
        if (screenBand > band) band = screenBand;
      }
      if (this.overview) band = 'lod2';
      entry.bands[index] = band;
      const selected = band === 'lod2' ? far : band === 'lod1' ? near : hero;
      if (ref.userData.propEnabled && (ref.userData.propContactDirty || ref.userData.propContactBatch !== selected)) {
        ref.position.y = ref.userData.propSimY;
        // Preserve body rotation; the selected mesh's seat/back can support a tipped chair.
        const gap = this.propGap(entry, ref, selected);
        if (Number.isFinite(gap)) ref.position.y -= ref.userData.propAwake ? Math.min(0, gap) : gap;
        ref.userData.propContactDirty = false;
        ref.userData.propContactBatch = selected;
      }
      (selected === hero ? selectedRefs.hero : selected === near ? selectedRefs.near : selectedRefs.far).push(ref);
    }
    this.syncPartition(entry, hero, selectedRefs.hero);
    this.syncPartition(entry, near, selectedRefs.near);
    this.syncPartition(entry, far, selectedRefs.far);
    // A placement in view whose LOD1 has not arrived is drawn from the LOD2 placeholder: fetch the tier now (the background prepare()
    // walks the level nearest-first from the spawn and can be far behind a fast walker).
    if (
      (prefetchNear || near.references.length || (hero.references.length && !this.low)) &&
      !entry.nearLoaded &&
      !this.pending.has(entry)
    ) {
      this.pending.set(
        entry,
        this.loadHero(entry, 'lod1').finally(() => this.pending.delete(entry)),
      );
    }
    if ((prefetchHero || hero.references.length) && !entry.loaded && !this.pending.has(entry)) {
      this.pending.set(
        entry,
        this.loadHero(entry).finally(() => this.pending.delete(entry)),
      );
    }
  }
  private syncPartition(entry: LodBatch, batch: InstancedGroup, next: Object3D[]): void {
    // Camera shake changes the frustum every frame, but usually keeps the same
    // wreck/collapse instances. Upload only a changed partition or moved prop.
    let changed = this.dirtyEntries.has(entry) || next.length !== batch.references.length;
    for (let i = 0; !changed && i < next.length; i++) if (next[i] !== batch.references[i]) changed = true;
    if (!changed) return;
    batch.references.length = 0;
    batch.references.push(...next);
    batch.visible = batch.references.length > 0;
    for (const child of batch.children) if (child instanceof InstancedMesh) child.count = batch.references.length;
    if (batch.references.length) batch.update();
  }
  /** Pushable props follow their sim bodies. Placements are matched by asset and home position once;
   * only batches whose props actually moved are re-partitioned (on the next updateLods). */
  private readonly propLinks = new Map<string, { ref: Object3D; entry: LodBatch } | null>();
  private readonly dirtyEntries = new Set<LodBatch>();
  propUploads = 0;
  syncProps(items: readonly PushProp[]): void {
    this.propUploads = 0;
    for (const item of items) {
      let link = this.propLinks.get(item.id);
      if (link === undefined) {
        link = this.linkProp(item);
        this.propLinks.set(item.id, link);
      }
      if (!link) continue;
      const { ref, entry } = link;
      const enabled = item.body.isEnabled(),
        visibilityChanged = ref.userData.propEnabled !== enabled;
      if (ref.userData.propScale === undefined) ref.userData.propScale = ref.scale.toArray();
      ref.userData.propEnabled = enabled;
      ref.scale.fromArray(ref.userData.propScale).multiplyScalar(enabled ? 1 : 0);
      const [px, py, pz] = item.pose.p,
        q = item.pose.q,
        x = px - entry.origin[0],
        z = pz - entry.origin[1];
      if (
        !visibilityChanged &&
        Math.abs(ref.position.x - x) < 1e-4 &&
        Math.abs(ref.userData.propSimY - py) < 1e-4 &&
        Math.abs(ref.position.z - z) < 1e-4 &&
        ref.userData.propAwake === item.awake &&
        Math.abs(ref.quaternion.x - q[0]) < 1e-5 &&
        Math.abs(ref.quaternion.y - q[1]) < 1e-5 &&
        Math.abs(ref.quaternion.z - q[2]) < 1e-5 &&
        Math.abs(ref.quaternion.w - q[3]) < 1e-5
      )
        continue;
      ref.userData.propSimY = py;
      ref.userData.propAwake = item.awake;
      ref.userData.propContactDirty = true;
      this.propUploads++;
      ref.position.set(x, py, z);
      ref.quaternion.set(q[0], q[1], q[2], q[3]);
      // Ground contact is resolved in partition against the LOD that will actually be drawn.
      this.dirtyEntries.add(entry);
    }
  }
  syncDestruction(destruction: Destruction): void {
    for (const o of destruction.objects) {
      if (districtArts().some(([, art]) => art.decalShelter === o.placement.id))
        this.shelterRoofVisible = !o.state.collapsed && o.parts.some((p, i) => p.role === 'roof' && o.state.hp[i] > 0);
      if ((o.protected && !this.destructionActive.get(o.id)) || this.destructionActive.get(o.id) === o.state.revision > 0) continue;
      const entry = this.lodBatches.find(e => e.refs.some(r => r.userData.placementId === o.id));
      const ref = entry?.refs.find(r => r.userData.placementId === o.id);
      if (!entry || !ref) continue;
      if (o.state.revision > 0 && !this.destructionView.has(o.id)) {
        const source = this.destructionSources.get(o.id);
        if (!source) {
          this.loadDestructionSource(o);
          continue;
        }
        this.destructionView.extract(o, source, this.destructionSources.get(`${o.id}/wreck`));
      }
      const destructed = o.state.revision > 0 && this.destructionView.has(o.id);
      if (ref.userData.destructed !== destructed) {
        ref.userData.destructed = destructed;
        this.dirtyEntries.add(entry);
      }
      this.destructionActive.set(o.id, destructed);
    }
    this.destructionView.update(destruction);
  }
  /** The first damaged prop used to build its sliced InstancedGroup (a fresh interleaved static-colors
   * layout, 83-100 ms frame at the first hit). Extract one resident, unprotected object per asset behind the loading
   * card; the batches stay hidden until damage (revision 0) and later hits reuse the entry. */
  async prewarmDestruction(destruction: Destruction, limit = 1): Promise<void> {
    const chosen: Destruction['objects'][number][] = [],
      assets = new Set<string>();
    for (const o of destruction.objects) {
      if (chosen.length >= limit || o.protected || assets.has(o.placement.assetId) || this.destructionView.has(o.id)) continue;
      if (!this.lodBatches.some(e => e.refs.some(r => r.userData.placementId === o.id))) continue;
      assets.add(o.placement.assetId);
      chosen.push(o);
    }
    for (const o of chosen) this.loadDestructionSource(o);
    await Promise.all(chosen.map(o => this.destructionLoads.get(o.id)));
    if (this.disposed) return;
    for (const o of chosen) {
      const source = this.destructionSources.get(o.id);
      if (source) this.destructionView.extract(o, source, this.destructionSources.get(`${o.id}/wreck`));
    }
  }
  private readonly destructionLoads = new Map<string, Promise<void>>();
  private loadDestructionSource(o: Destruction['objects'][number]): void {
    if (this.destructionLoads.has(o.id)) return;
    const placement = o.placement;
    const load = (async () => {
      const source = await this.registry.asset(placement.assetId, false, 'lod1', placement.decay);
      const wreck =
        placement.destruction?.class === 'vehicle' ? await this.registry.asset(placement.assetId, false, 'lod1', 'burned') : undefined;
      if (this.disposed) return;
      this.destructionSources.set(o.id, source);
      if (wreck) this.destructionSources.set(`${o.id}/wreck`, wreck);
    })().catch(error => {
      this.destructionLoads.delete(o.id);
      console.error(`Failed to load destruction view for ${o.id}`, error);
    });
    this.destructionLoads.set(o.id, load);
  }
  private readonly propPoint = new Vector3();
  private propGap(entry: LodBatch, ref: Object3D, batch: InstancedGroup): number {
    ref.updateMatrix();
    let gap = Infinity;
    for (const point of batch.contactPoints()) {
      const v = this.propPoint.copy(point).applyMatrix4(ref.matrix);
      v.x += entry.origin[0];
      v.z += entry.origin[1];
      const ground = entry.id.startsWith('veh.') ? this.vehicleSupportAt(v.x, v.z) : this.groundAt(v.x, v.z);
      if (ground !== null) gap = Math.min(gap, v.y - ground);
    }
    return gap;
  }
  /** Scene Lab: probe the actual selected LOD mesh against the drawn ground. */
  propGroundGaps(): { id: string; gapCm: number }[] {
    const gaps: { id: string; gapCm: number }[] = [];
    for (const [id, link] of this.propLinks)
      if (link && link.ref.userData.propEnabled) {
        const { entry, ref } = link,
          index = entry.refs.indexOf(ref),
          band = entry.bands[index];
        if (band === undefined) continue;
        const batch = band === 'lod0' ? entry.hero : band === 'lod1' ? entry.near : entry.far;
        if (!batch.references.includes(ref)) continue;
        const gap = this.propGap(entry, ref, batch);
        if (Number.isFinite(gap)) gaps.push({ id, gapCm: gap * 100 });
      }
    return gaps;
  }
  private wreckSupport?: GroundField;
  /** Vehicle contacts include elevated road triangles; the support ceiling excludes overhead geometry. */
  private vehicleSupportAt(x: number, z: number): number | null {
    if (!this.wreckSupport) {
      this.wreckSupport = new GroundField();
      for (const mesh of this.parts.mergedLayout) this.wreckSupport.add(mesh, Infinity);
    }
    return this.wreckSupport.height(x, z, this.world.pavingHeight(x, z) + 0.1) ?? this.groundAt(x, z);
  }
  /** Read-only campaign wreck audit: selected resident mesh and the renderer's resolved placement matrix. */
  wreckGroundGaps(): {
    id: string;
    asset: string;
    decay: string;
    lod: string;
    meshLod: string;
    matrix: number[];
    origin: number[];
    gapCm: number | null;
    contact: number[] | null;
    groundHeight: number | null;
    supportSamples: number;
    contactSamples: number;
  }[] {
    const rows: {
      id: string;
      asset: string;
      decay: string;
      lod: string;
      meshLod: string;
      matrix: number[];
      origin: number[];
      gapCm: number | null;
      contact: number[] | null;
      groundHeight: number | null;
      supportSamples: number;
      contactSamples: number;
    }[] = [];
    for (const entry of this.lodBatches) {
      if (!entry.id.startsWith('veh.') || !(entry.id === 'veh.wreck' || entry.decay === 'wrecked' || entry.decay === 'burned')) continue;
      for (const [index, ref] of entry.refs.entries()) {
        const band = entry.bands[index];
        if (!band || typeof ref.userData.placementId !== 'string') continue;
        const batch = band === 'lod0' ? entry.hero : band === 'lod1' ? entry.near : entry.far;
        if (!batch.references.includes(ref) || batch.userData.placeholder) continue;
        ref.updateMatrix();
        const points = batch.contactPoints();
        let gap = Infinity,
          supportSamples = 0,
          contact: number[] | null = null,
          groundHeight: number | null = null;
        for (const point of points) {
          const v = this.propPoint.copy(point).applyMatrix4(ref.matrix);
          v.x += entry.origin[0];
          v.z += entry.origin[1];
          const ground = this.vehicleSupportAt(v.x, v.z);
          if (ground === null) continue;
          supportSamples++;
          if (v.y - ground < gap) {
            gap = v.y - ground;
            contact = v.toArray();
            groundHeight = ground;
          }
        }
        rows.push({
          id: ref.userData.placementId,
          asset: entry.id,
          decay: entry.decay ?? '',
          lod: band,
          meshLod: band === 'lod0' ? entry.heroShown : band,
          matrix: ref.matrix.toArray(),
          origin: [...entry.origin],
          gapCm: Number.isFinite(gap) ? gap * 100 : null,
          contact,
          groundHeight,
          supportSamples,
          contactSamples: points.length,
        });
      }
    }
    return rows;
  }
  private linkProp(item: PushProp): { ref: Object3D; entry: LodBatch } | null {
    let best: { ref: Object3D; entry: LodBatch } | null = null,
      distance = 0.1;
    for (const entry of this.lodBatches)
      if (entry.id === item.assetId)
        for (const ref of entry.refs) {
          const d = Math.hypot(ref.position.x + entry.origin[0] - item.home.p[0], ref.position.z + entry.origin[1] - item.home.p[2]);
          if (d < distance) {
            distance = d;
            best = { ref, entry };
          }
        }
    return best;
  }
  /** Set while the level is playable: prepares a streamed batch's GPU programs and buffers
   * off-screen before replacing its temporary lower-detail batch. */
  warmHero: ((batch: InstancedGroup) => Promise<void>) | null = null;
  /** Set with warmHero: resolves when a warmed tier may swap through the load gate. */
  swapSlot: (() => Promise<void>) | null = null;
  private async loadHero(entry: LodBatch, lod: Lod = 'lod0'): Promise<void> {
    const prototype = await this.registry.asset(entry.id, entry.lit, lod, entry.decay);
    if (this.disposed) return;
    await this.swapTier(entry, lod, lod, prototype);
    // The hero slot shows a LOD2 stand-in until its LOD0 arrives; once LOD1 is resident it shows that instead.
    if (lod === 'lod1' && !this.disposed && !entry.loaded && entry.heroShown === 'lod2')
      await this.swapTier(entry, 'lod0', 'lod1', prototype);
  }
  /** Replace a slot's batch (`slot`) with the prototype of mesh tier `lod`; the slot keeps its current references. */
  private async swapTier(entry: LodBatch, slot: Lod, lod: Lod, prototype: Object3D): Promise<void> {
    // Allocate full placement capacity, then retain only currently visible refs.
    const old = slot === 'lod0' ? entry.hero : slot === 'lod1' ? entry.near : entry.far;
    const replacement = new InstancedGroup(prototype, entry.refs.slice(), old.capacity);
    let replacementTriangles = 0;
    if (this.low)
      replacement.traverse(node => {
        if (node instanceof Mesh) replacementTriangles += (node.geometry.index?.count ?? node.geometry.getAttribute('position').count) / 3;
      });
    // Phone tier: far LODs and buildings heavier than 30k triangles per placement skip the shadow pass.
    if (this.low && (lod === 'lod2' || replacementTriangles > 30000))
      replacement.traverse(node => {
        if (node instanceof Mesh) node.castShadow = false;
      });
    if (this.warmHero) {
      await this.warmHero(replacement);
      if (this.disposed) {
        replacement.dispose();
        return;
      }
    }
    if (this.swapSlot) {
      await this.swapSlot();
      if (this.disposed) {
        replacement.dispose();
        return;
      }
    }
    replacement.references.splice(0, replacement.references.length, ...old.references);
    replacement.visible = old.visible;
    replacement.name = old.name;
    for (const child of replacement.children) if (child instanceof InstancedMesh) child.count = replacement.references.length;
    if (replacement.references.length) replacement.update();
    old.parent!.add(replacement);
    freezeBatch(replacement);
    old.traverse(node => {
      const index = this.windows.indexOf(node as Mesh);
      if (index !== -1) this.windows.splice(index, 1);
    });
    replacement.traverse(node => {
      if (node instanceof Mesh && node.name === 'window-light') this.windows.push(node);
    });
    this.batches[this.batches.indexOf(old)] = replacement;
    if (slot === 'lod0') {
      entry.hero = replacement;
      entry.heroShown = lod;
      if (lod === 'lod0') entry.loaded = true;
    } else if (slot === 'lod1') {
      entry.near = replacement;
      entry.nearLoaded = true;
    } else {
      entry.far = replacement;
      entry.farLoaded = true;
    }
    this.dirtyEntries.add(entry);
    old.removeFromParent();
    old.dispose();
  }
  private marketDoorK: number | null = null;
  /**
   * Grove Market doors (kit.market-doors): both glazed leaves swing 100 degrees outward when the
   * firefighters force the doors. The target follows the mission state every frame, so the open pose survives the checkpoint,
   * a restore and a reload (the first call jumps to the target instead of animating); changes ease over 0.45 s.
   */
  marketDoors(open: boolean, instant = false): void {
    const target = open ? 1 : 0,
      from = this.marketDoorK ?? target;
    const k =
      instant || this.marketDoorK === null
        ? target
        : from + Math.sign(target - from) * Math.min(Math.abs(target - from), this.frameSeconds / 0.45);
    this.marketDoorK = k;
    const eased = 1 - (1 - k) * (1 - k);
    for (const entry of this.lodBatches)
      if (entry.id === 'kit.market-doors')
        for (const ref of entry.refs) {
          if (ref.userData.marketDoorPose === eased) continue;
          ref.userData.marketDoorPose = eased;
          for (const group of [entry.hero, entry.near, entry.far]) {
            group.pose('marketLeafL', 1.75 * eased, ref);
            group.pose('marketLeafR', -1.75 * eased, ref);
          }
        }
  }
  /** Scene Lab door gate: the current openness (0 closed, 1 open) of the market doors, null before the first update. */
  marketDoorOpenness(): number | null {
    return this.marketDoorK;
  }
  /** Scene Lab door gate: every market door placement with its pose and leaf batches. */
  marketDoorPlacements(): { pose: number | null; leaves: string[] }[] {
    return this.lodBatches
      .filter(e => e.id === 'kit.market-doors')
      .flatMap(e => e.refs.map(ref => ({ pose: ref.userData.marketDoorPose ?? null, leaves: e.hero.doors })));
  }
  zooExit(openness: number): void {
    poseZooExitGate(this.parts.zooGateLeaves, openness);
  }
  /** The exit streams in late; every new placement must receive its current pose. */
  northgate(closed: boolean): void {
    for (const e of this.lodBatches)
      if (e.id === 'int.metro-exit')
        for (const ref of e.refs) {
          if (ref.userData.northgateClosed === closed) continue;
          ref.userData.northgateClosed = closed;
          for (const b of [e.hero, e.near, e.far]) b.pose('exitGate', closed ? 0 : Math.PI * 0.55, ref);
        }
  }
  private readonly metroMaterials = new Map<string, { material: Material; power: { value: number } }>();
  /** One resident shader per light group; power changes only its uniform. */
  metroPower(main: boolean, emergency: boolean): void {
    for (const entry of this.lodBatches) {
      const on =
        entry.id === 'prop.emergency-light' ? emergency : entry.id === 'kit.shelter-camp' || entry.id === 'util.radio' ? true : main;
      entry.lit = on;
      let state = this.metroMaterials.get(entry.id);
      for (const batch of [entry.hero, entry.near, entry.far])
        batch.traverse(node => {
          if (!(node instanceof Mesh) || node.name !== 'window-light') return;
          if (!state) {
            const power = uniform(on ? 1 : 0),
              base = this.materials.sample(attribute('_palette', 'float'));
            const glow = base.div(luminance(base).max(0.001)).mul(2).mul(power);
            const material = this.materials.shaded(base.mul(power.oneMinus().mul(0.08)), glow).seeThrough();
            material.name = 'emi_static-windows';
            state = { material, power };
            this.metroMaterials.set(entry.id, state);
          }
          if (node.material !== state.material) node.material = state.material;
        });
      if (state) state.power.value = on ? 1 : 0;
    }
  }
  /** Scripted weather blackout reuses the authored unpowered asset variants. */
  blackout(): void {
    for (const entry of this.lodBatches)
      if (entry.lit) {
        entry.lit = false;
        const previous = this.pending.get(entry);
        const work = (async () => {
          await previous;
          if (this.disposed) return;
          if (entry.loaded) await this.loadHero(entry, 'lod0');
          if (entry.nearLoaded) await this.loadHero(entry, 'lod1');
          if (entry.farLoaded) await this.loadHero(entry, 'lod2');
        })().finally(() => {
          if (this.pending.get(entry) === work) this.pending.delete(entry);
        });
        this.pending.set(entry, work);
      }
  }
  /** Make the route's close tier resident (LOD0 high, LOD1 low). Props never need LOD1 on low.
   * With a focus, nearest placements load first through a small background download window. */
  async prepare(focus?: { x: number; z: number }, cancelled = () => false, maximumDistance = Infinity): Promise<void> {
    await this.ready();
    const lod = this.low ? 'lod1' : 'lod0';
    const entries = this.lodBatches.filter(entry =>
      this.low
        ? !entry.farLoaded || (!entry.nearLoaded && worldAssets[entry.id].category !== 'prop')
        : !entry.loaded || (!entry.nearLoaded && maximumDistance === Infinity),
    );
    if (!focus) {
      await Promise.all(entries.map(entry => this.loadHero(entry, lod)));
      return;
    }
    const distance = (entry: LodBatch) =>
      Math.min(
        ...entry.refs.map(ref => Math.hypot(ref.position.x + entry.origin[0] - focus.x, ref.position.z + entry.origin[1] - focus.z)),
      );
    const queue = entries
      .map(entry => ({ entry, distance: distance(entry) }))
      .filter(item => item.distance <= maximumDistance)
      .sort((a, b) => a.distance - b.distance)
      .map(({ entry }) => entry);
    const worker = async () => {
      for (let entry = queue.shift(); entry && !cancelled() && !this.disposed; entry = queue.shift()) {
        await this.pending.get(entry);
        const pending = (async () => {
          if (!entry.nearLoaded && (this.low || maximumDistance === Infinity)) await this.loadHero(entry, 'lod1');
          if (!entry.farLoaded) await this.loadHero(entry, 'lod2');
          if (lod === 'lod0' && !entry.loaded) await this.loadHero(entry);
        })();
        this.pending.set(entry, pending);
        await pending.finally(() => this.pending.delete(entry));
      }
    };
    await Promise.all(Array.from({ length: 4 }, worker));
  }
  async ready(): Promise<void> {
    await Promise.all([...this.pending.values(), ...this.destructionLoads.values(), this.parts.terrain?.ready()]);
  }
  /** Probe-only mask; render normal view immediately afterwards so it cannot leak across frames. */
  mask(on: boolean): void {
    if (on) {
      this.traverse(o => {
        if (o instanceof Mesh) {
          this.saved.set(o, o.material);
          o.material = this.windows.includes(o) ? this.windowMask : this.black;
        }
      });
    } else {
      for (const [mesh, material] of this.saved) mesh.material = material;
      this.saved.clear();
    }
  }
  /** Scene Lab probe: current detail band of every static instance (`culled` outside the frustum), district-local positions. */
  lodState(): { assetId: string; origin: [number, number]; position: [number, number, number]; lod: Lod | 'culled' }[] {
    return this.lodBatches.flatMap(entry =>
      entry.refs.map(ref => ({
        assetId: entry.id,
        origin: entry.origin,
        position: ref.position.toArray() as [number, number, number],
        lod: entry.hero.references.includes(ref)
          ? ('lod0' as const)
          : entry.near.references.includes(ref)
            ? ('lod1' as const)
            : entry.far.references.includes(ref)
              ? ('lod2' as const)
              : ('culled' as const),
      })),
    );
  }
  /** Placements drawn this frame from a coarser mesh than the band selected for them (the tier's real mesh has not arrived,
   * so a placeholder is shown). `lod` is the selected band, `shown` the mesh actually drawn. */
  placeholderDraws(): { assetId: string; lod: Lod; shown: Lod; x: number; z: number }[] {
    const out: { assetId: string; lod: Lod; shown: Lod; x: number; z: number }[] = [];
    for (const entry of this.lodBatches)
      for (const [lod, batch, shown] of [
        ['lod0', entry.hero, entry.heroShown],
        ['lod1', entry.near, entry.nearLoaded ? 'lod1' : 'lod2'],
      ] as const) {
        if (shown === lod || !batch.references.length) continue;
        for (const ref of batch.references)
          out.push({ assetId: entry.id, lod, shown, x: ref.position.x + entry.origin[0], z: ref.position.z + entry.origin[1] });
      }
    return out;
  }
  getState() {
    return {
      signs: [...this.parts.signs],
      signVisibility: this.parts.signBatches.map(b => ({ district: b.district, ids: b.ids, visible: b.visible })),
      districts: this.world.districts.map(d => d.id),
      terrain: this.terrainState(),
      batches: this.batches.map(b => ({
        assetId: b.name.slice(5),
        instances: b.references.length,
        placeholder: b.userData.placeholder === true,
        meshes: b.children.filter(c => c instanceof InstancedMesh).length,
        // Submitted geometry per batch, before shadow/post passes (test/perf diagnostics).
        triangles: b.visible
          ? b.children.reduce(
              (n, c) =>
                n +
                (c instanceof InstancedMesh && c.visible
                  ? ((c.geometry.index?.count ?? c.geometry.getAttribute('position').count) / 3) * c.count
                  : 0),
              0,
            )
          : 0,
      })),
      grassBlades: this.grass.reduce((n, g) => n + g.geometry.getAttribute('position').count / 3, 0),
      windPhase: this.phase.value,
      interiors: this.occlusion.interiorState(),
      foliage: this.foliage.getState(),
      seeThrough: {
        strength: seeThrough.strength.value,
        cover: seeThrough.cover.value,
        radius: seeThrough.radius.value,
        center: seeThrough.center.value.toArray(),
      },
      movedProps: [...this.propLinks.values()].filter(Boolean).length,
      ambient: this.parts.ambient != null,
      photoSpots: [...this.spots.keys()],
      windowMeshes: this.windows.length,
    };
  }
  dispose(): void {
    this.overviewView?.dispose();
    this.disposed = true;
    for (const { material } of this.metroMaterials.values()) material.dispose();
    this.metroMaterials.clear();
    this.foliage.dispose();
    this.destructionView.dispose();
    this.destructionSources.clear();
    this.destructionActive.clear();
    this.parts.dispose();
    this.windowMask.dispose();
    this.black.dispose();
    this.clear();
  }
}
