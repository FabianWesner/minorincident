import { emotionField } from './characters/emotion/field';
import { vehicleDoors } from '../data/vehicleDoors';
import { type LeafState, VehicleLeaves } from './vehicleLeaf';
import { residentBody } from './crowdModels';
import { coachSeat } from '../data/vehicles';
import { presentationOf } from '../presentation/levelPresentation';
import { coachHub, coachTrim } from './vehicles/busTrim';
import { PaletteMaterial } from './PaletteMaterial';
import { screenNoise } from './SeeThrough';
import { SubjectOcclusion } from './SubjectOcclusion';
import { lowSetPieceRange, modelLod } from './lodPolicy';
import { positionWorld, uniform } from 'three/tsl';
import { Box3, Group, Matrix4, Mesh, Vector3, Vector4, type Object3D, type BufferGeometry, type Material } from 'three/webgpu';
import { AssetRegistry } from './assets/registry';
import { staticBatch } from './assets/staticBatch';
import { bubbleSpeaker, speakingNpc } from './npc/talkingNpc';
import { VehicleOccupant } from './characters/VehicleOccupant';
import { OccupantStore } from './characters/OccupantStore';
import manifest from '../assets/manifest.json' with { type: 'json' };
import type { Materials } from './Materials';
import type { View } from './View';
import type { AssetQuality } from '../assets/types';
import type { SimWorld } from '../sim/root/SimWorld';
import type { EntitySnapshot } from '../sim/world/types';
import { EntityCache } from './EntityCache';
import { assetView } from '../assets/viewTraits';
import type { EntityAssetsDiagnostics } from './game/viewDiagnostics';

const assetIds = new Set(manifest.map(asset => asset.id));

export const productionObstacleAssets: Record<string, string> = {
  'obstacle.cone': 'prop.traffic-cone',
  'obstacle.fence': 'prop.picket-fence',
  'obstacle.barricade': 'prop.barricade',
  'obstacle.trash-can': 'prop.trash-bin',
  'obstacle.mailbox': 'prop.mailbox-blue',
  'obstacle.crate': 'prop.crates',
  'obstacle.bench': 'prop.bench',
  'obstacle.sign': 'prop.street-sign',
  'obstacle.cart': 'prop.shopping-cart',
  'obstacle.recycling-bin': 'prop.recycling-bin',
  'obstacle.pallet': 'prop.pallet',
  'obstacle.jersey-barrier': 'prop.jersey-barrier',
  'obstacle.truck': 'veh.military-truck',
};
const actorAssets: Record<string, string> = {
  'escort.alvarez': 'npc.mrs-alvarez',
  'escort.brother': 'npc.brother',
  'vehicle.sedan': 'veh.sedan-red',
  'defend.bus': 'veh.school-bus',
  'vehicle.fire-engine': 'veh.fire-engine',
  'defend.heli': 'veh.helicopter',
};
/** Last two tick poses of a scripted rigid actor; the drawn pose lerps between them like the camera does (a moving convoy bus judders against the interpolated camera otherwise). */
interface Pose {
  tick: number;
  px: number;
  py: number;
  pz: number;
  pyaw: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  distance: number;
  pdistance: number;
  steer: number;
}
interface ActorRecord {
  model: Object3D;
  lod: AssetQuality;
  reveal: PaletteMaterial[];
  copies: Map<PaletteMaterial, PaletteMaterial>;
  bounds: Box3;
  pose?: Pose;
  mainRotor?: Object3D;
  tailRotor?: Object3D;
  leaves?: VehicleLeaves;
  wheels: { node: Object3D; radius: number; spin: number; steer: number; front: boolean }[];
}
/** Widen the authored 4.3 m crossing for the lanes. Translate the outer
 * signal assemblies intact and expand the deck between them. Geometry is
 * cloned because the registry shares its source between instances. */
function widenRailCrossing(model: Object3D, width: number): BufferGeometry[] {
  model.updateMatrixWorld(true);
  const rootInverse = new Matrix4().copy(model.matrixWorld).invert(),
    p = new Vector3(),
    result: BufferGeometry[] = [];
  model.traverse(node => {
    if (!(node instanceof Mesh)) return;
    const geometry = node.geometry.clone(),
      position = geometry.getAttribute('position');
    if (!position) return;
    const toRoot = new Matrix4().multiplyMatrices(rootInverse, node.matrixWorld),
      fromRoot = toRoot.clone().invert();
    for (let i = 0; i < position.count; i++) {
      p.fromBufferAttribute(position, i).applyMatrix4(toRoot);
      const side = Math.sign(p.z),
        distance = Math.abs(p.z),
        edge = 2.15,
        extra = width / 2 - edge;
      p.z = side * (distance < edge ? (distance * (width / 2)) / edge : distance + extra);
      p.applyMatrix4(fromRoot);
      position.setXYZ(i, p.x, p.y, p.z);
    }
    position.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    node.geometry = geometry;
    result.push(geometry);
  });
  return result;
}
/** Presentation of authored mission actors and the cosmetic corgi companion.
 * Async loads participate in screenshotReady; no visual transform changes the sim. */
export class EntityAssets extends Group {
  private readonly logs: { id: string; reason: string }[] = [];
  private readonly registry: AssetRegistry;
  private readonly epoch = (): number => this.world.entities.restoreEpoch;
  /** Active record per entity id; `vehicleVariants` is kept in step by `drop`. */
  private readonly records = new EntityCache<ActorRecord>(
    this.epoch,
    (record, id) => this.drop(id, record),
    // Whoever stands there again keeps the model, but not the way he had come.
    (record, id) => {
      const entity = this.world.entities.get(id),
        stays = !!entity && this.assetFor(entity) === record.model.userData.assetId;
      if (stays) for (const known of [record, ...(this.vehicleVariants.get(id)?.values() ?? [])]) known.pose = undefined;
      return stays;
    },
  );
  private readonly doors = new Map<number, LeafState>();
  private readonly vehicleVariants = new Map<number, Map<AssetQuality, ActorRecord>>();
  private readonly futureVehicles: ActorRecord[] = [];
  private readonly preparedVehicleCopies = new Map<string, Map<PaletteMaterial, PaletteMaterial>>();
  private view?: View;
  private readonly prototypes = new Map<string, Promise<Group>>();
  // Late glass/crater and actor LODs use the same static feature graphs.
  private readonly materialGraphs = new Map<string, Material>();
  private readonly geometries = new Set<BufferGeometry>();
  private readonly materials = new Set<Material>();
  /** Owner key: the asset. */
  private readonly pending = new EntityCache<Promise<void>>(this.epoch, undefined, (_, id, asset) => {
    const entity = this.world.entities.get(id);
    return !!entity && this.assetFor(entity) === asset;
  });
  /** Coach passengers; the asset is the owner key, so a reused id with another look rebuilds its copy. */
  // The copies survive a restore. A new one builds its own graphs: compile it hidden before it joins the coach, rather than
  // in its first drawn frame.
  private readonly passengers = new OccupantStore(() => 0, async (actorId, asset) => {
    const copy = await VehicleOccupant.load(this.registry, actorId, asset, this.shading!, this.low, this.world.entities.get(actorId));
    await this.warmBatch?.(copy);
    return copy;
  });
  /** QA negative captures replace the passenger placement for one audit; production keeps null. */
  private passengerPlacement: (() => void) | null = null;
  /** The QA view of the passenger copies (GameView.diagnostics().entityAssets). */
  diagnostics(): EntityAssetsDiagnostics {
    const store = this.passengers;
    return {
      get passengers() {
        return new Map([...store.values()].map(copy => [copy.actorId, copy] as const));
      },
    };
  }
  labControls(): { seat(actorId: number): Group; updatePassengers(): void } {
    return { seat: actorId => this.passengers.seat(actorId), updatePassengers: () => this.updatePassengers() };
  }
  /** QA negative captures: replace the passenger placement pass; null restores production (GameView.labControls). */
  setPassengerPlacement(placement: (() => void) | null): void {
    this.passengerPlacement = placement;
  }
  private companion?: Object3D;
  private disposed = false;
  constructor(
    private readonly world: SimWorld,
    private readonly low = false,
    private readonly shading?: Materials,
    private readonly modelAssets?: Readonly<Record<string, string>>,
    /** Async hidden compile for copies built during play (resolves at once while loading). */
    private readonly warmBatch?: (batch: Object3D) => Promise<void>,
  ) {
    super();
    this.registry = new AssetRegistry(event => this.logs.push(event), { materials: shading });
  }
  async init(view: View): Promise<void> {
    this.view = view;
    if (!this.world.systems.npcs) {
      this.companion = await this.registry.loadAsset('char.corgi', this.low ? 'lod1' : 'high');
      this.add(this.companion);
    }
    await this.ready();
    this.update();
  }
  private async actorModel(id: string, lod: AssetQuality): Promise<Group> {
    const asset = this.modelAssets?.[id] ?? id;
    const def = this.registry.definition(asset),
      canonical = (lod === 'lod1' || lod === 'lod2') && !def.lods?.[lod] ? 'lod0' : lod;
    const key = `${asset}:${canonical}`;
    if (!this.prototypes.has(key))
      this.prototypes.set(
        key,
        this.registry.loadAsset(asset, canonical).then(source => {
          if (this.disposed) return source as Group;
          // Authored mission actors currently move as rigid objects; preserve their
          // production swatches with two draws instead of one draw per Blender part.
          // The helicopter keeps its rotor nodes (spun every frame, update); its <= 8 draws are cheap enough unmerged.
          // Reuse the hinge batching path: one palette batch per wheel, plus the rigid body/glow.
          const wheelNames = assetView(asset)?.hingedWheels
            ? ['wheelFL', 'wheelFR', 'wheelRL', 'wheelRR'].filter(name => source.getObjectByName(name))
            : [];
          source.userData.splitDoors = [...wheelNames, ...(vehicleDoors[asset]?.leaves ?? []).map(l => l.node)];
          const radii = new Map(
            wheelNames.map(name => [name, new Box3().setFromObject(source.getObjectByName(name)!).getSize(new Vector3()).y / 2]),
          );
          const model = assetView(asset)?.unbatched
            ? (source as Group)
            : staticBatch(source, true, this.shading, false, this.materialGraphs);
          model.userData = { ...source.userData };
          if (this.shading && assetView(asset)?.coachRoster && canonical !== 'lod2') {
            const material = this.shading.fromVertexColors('motor pool').frozenCopy();
            model.add(new Mesh(coachTrim(canonical === 'lod1').geometry(), material));
          }
          model.traverse(node => {
            const name = node.userData.door as string | undefined;
            if (name && radii.has(name)) {
              node.name = name;
              node.userData.wheelRadius = radii.get(name);
              if (this.shading && assetView(asset)?.coachRoster && node instanceof Mesh)
                coachHub(node.geometry, node.userData.wheelRadius, this.shading);
            }
          });
          model.traverse(node => {
            if (node instanceof Mesh) {
              this.geometries.add(node.geometry);
              this.materials.add(node.material as Material);
            }
          });
          return model;
        }),
      );
    return (await this.prototypes.get(key)!).clone(true);
  }
  /** Scripted buses/tanks use the same retained LODs as drivable vehicles. */
  async prewarmVehicles(): Promise<void> {
    const active = new Map(this.records);
    for (const lod of this.low ? (['lod1', 'lod2'] as const) : (['lod0', 'lod1', 'lod2'] as const)) await this.ready(lod, true);
    for (const [id, record] of active)
      if (this.vehicleVariants.has(id)) {
        this.records.get(id)!.model.visible = false;
        record.model.visible = true;
        this.records.set(id, record);
      }
  }
  /**
   * Vehicle obstacle props spawn while driving (L9 roadside clutter): when a level has any, load every obstacle model once and stage
   * it at `at` for the loading warm-up, so the first stretch does not stutter on fetch, parse and shader compile. Returns the restore.
   */
  async prewarmObstacleProps(at: Vector3): Promise<(() => void) | undefined> {
    if (![...this.world.entities.iterate()].some(e => e.kind === 'obstacle')) return undefined;
    const staged: Object3D[] = [];
    for (const asset of new Set(Object.values(productionObstacleAssets).filter(id => !id.startsWith('veh.')))) {
      const model = await this.actorModel(asset, this.low ? 'lod1' : 'lod0');
      model.position.copy(at);
      this.add(model);
      staged.push(model);
    }
    return () => staged.forEach(model => model.removeFromParent());
  }
  /** Prepare the models and reveal materials of vehicles that will enter later. */
  async prewarmFutureVehicles(assets: readonly string[]): Promise<void> {
    for (const asset of assets) {
      const copies = new Map<PaletteMaterial, PaletteMaterial>();
      this.preparedVehicleCopies.set(asset, copies);
      for (const lod of this.low ? (['lod1', 'lod2'] as const) : (['lod0', 'lod1', 'lod2'] as const)) {
        const model = await this.actorModel(asset, lod);
        model.userData.assetId = asset;
        model.visible = false;
        this.add(model);
        this.futureVehicles.push({
          model,
          lod,
          copies,
          reveal: this.revealModel(model, copies),
          bounds: new Box3().setFromObject(model),
          wheels: [],
        });
      }
    }
  }
  get hasVehicles(): boolean {
    return this.vehicleVariants.size > 0 || this.futureVehicles.length > 0;
  }
  // Non-solid debris can occupy the same space as the fallen body. No lens angle clears that overlap.
  private readonly fall = uniform(new Vector4(0, 0, 0, 0));
  private readonly debrisMask = positionWorld.xz.distance(this.fall.xz)
    .greaterThanEqual(this.fall.w.mul(screenNoise().mul(0.42).add(0.78)))
    .or(positionWorld.y.lessThanEqual(this.fall.y));
  private revealModel(model: Object3D, copies: Map<PaletteMaterial, PaletteMaterial>): PaletteMaterial[] {
    const reveal: PaletteMaterial[] = [];
    model.traverse(node => {
      if (!(node instanceof Mesh)) return;
      const cut = (material: Material) => {
        if (!(material instanceof PaletteMaterial)) return material;
        let copy = copies.get(material);
        if (!copy) {
          copy = material.frozenCopy().seeThrough(model.userData.assetId?.startsWith('veh.') ? 'hull' : true);
          if (model.userData.assetId?.startsWith('decay.')) copy.maskNode = this.debrisMask;
          copies.set(material, copy);
          this.materials.add(copy);
        }
        if (!reveal.includes(copy)) reveal.push(copy);
        return copy;
      };
      node.material = Array.isArray(node.material) ? node.material.map(cut) : cut(node.material);
    });
    return reveal;
  }
  /** The asset this view draws for an entity (undefined: another view owns it). Also the owner key of a record: an in-place checkpoint
   * restore resets the id counter, so a later spawn can take the id of a discarded actor whose model is still here. */
  private assetFor(entity: EntitySnapshot): string | undefined {
    // BicycleView owns the animated cargo bike. Loading it again here draws a
    // second rigid bike and downloads an unused phone LOD1 alongside its rig.
    // Light anchors belong to DistrictView's existing placement, just like
    // physics props have their own renderer. Avoid a full manifest scan per
    // lamp on every frame (hundreds of anchors in production levels).
    if (
      entity.kind === 'light' ||
      entity.kind === 'physics-prop' ||
      entity.id === 1 ||
      entity.bicycle ||
      (this.world.systems.npcs && (entity.companion || entity.escort || entity.civilian)) ||
      this.world.systems.vehicles?.cars.has(entity.id) ||
      entity.faction === 'infected'
    )
      return undefined;
    return (
      productionObstacleAssets[entity.archetype] ??
      actorAssets[entity.archetype] ??
      (assetIds.has(entity.archetype)
        ? entity.archetype
        : entity.kind === 'escort' || entity.faction === 'civilian'
          ? 'npc.civilian-man-a'
          : undefined)
    );
  }
  /** `active`: the record already taken out of `records` (restore epoch). */
  private drop(id: number, active = this.records.get(id)): void {
    active?.model.removeFromParent();
    this.records.delete(id);
    for (const variant of this.vehicleVariants.get(id)?.values() ?? []) variant.model.removeFromParent();
    this.vehicleVariants.delete(id);
  }
  async ready(requestedLod?: AssetQuality, vehiclesOnly = false): Promise<void> {
    for (const entity of this.world.entities.iterate()) {
      if (this.pending.has(entity.id)) continue;
      const id = this.assetFor(entity);
      if (this.records.has(entity.id) && this.records.get(entity.id)!.model.userData.assetId !== id) this.drop(entity.id);
      if (!id) continue;
      if (vehiclesOnly && !id.startsWith('veh.')) continue;
      const target = this.view?.cameraTarget ?? this.world.entities.get(1)!.transform;
      const distance = Math.hypot(entity.transform.x - target.x, entity.transform.z - target.z);
      const lod = requestedLod ?? modelLod(distance, this.records.get(entity.id)?.lod, this.low);
      if (this.records.get(entity.id)?.lod === lod) continue;
      const cached = this.vehicleVariants.get(entity.id)?.get(lod);
      if (cached) {
        const previous = this.records.get(entity.id);
        if (previous) {
          previous.model.visible = false;
          cached.pose = previous.pose;
        }
        cached.model.visible = true;
        this.records.set(entity.id, cached);
        continue;
      }
      const load: Promise<void> = this.actorModel(id, lod)
        .then(model => {
          if (assetView(entity.archetype)?.wideCrossing) {
            for (const geometry of widenRailCrossing(model, entity.transform.z < -100 ? 12 : 9)) this.geometries.add(geometry);
          }
          const current = this.world.entities.get(entity.id);
          if (!this.disposed && current && this.assetFor(current) === id) {
            model.userData.assetId = id;
            // An LOD swap keeps the interpolation history (a fresh record restarted at the tick pose: a one-frame snap per swap).
            const previous = this.records.get(entity.id);
            if (previous) {
              if (id.startsWith('veh.')) previous.model.visible = false;
              else previous.model.removeFromParent();
            }
            const wheels: { node: Object3D; radius: number; spin: number; steer: number; front: boolean }[] = [];
            model.traverse(node => {
              if (node.userData.wheelRadius) {
                node.rotation.order = 'YXZ';
                wheels.push({
                  node,
                  radius: node.userData.wheelRadius,
                  spin: node.rotation.z,
                  steer: node.rotation.y,
                  front: node.name.startsWith('wheelF'),
                });
              }
            });
            // LODs borrow the same immutable source palette. Keep this actor's
            // reveal graph and uniforms instead of compiling fresh copies in combat.
            // The view's materials set retains ownership until level disposal.
            const copies = previous?.copies ?? this.preparedVehicleCopies.get(id) ?? new Map<PaletteMaterial, PaletteMaterial>();
            const reveal = /^(npc|char)\./.test(id) ? [] : this.revealModel(model, copies);
            // Resolve the moving parts once per LOD, before the full passenger rigs are attached.
            const record = {
              model,
              lod,
              reveal,
              copies,
              bounds: new Box3().setFromObject(model),
              pose: previous?.pose,
              wheels,
              leaves: vehicleDoors[id]?.leaves && new VehicleLeaves(model, id),
              mainRotor: model.getObjectByName('mainRotor'),
              tailRotor: model.getObjectByName('tailRotor'),
            };
            this.records.set(entity.id, record);
            if (id.startsWith('veh.')) {
              let variants = this.vehicleVariants.get(entity.id);
              if (!variants) {
                variants = new Map();
                this.vehicleVariants.set(entity.id, variants);
              }
              variants.set(lod, record);
            }
            model.position.set(
              entity.transform.x,
              assetView(entity.archetype)?.wideCrossing
                ? entity.transform.y
                : entity.kind === 'obstacle'
                  ? 0
                  : Math.max(0, entity.transform.y - 0.7),
              entity.transform.z,
            );
            model.rotation.y = entity.transform.yaw;
            // Phone tier: flat scripted dressing (glass shards, craters) never casts a shadow.
            if (this.low && entity.kind === 'setpiece' && !id.startsWith('veh.'))
              model.traverse(node => {
                if (node instanceof Mesh) node.castShadow = false;
              });
            this.add(model);
          }
        })
        .finally(() => {
          if (this.pending.get(entity.id) === load) this.pending.delete(entity.id);
        });
      this.pending.set(entity.id, load, id);
    }
    await Promise.all(this.pending.values());
    await this.readyPassengers();
  }
  /** Scripted coaches carry story rosters rather than Vehicles passenger records. */
  private busRoster(id: number, prewarm = false): readonly number[] {
    return presentationOf(this.world).vehicle?.coachRoster?.(this.world, id, prewarm) ?? [];
  }
  private async readyPassengers(): Promise<void> {
    if (!this.shading) return;
    for (const [id, record] of this.records) {
      if (!assetView(record.model.userData.assetId as string | undefined)?.coachRoster) continue;
      for (const actorId of this.busRoster(id, true)) {
        const entity = this.world.entities.get(actorId);
        if (!entity || this.passengers.loading(actorId)) continue;
        const asset = entity.escort?.child ? 'npc.brother' : residentBody(entity, entity.appearance?.asset ?? entity.civilian?.model ?? 'npc.civilian-man-a');
        if (this.passengers.has(actorId, asset)) continue;
        this.passengers.request(actorId, asset, copy => {
          copy.name = `evac-passenger-${actorId}`;
          copy.visible = false;
        });
      }
    }
    await this.passengers.ready();
  }
  private updatePassengers(): void {
    if (this.passengersWarming) return;
    for (const copy of this.passengers.values()) copy.visible = false;
    for (const [id, record] of this.records) {
      if (!assetView(record.model.userData.assetId as string | undefined)?.coachRoster) continue;
      const rows = Math.max(6, Math.ceil(this.busRoster(id, true).length / 4));
      const hers = id === this.presentedCourierVehicle ? this.courierSeatIndex(id) : undefined;
      for (const [index, actorId] of this.busRoster(id).entries()) {
        const entity = this.world.entities.get(actorId),
          copy = this.passengers.get(actorId);
        if (!copy || !entity?.hidden || entity.health.current <= 0) continue;
        // Hers, and the one beside it for the dog.
        if (hers !== undefined && index >= hers && (index - hers) % 2 === 0) continue;
        this.seatPassenger(record.model, copy, index, rows);
        copy.express(this.world.tick / 60, speakingNpc(this.world, actorId) || bubbleSpeaker(this.world, actorId), emotionField(this.world).voices.get(actorId));
      }
    }
    // Invisible descendants still participate in three.js matrix propagation.
    // Keep disembarked passengers in the store, off the live scene graph.
    for (const copy of this.passengers.values()) if (!copy.visible && copy.parent) copy.removeFromParent();
  }
  /** The next free window seat; in a full coach the one right behind the door, whose passengers stand further back. */
  private courierSeatIndex(id: number): number | undefined {
    const roster = this.busRoster(id, true);
    return roster.includes(1) ? undefined : Math.min(20, Math.ceil(roster.length / 4) * 4);
  }
  /** The courier beside the scripted roster. */
  courierSeat() {
    const id = this.presentedCourierVehicle;
    if (id === undefined) return;
    const coach = this.records.get(id)?.model;
    if (!coach?.visible || !assetView(coach.userData.assetId)?.coachRoster) return;
    const index = this.courierSeatIndex(id);
    if (index === undefined) return;
    const seat = this.passengers.seat(1);
    this.placeSeat(coach, seat, index, 6);
    return seat;
  }
  private placeSeat(coach: Object3D, seat: Object3D, index: number, rows: number) {
    // The authored coach has six rows of four cushions at FLOOR + .5.
    // Larger carried campaign groups keep every copy inside the cabin.
    // Fill the near window first: one person aboard must already read as
    // occupied from the game's fixed south-east camera, including close zoom.
    const row = Math.floor(index / 4),
      centre = Math.floor((rows - 1) / 2);
    const seatRow = centre + (row % 2 ? Math.ceil(row / 2) : -Math.ceil(row / 2));
    const x = -4.25 + (seatRow + 0.5) * (7.37 / rows),
      z = [coachSeat.window, -coachSeat.window, coachSeat.aisle, -coachSeat.aisle][index % 4];
    const changed = seat.position.x !== x || seat.position.z !== z;
    seat.position.set(x, coachSeat.height, z);
    if (seat.parent !== coach) coach.add(seat);
    return changed;
  }
  private seatPassenger(coach: Object3D, copy: VehicleOccupant, index: number, rows: number): void {
    const seat = this.passengers.seat(copy.actorId);
    const changed = this.placeSeat(coach, seat, index, rows) || copy.parent !== coach;
    if (copy.parent !== coach) coach.add(copy);
    if (changed) copy.pose(seat, undefined, coachSeat.fit);
    copy.visible = true;
  }
  private passengersWarming = false;
  /** A QA negative capture replaces the placement pass; production always runs the store's own. */
  private placePassengers(): void {
    if (this.passengerPlacement) this.passengerPlacement();
    else this.updatePassengers();
  }
  /** Loading warm-up: seat every passenger copy that is not aboard yet (followers who board later sit off the scene
   * graph), so the loading pass builds their main and shadow graphs. Without it the first boarding in play built both
   * inside a drawn frame (a coach boarding after a checkpoint load: 383-400 ms on a cold cache). */
  prewarmPassengers(): (() => void) | undefined {
    const seated: VehicleOccupant[] = [];
    for (const [id, record] of this.records) {
      if (!assetView(record.model.userData.assetId as string | undefined)?.coachRoster) continue;
      const roster = this.busRoster(id, true),
        rows = Math.max(6, Math.ceil(roster.length / 4));
      for (const [index, actorId] of roster.entries()) {
        const copy = this.passengers.get(actorId);
        if (!copy || (copy.parent && copy.visible)) continue;
        this.seatPassenger(record.model, copy, index, rows);
        seated.push(copy);
      }
    }
    if (!seated.length) return;
    this.passengersWarming = true;
    return () => {
      if (!this.passengersWarming) return;
      this.passengersWarming = false;
      for (const copy of seated) copy.visible = false;
      this.placePassengers();
    };
  }
  /** Capture scripted actors after each fixed tick, alongside the camera history. */
  advance(): void {
    for (const [id, rec] of this.records) {
      const entity = this.world.entities.get(id);
      if (!entity) continue;
      const t = entity.transform;
      let pose = rec.pose;
      if (!pose)
        pose = rec.pose = {
          tick: this.world.tick,
          px: t.x,
          py: t.y,
          pz: t.z,
          pyaw: t.yaw,
          x: t.x,
          y: t.y,
          z: t.z,
          yaw: t.yaw,
          distance: 0,
          pdistance: 0,
          steer: 0,
        };
      else if (pose.tick !== this.world.tick) {
        // A jump (checkpoint restore, teleport) must not smear across the map.
        const jump = this.world.tick < pose.tick || Math.hypot(t.x - pose.x, t.z - pose.z) > 6;
        // Normally sampled each fixed tick; setup/restore can skip directly to a new world tick.
        const k = Math.max(1, this.world.tick - pose.tick),
          back = (from: number, to: number) => to - (to - from) / k;
        const dyaw = Math.atan2(Math.sin(t.yaw - pose.yaw), Math.cos(t.yaw - pose.yaw));
        const dx = t.x - pose.x,
          dz = t.z - pose.z;
        const travelled = jump ? 0 : Math.hypot(dx, dz) * (dx * Math.cos(t.yaw) - dz * Math.sin(t.yaw) < 0 ? -1 : 1);
        const distance = pose.distance + travelled;
        pose.steer = Math.abs(travelled) > 0.01 ? Math.max(-0.5, Math.min(0.5, Math.atan((5.35 * dyaw) / travelled))) : 0;
        pose.pdistance = jump ? distance : back(pose.distance, distance);
        pose.distance = distance;
        Object.assign(pose, {
          tick: this.world.tick,
          px: jump ? t.x : back(pose.x, t.x),
          py: jump ? t.y : back(pose.y, t.y),
          pz: jump ? t.z : back(pose.z, t.z),
          pyaw: jump ? t.yaw : t.yaw - dyaw / k,
          x: t.x,
          y: t.y,
          z: t.z,
          yaw: t.yaw,
        });
      }
    }
  }
  private readonly occlusion = new SubjectOcclusion();
  /** Compile the cutaway variant behind loading; restore each actor's current state. */
  prewarmReveal(at?: Vector3, enabled = true): () => void {
    const saved = new Map<PaletteMaterial, Parameters<PaletteMaterial['seeThrough']>[0]>();
    const positions: [Object3D, Vector3, boolean][] = [];
    const records = new Set([
      ...this.records.values(),
      ...this.futureVehicles,
      ...[...this.vehicleVariants.values()].flatMap(variants => [...variants.values()]),
    ]);
    for (const record of records) {
      if (at) {
        positions.push([record.model, record.model.position.clone(), record.model.visible]);
        record.model.position.copy(this.worldToLocal(at.clone()));
        record.model.visible = true;
      }
      for (const material of record.reveal) {
        if (!saved.has(material)) {
          saved.set(material, material.userData.seeThrough ?? false);
          material.seeThrough(enabled && record.model.userData.assetId?.startsWith('veh.') ? 'hull' : enabled);
        }
      }
    }
    return () => {
      for (const [material, previous] of saved) material.seeThrough(previous);
      for (const [model, position, visible] of positions) {
        model.position.copy(position);
        model.visible = visible;
        model.updateMatrixWorld(true);
      }
    };
  }
  /** Scripted convoy vehicles and props use the same camera segments as physical cars. */
  courierOccluded = false;
  updateReveal(subject?: Box3, courier?: Box3, cutHulls?: Set<number>): void {
    this.courierOccluded = false;
    if (subject && this.view) this.occlusion.setSubject(this.view.camera.position, subject, this.view.heroLevel);
    this.occlusion.setCore(courier);
    const ridden = this.playerVehicle();
    const onFoot = !this.world.entities.get(1)?.hidden;
    for (const [id, rec] of this.records) {
      if (!rec.reveal.length) continue;
      rec.model.updateWorldMatrix(true, false);
      const enabled = !!subject && !!this.view && id !== ridden && this.occlusion.blockedBy(rec.bounds, rec.model.matrixWorld);
      const vehicle = rec.model.userData.assetId?.startsWith('veh.');
      // On foot, a vehicle hull is never cut (the disc read as a hole in the truck). While it hides her own
      // chest or head she draws in the near-camera slice with the gold contour instead (GameView courierForeground).
      const hidesHer = enabled && onFoot && !!vehicle && this.occlusion.coreBlockedBy(rec.bounds, rec.model.matrixWorld);
      if (hidesHer) this.courierOccluded = true;
      const open = enabled && !(onFoot && vehicle);
      if (open) cutHulls?.add(id);
      for (const material of rec.reveal) material.seeThrough(open ? (vehicle ? 'hull' : true) : false);
    }
  }
  update(alpha = 1): void {
    this.advance();
    void this.ready();
    const courier = this.world.entities.get(1),
      player0 = courier?.transform,
      death = courier?.survivor?.diedAt;
    if (player0 && death != null) {
      const radius = Math.max(0, Math.min(1, (this.world.tick - death + alpha) / 30));
      this.fall.value.set(player0.x, player0.y - 0.59, player0.z, radius);
    } else this.fall.value.w = 0;
    for (const [id, rec] of this.records) {
      const model = rec.model,
        entity = this.world.entities.get(id);
      if (!entity || model.userData.assetId !== this.assetFor(entity)) {
        this.drop(id);
        continue;
      }
      const flat = entity.kind === 'obstacle',
        pose = rec.pose!;
      const a = Math.max(0, Math.min(1, alpha));
      const y = pose.py + (pose.y - pose.py) * a;
      model.position.set(
        pose.px + (pose.x - pose.px) * a,
        assetView(entity.archetype)?.wideCrossing ? y : flat ? Math.max(0, y - 0.5) : Math.max(0, y - 0.7),
        pose.pz + (pose.z - pose.pz) * a,
      );
      model.rotation.y = pose.pyaw + Math.atan2(Math.sin(pose.yaw - pose.pyaw), Math.cos(pose.yaw - pose.pyaw)) * a;
      model.visible = !entity.hidden && (entity.kind !== 'obstacle' || entity.health.current > 0);
      // Phone tier: scripted set pieces (convoy, tank, glass) beyond the light/camera reach are not drawn at all.
      if (this.low && entity.kind === 'setpiece' && model.visible) {
        const t = this.view?.cameraTarget ?? player0;
        if (t && Math.hypot(entity.transform.x - t.x, entity.transform.z - t.z) > lowSetPieceRange) model.visible = false;
      }
      const distance = pose.pdistance + (pose.distance - pose.pdistance) * a;
      for (const wheel of rec.wheels) {
        wheel.node.rotation.z = wheel.spin - distance / wheel.radius;
        wheel.node.rotation.y = wheel.steer + (wheel.front ? pose.steer : 0);
      }
      rec.leaves?.pose(this.world, id, a, this.doors);
      if (rec.mainRotor) rec.mainRotor.rotation.y = this.world.tick * 0.62;
      if (rec.tailRotor) rec.tailRotor.rotation.z = this.world.tick * 0.83;
      model.rotation.z = entity.health.current > 0 ? 0 : Math.PI / 2;
    }
    const player = this.world.entities.get(1);
    this.placePassengers();
    if (this.companion && player) {
      const yaw = player.transform.yaw;
      this.companion.position.set(
        player.transform.x - Math.cos(yaw) * 1.1 + Math.sin(yaw) * 0.7,
        Math.max(0, player.transform.y - 0.7),
        player.transform.z + Math.sin(yaw) * 1.1 + Math.cos(yaw) * 0.7,
      );
      this.companion.rotation.y = yaw;
      this.companion.visible = !player.hidden;
    }
  }
  /** The level may present a passenger vehicle independently of the simulated passenger relation. */
  presentedCourierVehicle: number | undefined;
  /** Use the passenger vehicle even when another convoy vehicle is closer to the rider. */
  private playerVehicle(): number | undefined {
    const passengerOf = this.world.entities.get(1)?.passengerOf;
    if (passengerOf !== undefined && this.records.has(passengerOf)) return passengerOf;
    return this.presentedCourierVehicle;
  }
  probeVisibility(courier: boolean, environment: boolean): void {
    const ridden = this.playerVehicle();
    for (const [id, record] of this.records)
      if (this.world.entities.get(id)?.hidden !== true) record.model.visible &&= !(id === ridden ? courier : environment);
  }
  playerBounds(out: Box3): boolean {
    const id = this.playerVehicle(),
      record = id === undefined ? undefined : this.records.get(id);
    if (!record) return false;
    out.setFromObject(record.model);
    // The coach bounds reach a metre below the tyres, even when empty.
    // Stop the silhouette cut at the drawn chassis datum so the road stays solid.
    if (assetView(record.model.userData.assetId)?.coachRoster) out.min.y = Math.max(out.min.y, record.model.matrixWorld.elements[13]);
    return !out.isEmpty();
  }
  getState() {
    return {
      companion: this.companion?.userData.placeholder ? 'placeholder' : 'glb',
      actors: [...this.records].map(([id, { model, lod, wheels }]) => ({
        id,
        lod,
        position: model.position.toArray(),
        yaw: model.rotation.y,
        passengers: [...this.passengers.values()].filter(copy => copy.parent === model && copy.visible).map(copy => copy.actorId),
        wheels: wheels.map(w => ({ name: w.node.name, spin: w.node.rotation.z, steer: w.node.rotation.y })),
        source: model.userData.placeholder ? 'placeholder' : 'glb',
      })),
      placeholders: this.logs,
    };
  }
  dispose(): void {
    this.disposed = true;
    this.clear();
    this.records.clear();
    this.vehicleVariants.clear();
    this.futureVehicles.length = 0;
    this.preparedVehicleCopies.clear();
    this.passengers.dispose();
    for (const geometry of this.geometries) geometry.dispose();
    for (const material of this.materials) material.dispose();
    this.geometries.clear();
    this.materials.clear();
    this.materialGraphs.clear();
    this.prototypes.clear();
    void this.registry.dispose();
  }
}
