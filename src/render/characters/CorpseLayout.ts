import { defaultCorpseSearch, type CorpseSearchProfile } from './corpseSearchProfile';
import { SpatialHash } from '../../sim/spatial/SpatialHash';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { EntitySnapshot } from '../../sim/world/types';
import { staticCollision } from '../../content/assets/staticCollision';
import type { Aabb } from '../../content/districts/types';
import { EntityCache } from '../EntityCache';
import { infectedTraits } from '../../data/infected';

export const corpsePoses = ['death-back', 'death-side', 'death-crumple'] as const;
export const corpsePose = (id: number, supine?: boolean) =>
  supine !== undefined ? (supine ? 'death-back' : 'death-crumple') : corpsePoses[Math.abs(Math.imul(id ^ (id >>> 16), 0x45d9f3b)) % corpsePoses.length];
export const corpseYaw = (id: number) => (id * 2.399963229728653) % (Math.PI * 2);
interface RestingPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
  sourceX: number;
  sourceZ: number;
  deadAt: number;
  ax: number;
  az: number;
  bx: number;
  bz: number;
  radius: number;
  height: number;
  body: EntitySnapshot;
  prone?: number;
}
type DeferredPose = EntitySnapshot['transform'] & { body: EntitySnapshot; deadAt: number; prone?: number };
interface VehicleFootprint {
  x: number;
  z: number;
  c: number;
  s: number;
  sx: number;
  sz: number;
  floor: number;
  boxes: readonly Aabb[];
}
const layouts = new WeakMap<SimWorld, CorpseLayout>();
/** Native and pedestrian-look bodies share one layout, without movement colliders. */
export function corpseLayout(world: SimWorld): CorpseLayout {
  let layout = layouts.get(world);
  if (!layout) {
    layout = new CorpseLayout(world);
    layouts.set(world, layout);
  }
  return layout;
}
/** Centre of the visible fallen figure while its fire-death heap forms. */
export function ashPosition(e: EntitySnapshot): { x: number; z: number } {
  const ash = e.ashDeath;
  // Legacy saves lack an anchor; use their retained transform without re-running
  // corpse placement, whose neighbours and vehicle footprints can change.
  const x = ash?.x ?? e.transform.x,
    z = ash?.z ?? e.transform.z,
    yaw = ash?.yaw ?? e.transform.yaw;
  const reach = infectedTraits(e.archetype)?.view?.corpseReachM ?? 0.6;
  return { x: x - Math.cos(yaw) * reach, z: z + Math.sin(yaw) * reach };
}
const pointDistanceSquared = (x: number, z: number, ax: number, az: number, bx: number, bz: number) => {
  const dx = bx - ax,
    dz = bz - az,
    t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)));
  return (x - ax - t * dx) ** 2 + (z - az - t * dz) ** 2;
};
const cross = (x: number, z: number, u: number, v: number) => x * v - z * u;
function segmentDistanceSquared(ax: number, az: number, bx: number, bz: number, p: RestingPose): number {
  const d = cross(bx - ax, bz - az, p.bx - p.ax, p.bz - p.az);
  if (Math.abs(d) > 1e-8) {
    const t = cross(p.ax - ax, p.az - az, p.bx - p.ax, p.bz - p.az) / d;
    const u = cross(p.ax - ax, p.az - az, bx - ax, bz - az) / d;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1) return 0;
  }
  return Math.min(
    pointDistanceSquared(ax, az, p.ax, p.az, p.bx, p.bz),
    pointDistanceSquared(bx, bz, p.ax, p.az, p.bx, p.bz),
    pointDistanceSquared(p.ax, p.az, ax, az, bx, bz),
    pointDistanceSquared(p.bx, p.bz, ax, az, bx, bz),
  );
}
const yawDistance = (a: number, b: number) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
const supportOffsets = [0, 0, 1, 0, -1, 0, 0, 1, 0, -1];
interface SearchState {
  e: EntitySnapshot;
  player: EntitySnapshot['transform'] | undefined;
  nav: NonNullable<SimWorld['systems']['infected']>['nav'] | undefined;
  support: SimWorld['systems']['districts'];
  startsOnVehicle: boolean;
  feet: number;
  direction: number;
  length: number;
  radius: number;
  height: number;
  pose: RestingPose;
  numeric: Float64Array;
  ownPose: string;
  vehicleClear(x: number, z: number, padding?: number): boolean;
  neighbors: (RestingPose | undefined)[];
  layers: (RestingPose | undefined)[];
  spatial: SpatialHash;
  query: { x: number; z: number; r: number };
  ids: number[];
  swept: { x: number; z: number };
  collectNeighbor(id: number): void;
  rootX: number;
  rootZ: number;
  rootClear: boolean;
  rootFloor: number;
  queriedX: number;
  queriedZ: number;
  neighborCount: number;
  rootChecked: boolean;
  bestY: number;
}
/** Route admission is needed only for a footprint that could win. */
function reachableRoot(state: SearchState): boolean {
  if (state.rootChecked) return state.rootClear;
  state.rootChecked = true;
  const { e, nav, startsOnVehicle, swept, rootX: x, rootZ: z } = state;
  if (nav && !startsOnVehicle) {
    swept.x = e.transform.x;
    swept.z = e.transform.z;
    nav.move(swept, x - swept.x, z - swept.z, Math.min(0.3, e.combat?.radius ?? 0.3));
    const errorX = Math.abs(swept.x - x),
      errorZ = Math.abs(swept.z - z);
    state.rootClear = (errorX <= 0.005 && errorZ <= 0.005) || (errorX <= 0.01 && errorZ <= 0.01 && Math.hypot(errorX, errorZ) <= 0.01);
  }
  return state.rootClear;
}
/** One shared evaluator keeps dense searches on the same optimized numeric path. */
function evaluateCandidate(state: SearchState, x: number, z: number, yaw: number, supported = true): RestingPose | undefined {
  const { player, nav, support, feet, direction, length, radius, height, pose, numeric, ownPose, vehicleClear, neighbors, layers } = state;
  if (x !== state.rootX || z !== state.rootZ) {
    state.rootX = x;
    state.rootZ = z;
    state.rootClear = vehicleClear(x, z);
    state.rootChecked = false;
    state.rootFloor = NaN;
  }
  if (!state.rootClear) return;
  // Until a winner exists, retain the legacy last-rejected footprint for its
  // fallback. Once one exists, defer the sweep until the height can improve it.
  if (state.bestY === Infinity && !reachableRoot(state)) return;
  const dx = -Math.cos(yaw) * direction,
    dz = Math.sin(yaw) * direction;
  const ax = x - dx * 0.15,
    az = z - dz * 0.15;
  const bx = x + dx * length,
    bz = z + dz * length;
  numeric[0] = x;
  numeric[1] = z;
  numeric[2] = yaw;
  numeric[3] = ax;
  numeric[4] = az;
  numeric[5] = bx;
  numeric[6] = bz;
  if (!vehicleClear(ax, az, radius) || !vehicleClear(bx, bz, radius)) return;
  if (player && !(pointDistanceSquared(player.x, player.z, ax, az, bx, bz) >= 0.95 ** 2)) return;
  if (Number.isNaN(state.rootFloor)) state.rootFloor = support?.supportBelow(x, z, feet) ?? feet;
  let y = state.rootFloor;
  numeric[7] = y;
  if (x !== state.queriedX || z !== state.queriedZ) {
    state.query.x = state.queriedX = x;
    state.query.z = state.queriedZ = z;
    state.neighborCount = 0;
    state.spatial.query(state.query, state.ids, false, state.collectNeighbor);
  }
  const minX = Math.min(ax, bx),
    maxX = Math.max(ax, bx),
    minZ = Math.min(az, bz),
    maxZ = Math.max(az, bz);
  let layerCount = 0;
  for (let n = 0; n < state.neighborCount; n++) {
    const other = neighbors[n]!;
    // A separated capsule AABB cannot overlap. Keep a small margin so this
    // only skips definite misses; surviving pairs use the exact old distance.
    const reach = radius + other.radius + 1e-6;
    if (
      maxX < Math.min(other.ax, other.bx) - reach ||
      minX > Math.max(other.ax, other.bx) + reach ||
      maxZ < Math.min(other.az, other.bz) - reach ||
      minZ > Math.max(other.az, other.bz) + reach
    )
      continue;
    if (segmentDistanceSquared(ax, az, bx, bz, other) >= (radius + other.radius) ** 2) continue;
    // The flock can leave more than twenty small bodies in one pond. These
    // must find separate ground footprints; layering them turns the pile into
    // the tall column seen after aerial deaths.
    if (infectedTraits(state.e.archetype)?.view?.aerial) return;
    if (corpsePose(other.body.id) === ownPose && yawDistance(yaw, other.yaw) < 0.2) return;
    // Stable insertion into the used prefix retains the old height sort
    // and bucket tie order without resizing the scratch backing store.
    let at = layerCount++;
    while (at > 0 && layers[at - 1]!.y > other.y) {
      layers[at] = layers[at - 1];
      at--;
    }
    layers[at] = other;
  }
  // Fill the lowest free layer. Always going above the highest neighbour
  // made a chain of touching feet climb into an artificial body tower.
  for (let i = 0; i < layerCount; i++) {
    const other = layers[i]!;
    if (y + height > other.y + 0.001 && y < other.y + other.height - 0.001) y = other.y + other.height;
  }
  // Navigation and support samples cannot rescue a footprint that is already
  // higher than the current winner. Dense heaps reject those before sweeping.
  if (state.bestY !== Infinity && y > feet + 0.05 && !(y < state.bestY - 0.001)) return;
  if (!reachableRoot(state)) return;
  for (let sample = 0; sample < 3; sample++) {
    const t = sample * 0.5;
    const px = ax + (bx - ax) * t,
      pz = az + (bz - az) * t;
    if (supported && !nav?.clear(px, pz, radius)) return;
    // A flat corpse needs one supporting surface across its width, rather
    // than merely a walkable root. The old 30 cm step allowance let torsos
    // disappear into kerbs/planter edges while the raised legs remained visible.
    if (support)
      for (let i = 0; i < supportOffsets.length; i += 2) {
        if (
          Math.abs(support.supportBelow(px + radius * supportOffsets[i], pz + radius * supportOffsets[i + 1], feet) - state.rootFloor) >
          0.05
        )
          return;
      }
  }
  pose.x = x;
  pose.z = z;
  pose.yaw = yaw;
  pose.ax = ax;
  pose.az = az;
  pose.bx = bx;
  pose.bz = bz;
  pose.y = y;
  // Reuse search scratch; only the winning pose needs an owned record.
  return pose;
}
export class CorpseLayout {
  private searchProfile: CorpseSearchProfile | undefined;
  /** Restore epoch for the per-id caches below (EntityCache). */
  private readonly epoch = (): number => this.world.entities.restoreEpoch;
  readonly bodies = new EntityCache<RestingPose>(this.epoch, (_, id) => this.spatial.delete(id));
  private readonly spatial = new SpatialHash();
  private readonly neighbors: number[] = [];
  private readonly query = { x: 0, z: 0, r: 5 };
  private readonly supportIds: number[] = [];
  private readonly supportQuery = { x: 0, z: 0, r: 5 };
  // place() can run for hundreds of newly settled bodies in one view update.
  // Keep its broad-phase scratch storage on the layout instead of allocating
  // several arrays (and one hull wrapper per vehicle) for every corpse.
  private readonly hulls: VehicleFootprint[] = [];
  private readonly nearbyHulls: VehicleFootprint[] = [];
  private readonly hullScratch: VehicleFootprint[] = [];
  private readonly carFootprints = new WeakMap<object, VehicleFootprint>();
  private readonly neighborPoses: (RestingPose | undefined)[] = [];
  private readonly layerPoses: (RestingPose | undefined)[] = [];
  private readonly bestScratch = {} as RestingPose;
  private readonly swept = { x: 0, z: 0 };
  private readonly candidateNumbers = new Float64Array(8);
  private readonly deferred = new EntityCache<DeferredPose>(this.epoch);
  private remainingMs = Infinity;
  private searchDeadline = Infinity;
  private search:
    | {
        body: EntitySnapshot;
        deadAt: number;
        prone?: number;
        x: number;
        z: number;
        iterator: Generator<void, RestingPose | EntitySnapshot['transform']>;
      }
    | undefined;
  private revision = -1;
  private readonly scriptedVehicles: EntitySnapshot[] = [];
  private vehicleDistrict: SimWorld['systems']['districts'] | undefined;
  private readonly parkedVehicles: VehicleFootprint[] = [];
  constructor(private readonly world: SimWorld) {}
  /** Change the ground search distances and re-evaluate existing resting positions. */
  configureGroundSearch(profile?: CorpseSearchProfile): void {
    this.searchProfile = profile;
    this.search = undefined;
    for (const [id, pose] of this.bodies) this.deferred.set(id, pose);
    this.bodies.clear();
    this.spatial.reset();
    this.neighborPoses.fill(undefined);
    this.layerPoses.fill(undefined);
  }
  /** Keep a landing wave or cure reflow out of one render update. A search
   * yields between candidate roots; deferred bodies retain their last pose. */
  beginFrame(budgetMs = 2): void {
    this.remainingMs = budgetMs;
    // A flying corpse is no longer a resting surface, including when culled.
    for (const [id, pose] of this.bodies) if (pose.body.corpseThrown && pose.body.corpseBlast) this.removePose(id);
    const active = this.search,
      body = active?.body;
    if (
      active &&
      body &&
      (this.world.entities.get(body.id) !== body ||
        body.health.current > 0 ||
        body.hidden ||
        body.transform.x !== active.x ||
        body.transform.z !== active.z ||
        (body.corpseThrown && body.corpseBlast))
    )
      this.search = undefined;
  }
  /** Only the layer resting on this footprint needs a new pose; its movement
   * invalidates the next layer through the ordinary budgeted settling path. */
  private invalidateSupport(pose: RestingPose): void {
    this.supportQuery.x = pose.x;
    this.supportQuery.z = pose.z;
    for (const id of this.spatial.query(this.supportQuery, this.supportIds, false)) {
      const above = this.bodies.get(id)!;
      if (id === pose.body.id || Math.abs(above.y - pose.y - pose.height) > 0.002) continue;
      if (segmentDistanceSquared(pose.ax, pose.az, pose.bx, pose.bz, above) < (pose.radius + above.radius) ** 2) {
        this.deferred.set(id, above);
        if (this.search?.body === above.body) this.search = undefined;
      }
    }
  }
  private removePose(id: number): void {
    const pose = this.bodies.get(id);
    if (!pose) return;
    this.invalidateSupport(pose);
    this.bodies.delete(id);
    this.spatial.delete(id);
  }
  /** Explicit asset/screenshot readiness also waits for presentation settling. */
  settleAll(): void {
    const remaining = this.remainingMs;
    this.remainingMs = Infinity;
    try {
      while (this.deferred.size) {
        const p = this.search ?? this.deferred.values().next().value!;
        this.place(p.body, p.deadAt, p.prone);
      }
    } finally {
      this.remainingMs = remaining;
    }
  }
  audit() {
    const bodies = [...this.bodies.values()],
      player = this.world.entities.get(1)?.transform;
    let sunkPairs = 0,
      heapPairs = 0,
      repeatedPairs = 0;
    for (let i = 0; i < bodies.length; i++)
      for (let j = i + 1; j < bodies.length; j++) {
        const a = bodies[i],
          b = bodies[j];
        if (segmentDistanceSquared(a.ax, a.az, a.bx, a.bz, b) >= (a.radius + b.radius - 0.001) ** 2) continue;
        heapPairs++;
        const lower = a.y <= b.y ? a : b,
          upper = lower === a ? b : a;
        if (upper.y < lower.y + lower.height - 0.001) sunkPairs++;
        if (corpsePose(a.body.id) === corpsePose(b.body.id) && yawDistance(a.yaw, b.yaw) < 0.2) repeatedPairs++;
      }
    return {
      count: bodies.length,
      sunkPairs,
      heapPairs,
      repeatedPairs,
      maxDisplacementM: Math.max(0, ...bodies.map(p => Math.hypot(p.x - p.sourceX, p.z - p.sourceZ))),
      maxLiftM: Math.max(0, ...bodies.map(p => p.y - (p.body.transform.y - 0.7))),
      courierClear: !player || bodies.every(p => pointDistanceSquared(player.x, player.z, p.ax, p.az, p.bx, p.bz) >= 0.949 ** 2),
    };
  }
  place(e: EntitySnapshot, deadAt = e.infected?.deadAt ?? 0, prone?: number): RestingPose | EntitySnapshot['transform'] {
    // A run-over leaves the body where it went under the wheels. The usual
    // clear-ground search deliberately moves corpses away from vehicle hulls.
    if (e.squashed && !e.corpseBlast) {
      this.removePose(e.id);
      this.deferred.delete(e.id);
      return { ...e.transform, y: e.transform.y - 0.7 };
    }
    if (this.revision !== this.world.entities.revision) {
      for (const [id, pose] of this.bodies)
        if (this.world.entities.get(id) !== pose.body || pose.body.health.current > 0 || pose.body.hidden) this.removePose(id);
      for (const [id, pose] of this.deferred)
        if (this.world.entities.get(id) !== pose.body || pose.body.health.current > 0 || pose.body.hidden) this.deferred.delete(id);
      this.revision = this.world.entities.revision;
      this.scriptedVehicles.length = 0;
      for (const entity of this.world.entities.iterate())
        if ((entity.kind === 'setpiece' || entity.traffic) && entity.archetype.startsWith('veh.') && staticCollision[entity.archetype])
          this.scriptedVehicles.push(entity);
    }
    // A blast owns its whole flight, including the last 15 cm above the floor.
    // Searching a ground heap there snapped airborne bodies up into the pile
    // and repeated that search for every moving victim on successive frames.
    // The simulation clears corpseBlast on landing; settle exactly once then.
    if ((e.corpseThrown && e.corpseBlast) || (e.body?.lying && !e.corpseThrown)) {
      if (this.search?.body === e) this.search = undefined;
      this.removePose(e.id);
      this.deferred.delete(e.id);
      return { ...e.transform, y: e.transform.y - 0.7 };
    }
    const player = this.world.entities.get(1)?.transform,
      previous = this.bodies.get(e.id);
    if (this.search?.body === e && (this.search.deadAt !== deadAt || this.search.x !== e.transform.x || this.search.z !== e.transform.z))
      this.search = undefined;
    if (
      previous?.deadAt === deadAt &&
      previous.sourceX === e.transform.x &&
      previous.sourceZ === e.transform.z &&
      !this.deferred.has(e.id) &&
      (!player || pointDistanceSquared(player.x, player.z, previous.ax, previous.az, previous.bx, previous.bz) >= 0.95 ** 2)
    ) {
      if (this.search?.body === e) this.search = undefined;
      this.deferred.delete(e.id);
      return previous;
    }
    if (this.remainingMs <= 0 || (this.search && this.search.body !== e)) return this.defer(e, deadAt, prone, previous);
    const start = performance.now();
    this.searchDeadline = start + this.remainingMs;
    this.search ??= { body: e, deadAt, prone, x: e.transform.x, z: e.transform.z, iterator: this.settle(e, deadAt, prone) };
    try {
      const result = this.search.iterator.next();
      if (result.done) {
        this.search = undefined;
        this.deferred.delete(e.id);
        if (!('ax' in result.value)) this.removePose(e.id);
        return result.value;
      }
      return this.defer(e, deadAt, prone, previous);
    } finally {
      this.remainingMs -= performance.now() - start;
    }
  }
  private defer(e: EntitySnapshot, deadAt: number, prone: number | undefined, previous: RestingPose | undefined): DeferredPose {
    let pending = this.deferred.get(e.id);
    if (!pending || pending.body !== e || pending.deadAt !== deadAt) {
      pending = {
        ...(previous ?? e.transform),
        y: previous?.y ?? e.transform.y - 0.7,
        yaw: previous?.yaw ?? e.transform.yaw + corpseYaw(e.id),
        body: e,
        deadAt,
        prone,
      };
      this.deferred.set(e.id, pending);
    }
    return pending;
  }
  private *settle(
    e: EntitySnapshot,
    deadAt: number,
    prone: number | undefined,
  ): Generator<void, RestingPose | EntitySnapshot['transform']> {
    const player = this.world.entities.get(1)?.transform;
    let feet = e.transform.y - 0.7;
    const support = this.world.systems.districts,
      nav = this.world.systems.infected?.nav;
    // Flamingos die at their current flight height. Their frozen corpse pose
    // is a ground presentation, so use the surface below that point as the
    // search origin instead of carrying the aerial height into corpse layout.
    if (infectedTraits(e.archetype)?.view?.aerial) feet = support?.supportBelow(e.transform.x, e.transform.z, feet) ?? 0;
    this.refreshParkedVehicles(support);
    this.collectHulls();
    this.collectNearbyHulls(e, prone);
    const nearbyHulls = this.nearbyHulls,
      sourceFeet = feet;
    const vehicleFloor = (x: number, z: number, padding = 0.65): number | undefined => {
      for (const h of nearbyHulls) {
        if (h.floor > sourceFeet + 0.6) continue;
        const dx = x - h.x,
          dz = z - h.z,
          along = (dx * h.c - dz * h.s) / h.sx,
          across = (dx * h.s + dz * h.c) / h.sz;
        for (const b of h.boxes)
          if (
            along > b.min[0] - padding / Math.abs(h.sx) &&
            along < b.max[0] + padding / Math.abs(h.sx) &&
            across > b.min[2] - padding / Math.abs(h.sz) &&
            across < b.max[2] + padding / Math.abs(h.sz)
          )
            return h.floor;
      }
      return undefined;
    };
    const vehicleClear = (x: number, z: number, padding = 0.65) => vehicleFloor(x, z, padding) === undefined;
    const floor = vehicleFloor(e.transform.x, e.transform.z, 0),
      startsOnVehicle = floor !== undefined;
    if (startsOnVehicle) feet = support?.supportBelow(e.transform.x, e.transform.z, floor) ?? floor;
    if (e.corpseThrown && !startsOnVehicle && feet > (support?.supportBelow(e.transform.x, e.transform.z, feet) ?? 0) + 0.15)
      return { ...e.transform, y: feet };
    const initialYaw = e.transform.yaw + corpseYaw(e.id),
      direction = prone === undefined ? 1 : -1;
    const state = this.searchState(e, deadAt, prone, player, nav, support, startsOnVehicle, feet, initialYaw, direction, vehicleClear);
    const found = yield* this.ringSearch(state, initialYaw);
    const best = yield* this.fallbackPose(state, initialYaw, found);
    // Retain one stable result for this body; candidate exploration above
    // reuses bestScratch instead of allocating on every improving root.
    const placed = { ...best };
    const previous = this.bodies.get(e.id);
    if (previous && (previous.x !== placed.x || previous.y !== placed.y || previous.z !== placed.z || previous.yaw !== placed.yaw))
      this.invalidateSupport(previous);
    this.deferred.delete(e.id);
    this.bodies.set(e.id, placed);
    this.spatial.set(e.id, placed.x, placed.z);
    return placed;
  }
  /** Parked district vehicles (static collision hulls), rebuilt when the district world changes. */
  private refreshParkedVehicles(support: SimWorld['systems']['districts']): void {
    this.vehicleDistrict = support;
    this.parkedVehicles.length = 0;
    this.neighborPoses.fill(undefined);
    this.layerPoses.fill(undefined);
    for (const district of support?.districts ?? [])
      for (const p of district.decay.placements) {
        const shape = p.assetId.startsWith('veh.') && staticCollision[p.assetId];
        if (!shape) continue;
        this.parkedVehicles.push({
          x: p.position[0] + district.origin[0],
          z: p.position[2] + district.origin[1],
          c: Math.cos(p.yaw),
          s: Math.sin(p.yaw),
          sx: p.scale[0] || 1,
          sz: p.scale[2] || 1,
          floor: p.position[1],
          boxes: shape.boxes,
        });
      }
  }
  /** Parked, scripted and driven vehicle footprints, in that order. */
  private collectHulls(): void {
    const hulls = this.hulls;
    hulls.length = 0;
    for (const parked of this.parkedVehicles) hulls.push(parked);
    let dynamicIndex = 0;
    const dynamicHull = (): VehicleFootprint => {
      let hull = this.hullScratch[dynamicIndex];
      if (!hull) this.hullScratch[dynamicIndex] = hull = { x: 0, z: 0, c: 1, s: 0, sx: 1, sz: 1, floor: 0, boxes: [] };
      dynamicIndex++;
      return hull;
    };
    for (const entity of this.scriptedVehicles)
      if (!entity.hidden) {
        const p = entity.transform;
        const hull = dynamicHull();
        hull.x = p.x;
        hull.z = p.z;
        hull.c = Math.cos(p.yaw);
        hull.s = Math.sin(p.yaw);
        hull.sx = hull.sz = 1;
        hull.floor = p.y - (entity.traffic ? 0.5 : 0.7);
        hull.boxes = staticCollision[entity.archetype].boxes;
        hulls.push(hull);
      }
    for (const car of this.world.systems.vehicles?.cars.values() ?? []) {
      const p = car.entity.transform,
        def = car.physics.def;
      let hull = this.carFootprints.get(car);
      if (!hull) {
        hull = {
          x: 0,
          z: 0,
          c: 1,
          s: 0,
          sx: 1,
          sz: 1,
          floor: 0,
          boxes: [{ min: [-def.length / 2, 0, -def.width / 2], max: [def.length / 2, 0, def.width / 2] }],
        };
        this.carFootprints.set(car, hull);
      }
      hull.x = p.x;
      hull.z = p.z;
      hull.c = Math.cos(p.yaw);
      hull.s = Math.sin(p.yaw);
      hull.sx = hull.sz = 1;
      hull.floor = p.y - 0.7;
      hulls.push(hull);
    }
  }
  // A search moves the root at most 6 m; include the whole body and its
  // largest padding too. Test distant hulls once, instead of scanning every
  // parked car in all seven regions for every sampled foot/end point.
  // Preserve hull order: overlapping vehicles retain the same support floor.
  private collectNearbyHulls(e: EntitySnapshot, prone: number | undefined): void {
    const hulls = this.hulls;
    const reach = 6 + Math.max(0.15, prone ?? 1.25) + 0.8 + 1e-6;
    const nearbyHulls = this.nearbyHulls;
    nearbyHulls.length = 0;
    for (const h of hulls) {
      const dx = e.transform.x - h.x,
        dz = e.transform.z - h.z;
      const along = dx * h.c - dz * h.s,
        across = dx * h.s + dz * h.c;
      for (const b of h.boxes)
        if (
          along >= Math.min(b.min[0] * h.sx, b.max[0] * h.sx) - reach &&
          along <= Math.max(b.min[0] * h.sx, b.max[0] * h.sx) + reach &&
          across >= Math.min(b.min[2] * h.sz, b.max[2] * h.sz) - reach &&
          across <= Math.max(b.min[2] * h.sz, b.max[2] * h.sz) + reach
        ) {
          nearbyHulls.push(h);
          break;
        }
    }
  }
  private searchState(
    e: EntitySnapshot,
    deadAt: number,
    prone: number | undefined,
    player: EntitySnapshot['transform'] | undefined,
    nav: SearchState['nav'],
    support: SimWorld['systems']['districts'],
    startsOnVehicle: boolean,
    feet: number,
    initialYaw: number,
    direction: number,
    vehicleClear: SearchState['vehicleClear'],
  ): SearchState {
    // The fallen zebra extends laterally well beyond the humanoid strip:
    // its head reached through the paddock bars while the .6 m samples
    // were still clear. Reserve its full measured silhouette around the root.
    const length = prone ?? 1.25,
      radius = infectedTraits(e.archetype)?.view?.corpseRadiusM ?? (prone === undefined ? 0.6 : 0.8),
      height = prone === undefined ? 0.22 : 0.32;
    const pose: RestingPose = {
      x: e.transform.x,
      y: feet,
      z: e.transform.z,
      yaw: initialYaw,
      sourceX: e.transform.x,
      sourceZ: e.transform.z,
      deadAt,
      ax: 0,
      az: 0,
      bx: 0,
      bz: 0,
      radius,
      height,
      body: e,
      prone,
    };
    // Rejected candidates keep numeric scratch unboxed. Publishing every
    // sampled coordinate into a spread/copied pose record caused heavy GC.
    const numeric = this.candidateNumbers;
    numeric[0] = pose.x;
    numeric[1] = pose.z;
    numeric[2] = pose.yaw;
    numeric[3] = pose.ax;
    numeric[4] = pose.az;
    numeric[5] = pose.bx;
    numeric[6] = pose.bz;
    numeric[7] = pose.y;
    // The four orientations at one root share the same spatial query. The
    // layout cannot change during this synchronous search; preserve bucket order.
    const neighbors = this.neighborPoses,
      layers = this.layerPoses;
    // Clearing an array's length to zero also discards its V8 backing store.
    // Thousands of dense-pile roots must reuse capacity, not just the array
    // objects. The visitor avoids a second growing/truncated ID buffer.
    const ownPose = corpsePose(e.id);
    // The four orientations at one root share its hull, sweep and support.
    // Dense piles search hundreds of roots; repeating these queries per yaw
    // made the zoo's settling waves block the view update.
    const state: SearchState = {
      e,
      player,
      nav,
      support,
      startsOnVehicle,
      feet,
      direction,
      length,
      radius,
      height,
      pose,
      numeric,
      ownPose,
      vehicleClear,
      neighbors,
      layers,
      spatial: this.spatial,
      query: this.query,
      ids: this.neighbors,
      swept: this.swept,
      rootX: NaN,
      rootZ: NaN,
      rootClear: false,
      rootFloor: feet,
      queriedX: NaN,
      queriedZ: NaN,
      neighborCount: 0,
      rootChecked: false,
      bestY: Infinity,
      collectNeighbor: id => {
        if (id !== e.id) neighbors[state.neighborCount++] = this.bodies.get(id)!;
      },
    };
    return state;
  }
  /** Ring search around the death position for the lowest clear footprint (yields when the frame budget runs out). */
  private *ringSearch(state: SearchState, initialYaw: number): Generator<void, RestingPose | undefined> {
    const { e, feet, player, numeric, startsOnVehicle } = state;
    let best: RestingPose | undefined;
    // First prefer an unoccupied footprint, nearest to the death position.
    // Combat bodies stay within 1 m. Once the fight ends, use the surrounding
    // floor (up to 4 m) so the final collapsed crowd reads as individual people.
    // A war piles hundreds of bodies on the same spot; stacking them in the 1 m
    // search ring built a 2-3 m mound. A spot already tall (> 2 layers) keeps searching outward in
    // wider rings (to 10 m, 5.5 m elsewhere) for a free footprint, so piles spread sideways. Bodies are never removed.
    // A level prefers a genuinely ground-level footprint before accepting a pile.
    // A 45 cm root lift still added enough body height to produce visibly
    // tall stacks in the plaza; keep searching outward for free ground.
    const profile = this.searchProfile ?? defaultCorpseSearch;
    const mound = feet + (profile.acceptedHeight ?? 0.45);
    // Reuse the same bounded candidate count, but let the war spread bodies
    // across more reachable floor before accepting another vertical layer.
    const radii = startsOnVehicle ? profile.vehicleRadii : profile.groundRadii;
    for (let ring = 0; ring < radii.length; ring++) {
      if (ring > profile.acceptAfterRing && !startsOnVehicle && best && best.y <= mound) break;
      const distance = radii[ring], samples = ring ? Math.max(16, Math.min(48, ring * 8)) : 1;
      for (let i = 0; i < samples; i++) {
        const angle = initialYaw + (i * Math.PI * 2) / samples,
          x = e.transform.x + Math.cos(angle) * distance,
          z = e.transform.z + Math.sin(angle) * distance;
        for (let turn = 0; turn < 4; turn++) {
          state.bestY = best?.y ?? Infinity;
          const candidate = evaluateCandidate(state, x, z, initialYaw + turn * 2.399963229728653);
          if (!candidate) continue;
          if (candidate.y <= feet + 0.05) {
            Object.assign(this.bestScratch, candidate);
            best = this.bestScratch;
            break;
          }
          if (!best || candidate.y < best.y - 0.001) {
            Object.assign(this.bestScratch, candidate);
            best = this.bestScratch;
          }
        }
        if (best && best.y <= feet + 0.05) break;
        if (performance.now() >= this.searchDeadline) {
          yield;
          // The courier can move while a dense search is suspended. A best
          // candidate from an earlier frame must still leave their capsule clear.
          if (best && player && !(pointDistanceSquared(player.x, player.z, best.ax, best.az, best.bx, best.bz) >= 0.95 ** 2)) {
            best = undefined;
            state.bestY = Infinity;
            // A bound is valid only while its winner is valid. Revisit the
            // skipped roots, including the legacy fallback footprint.
            state.rootX = state.rootZ = state.queriedX = state.queriedZ = NaN;
            numeric[0] = e.transform.x;
            numeric[1] = e.transform.z;
            numeric[2] = initialYaw;
            numeric[3] = numeric[4] = numeric[5] = numeric[6] = 0;
            numeric[7] = feet;
            ring = -1;
            break;
          }
        }
      }
      if (best && best.y <= feet + 0.05) break;
    }
    return best;
  }
  private *fallbackPose(state: SearchState, initialYaw: number, found: RestingPose | undefined): Generator<void, RestingPose> {
    const { e, feet, numeric, support, radius, pose } = state;
    let best = found;
    // A narrow doorway can fit the actor but reject a conservative full-body
    // strip. Keep the bounded root and heap layer, never teleport it elsewhere.
    if (!best) state.bestY = Infinity;
    if (!best)
      for (let i = 0; i < 80 && !best; i++) {
        const angle = initialYaw + (i * Math.PI * 2) / 80;
        best = evaluateCandidate(state, e.transform.x + Math.cos(angle), e.transform.z + Math.sin(angle), angle + Math.PI / 2, false);
        if (!best && performance.now() >= this.searchDeadline) yield;
      }
    if (!best) {
      best = evaluateCandidate(state, e.transform.x, e.transform.z, initialYaw + 0.7, false);
      if (!best) {
        // The legacy fallback uses the final rejected candidate's footprint.
        pose.x = numeric[0];
        pose.z = numeric[1];
        pose.yaw = numeric[2];
        pose.ax = numeric[3];
        pose.az = numeric[4];
        pose.bx = numeric[5];
        pose.bz = numeric[6];
        pose.y = numeric[7];
        best = pose;
        // If solids prevent every slide, keep the flat body above the highest
        // support under it instead of burying its torso in a raised edge.
        if (support)
          for (let sample = 0; sample < 3; sample++) {
            const t = sample * 0.5,
              px = pose.ax + (pose.bx - pose.ax) * t,
              pz = pose.az + (pose.bz - pose.az) * t;
            for (let i = 0; i < supportOffsets.length; i += 2)
              pose.y = Math.max(pose.y, support.supportBelow(px + radius * supportOffsets[i], pz + radius * supportOffsets[i + 1], feet));
          }
      }
    }
    return best;
  }
}
