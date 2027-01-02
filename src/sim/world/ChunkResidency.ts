import { EventBus } from '../../core/EventBus';
import { dropPath } from '../../core/dropPath';
import type { Aabb, Point } from '../../content/districts/types';
import type { ScenarioDefinition } from '../district/loader';
import { NavGrid } from '../nav/NavGrid';
import { DistrictNavigation } from '../nav/DistrictNavigation';
import { selectTerrainChunks, type TerrainChunk } from './TerrainChunks';
import type { EntitySnapshot } from './types';
import { rebaseEntity } from './rebase';
import type { SimWorld } from '../root/SimWorld';
import { dHypot } from '../../core/deterministicMath';

type Wall = NonNullable<ScenarioDefinition['walls']>[number];
/** How often those who wait for room are looked at again. */
const wakeTicks = 6;
interface SleepingEntity {
  tick: number;
  entity: EntitySnapshot;
  /** Put to sleep to make room in the crowd, not because its ground was unloaded: it wakes only where nobody sees it. */
  trimmed?: true;
  prop?: NonNullable<ReturnType<import('../interact/PropSystem').PropSystem['chunkState']>>;
}
export interface ChunkSnapshot {
  tick: number;
  resident: string[];
  inactive: [string, string][];
}
interface OwnedCollider {
  aabb: Aabb;
  walkable: boolean;
  chunks: string[];
  handle?: number;
}
/** Simulation ownership follows S3's selection, independently of asynchronous visual downloads.
 * Flat coarse ground stays in Physics, so visual delays/reversals never remove driveable support.
 * Collider handles and the bounded steering workspace are released as chunks leave residency;
 * inactive actors are JSON records, not pooled brains or live render/physics objects. */
export class ChunkResidency {
  /** Owners refresh moving support points and actor rosters before residency selects, saves or restores actors. */
  readonly events = new EventBus<{ type: 'preparing' | 'navigation.changed'; tick: number }>(event => ({ ...event }));
  readonly supportPoints = new Map<string, { x: number; z: number }>();
  /** Living/recovering actors that must remain awake, and admitted actors exempt from population trimming. */
  readonly heldActors = new Set<number>();
  readonly pinnedActors = new Set<number>();
  private readonly loaded = new Set<string>();
  private readonly inactive = new Map<string, string>();
  private readonly sleepingChecked = new Map<string, string>();
  private readonly inactiveCounts = new Map<string, number>();
  /** Living (or recovering) ordinary infected held in each chunk's sleeping records; derived, never serialized. */
  private readonly inactiveLiving = new Map<string, number>();
  private readonly waiting = new Set<string>();
  private readonly colliders: OwnedCollider[] = [];
  private readonly cells = new Map<string, TerrainChunk>();
  private readonly min: Point;
  private readonly lookup = new Map<string, TerrainChunk>();
  private signature = '';
  private activeBounds: { min: Point; max: Point; rectangular: boolean } | null = null;
  readonly walls: Wall[] = [];
  constructor(
    readonly world: SimWorld,
    readonly chunks: readonly TerrainChunk[],
    readonly size: number,
  ) {
    this.min = [Math.min(...chunks.map(c => c.origin[0])), Math.min(...chunks.map(c => c.origin[1]))];
    for (const c of chunks) {
      this.lookup.set(c.id, c);
      this.cells.set(this.cellKey(c.origin[0], c.origin[1]), c);
    }
    for (const d of world.systems.districts!.districts)
      for (const c of [...d.decay.colliders, ...d.blockers.map(aabb => ({ aabb, walkable: false }))]) {
        const a = c.aabb;
        this.own(
          {
            ...a,
            ...(a.navFootprint
              ? { navFootprint: { ...a.navFootprint, x: a.navFootprint.x + d.origin[0], z: a.navFootprint.z + d.origin[1] } }
              : {}),
            min: [a.min[0] + d.origin[0], a.min[1], a.min[2] + d.origin[1]],
            max: [a.max[0] + d.origin[0], a.max[1], a.max[2] + d.origin[1]],
          },
          c.walkable ?? false,
        );
      }
  }
  private own(aabb: Aabb, walkable = false): void {
    const chunks = this.chunks
      .filter(c => aabb.min[0] <= c.max[0] && aabb.max[0] >= c.origin[0] && aabb.min[2] <= c.max[1] && aabb.max[2] >= c.origin[1])
      .map(c => c.id);
    this.colliders.push({ aabb, chunks, walkable });
  }
  private cellKey(x: number, z: number): string {
    return `${Math.floor((x - this.min[0]) / this.size)},${Math.floor((z - this.min[1]) / this.size)}`;
  }
  chunk(x: number, z: number): TerrainChunk | undefined {
    return this.cells.get(this.cellKey(x, z));
  }
  resident(x: number, z: number): boolean {
    const b = this.activeBounds,
      worldBounds = this.world.systems.districts!.nav;
    if (x < worldBounds.min[0] || x >= worldBounds.max[0] || z < worldBounds.min[1] || z >= worldBounds.max[1]) return false;
    if (!b || x < b.min[0] || x >= b.max[0] || z < b.min[1] || z >= b.max[1]) return false;
    if (b.rectangular) return true;
    const c = this.chunk(x, z);
    return !!c && this.loaded.has(c.id);
  }
  bounds(): ScenarioDefinition['ground'] {
    const cells = this.chunks.filter(c => this.loaded.has(c.id));
    const { min, max } = this.world.systems.districts!.nav;
    const minX = Math.max(min[0], Math.min(...cells.map(c => c.origin[0]))),
      minZ = Math.max(min[1], Math.min(...cells.map(c => c.origin[1])));
    const maxX = Math.min(max[0], Math.max(...cells.map(c => c.max[0]))),
      maxZ = Math.min(max[1], Math.max(...cells.map(c => c.max[1])));
    return { width: maxX - minX, depth: maxZ - minZ, center: { x: (minX + maxX) / 2, z: (minZ + maxZ) / 2 } };
  }
  update(focus?: Point, velocity?: Point): void {
    this.events.emit({ type: 'preparing', tick: this.world.tick });
    const w = this.world,
      player = w.entities.get(1)!;
    const focusCar = w.systems.vehicles?.active ?? (player.hidden ? w.systems.vehicles?.autopilot.keys().next().value : undefined);
    const car = focusCar !== undefined && focusCar !== null ? w.systems.vehicles?.cars.get(focusCar) : undefined;
    const position = car?.entity.transform ?? player.transform;
    const v = car?.physics.body.linvel();
    const selected = selectTerrainChunks(
      this.chunks,
      this.size,
      focus ?? [position.x, position.z],
      velocity ?? [v?.x ?? 0, v?.z ?? 0],
      'high',
    );
    for (const point of this.supportPoints.values()) {
      const support = this.chunk(point.x, point.z);
      if (support && !selected.some(chunk => chunk.id === support.id)) {
        // Reserve collision support within the existing chunk budget. Keep the
        // APC's nearest chunks and replace only its furthest prefetch chunk.
        selected.pop();
        selected.push(support);
      }
    }
    // Out-of-bounds story anchors cannot discard the final resident support set.
    if (!selected.length) return;
    const signature = selected
      .map(c => c.id)
      .sort()
      .join(',');
    if (signature !== this.signature) this.activate(selected);
    this.sleepOutside();
    this.wakeInside();
  }
  private activate(selected: readonly TerrainChunk[]): void {
    this.loaded.clear();
    for (const c of selected) this.loaded.add(c.id);
    this.signature = [...this.loaded].sort().join(',');
    const min: Point = [Math.min(...selected.map(c => c.origin[0])), Math.min(...selected.map(c => c.origin[1]))],
      max: Point = [Math.max(...selected.map(c => c.max[0])), Math.max(...selected.map(c => c.max[1]))];
    this.activeBounds = { min, max, rectangular: ((max[0] - min[0]) * (max[1] - min[1])) / this.size ** 2 === selected.length };
    this.walls.length = 0;
    for (const c of this.colliders) {
      const live = c.chunks.some(id => this.loaded.has(id));
      if (live && c.handle === undefined) c.handle = this.world.physics.addStatic(c.aabb, [0, 0]);
      if (!live && c.handle !== undefined) {
        this.world.physics.removeBlocker(c.handle);
        delete c.handle;
      }
      if (live && !c.walkable && !c.aabb.physicsOnly && (c.aabb.navBlocker || (c.aabb.min[1] < 1.8 && c.aabb.max[1] > 0.05))) {
        const a = c.aabb;
        this.walls.push({
          x: (a.min[0] + a.max[0]) / 2,
          z: (a.min[2] + a.max[2]) / 2,
          y: (a.min[1] + a.max[1]) / 2,
          halfX: (a.max[0] - a.min[0]) / 2,
          halfZ: (a.max[2] - a.min[2]) / 2,
          halfY: (a.max[1] - a.min[1]) / 2,
          ...(a.navBlocker ? { navBlocker: true } : {}),
          ...(a.navFootprint ? { navFootprint: a.navFootprint } : {}),
        });
      }
    }
    this.refreshNavigation();
  }
  private refreshNavigation(): void {
    const w = this.world,
      ai = w.systems.infected;
    if (!ai) return;
    const ground = this.bounds(),
      movementCost = ai.nav.movementCost;
    // The nav bake samples this mask for every half-metre cell. Capture a
    // numeric chunk occupancy table once per transition instead of constructing
    // a string key and looking up a chunk for every sample.
    const bounds = this.activeBounds!,
      worldBounds = w.systems.districts!.nav;
    const columns = Math.ceil((bounds.max[0] - this.min[0]) / this.size),
      rows = Math.ceil((bounds.max[1] - this.min[1]) / this.size);
    const occupancy = new Uint8Array(columns * rows);
    for (const id of this.loaded) {
      const chunk = this.lookup.get(id)!;
      const x = Math.floor((chunk.origin[0] - this.min[0]) / this.size),
        z = Math.floor((chunk.origin[1] - this.min[1]) / this.size);
      occupancy[z * columns + x] = 1;
    }
    const mask = bounds.rectangular
      ? null
      : (x: number, z: number) => {
          if (
            x < worldBounds.min[0] ||
            x >= worldBounds.max[0] ||
            z < worldBounds.min[1] ||
            z >= worldBounds.max[1] ||
            x < bounds.min[0] ||
            x >= bounds.max[0] ||
            z < bounds.min[1] ||
            z >= bounds.max[1]
          )
            return false;
          return occupancy[Math.floor((z - this.min[1]) / this.size) * columns + Math.floor((x - this.min[0]) / this.size)] === 1;
        };
    if (ai.nav.ground.width === ground.width && ai.nav.ground.depth === ground.depth && ai.nav.walls === this.walls) {
      ai.nav.mask = mask;
      ai.nav.recenter(ground.center!);
    } else ai.nav = new NavGrid(ground, this.walls, 0.5, ground.center, mask);
    ai.nav.movementCost = movementCost;
    // Destructible parts must remain dynamic: baking them into static walls
    // leaves invisible solids when a part is broken after a chunk transition.
    // One exact blocker batch for the re-announce (src/sim/nav/BlockerBatch.ts): identical edits, cheaper cell re-bakes.
    const nav = ai.nav;
    nav.batchBlockers(() => {
      for (const { id, wall } of w.systems.destruction?.activeBlockers() ?? []) nav.setBlocker(id, wall, true);
      for (const [id, wall] of w.systems.props?.navWalls ?? []) if (this.resident(wall.x, wall.z)) nav.setBlocker(id, wall, true);
      for (const wall of w.systems.interactables?.walls ?? [])
        if (wall.entityId !== undefined && this.resident(wall.x, wall.z)) nav.setBlocker(wall.entityId, wall, true);
    });
    ai.navigation = new DistrictNavigation({ name: 'streamed', ground, player: w.entities.get(1)!.transform }, ai.nav);
    const cover = w.systems.combat?.query.walls as Wall[] | undefined;
    if (cover) {
      cover.splice(0, cover.length, ...this.walls);
      w.systems.combat!.query.invalidate();
    }
    for (const e of w.entities.iterate()) {
      const brain = e.infected ?? e.civilian ?? e.escort ?? e.companion;
      if (brain) {
        dropPath(brain, 'path');
        brain.goal = -1;
      }
    }
    this.events.emit({ type: 'navigation.changed', tick: w.tick });
  }
  private managed(e: EntitySnapshot): boolean {
    return (
      e.id !== 1 &&
      !((e.health.current > 0 || (e.infected?.recoverAt ?? -1) >= 0) && this.heldActors.has(e.id)) &&
      !this.world.systems.infected?.holdsResidency(e) &&
      !e.companion &&
      e.attachedTo === undefined &&
      e.passengerOf === undefined &&
      !e.vehicle &&
      !!(e.infected || e.corpse || e.pickup || e.civilian || e.escort || e.kind === 'physics-prop')
    );
  }
  private sleepOutside(): void {
    const batches = new Map<string, SleepingEntity[]>();
    const ai = this.world.systems.infected,
      excess = new Set<number>();
    let over = ai ? ai.population.excess() : 0;
    if (ai && over > 0) {
      const player = this.world.entities.get(1)!.transform;
      // Door walkers have a live scripted route keyed by entity ID. Sleeping one
      // during emergence makes its controller lose the route before it wakes.
      // A level reservation (a finale assault) belongs to its admitted actors as well as its still-unfilled wave slots.
      // Trimming an admitted actor to make room for its own reservation parks it until it can wake in the camera.
      const candidates = ai.active.filter(e => this.managed(e) && e.health.current > 0 && !e.emerging && !this.pinnedActors.has(e.id));
      candidates.sort(
        (a, b) =>
          dHypot(b.transform.x - player.x, b.transform.z - player.z) - dHypot(a.transform.x - player.x, a.transform.z - player.z) ||
          b.id - a.id,
      );
      for (const e of candidates) {
        if (over <= 0) break;
        over--;
        // Nobody vanishes before her eyes: he goes as soon as he is out of sight, and nobody nearer goes in his place.
        if (ai.director.unwatched(e.transform, e.transform.y - 0.7)) excess.add(e.id);
      }
    }
    for (const e of this.world.entities.iterate())
      if (this.managed(e) && (!this.resident(e.transform.x, e.transform.z) || excess.has(e.id))) {
        const c = this.chunk(e.transform.x, e.transform.z);
        if (!c) continue;
        let batch = batches.get(c.id);
        if (!batch) {
          batch = JSON.parse(this.inactive.get(c.id) ?? '[]') as SleepingEntity[];
          batches.set(c.id, batch);
        }
        const entity = structuredClone(e);
        if (entity.infected) {
          dropPath(entity.infected, 'path');
          entity.infected.goal = -1;
        }
        const prop = e.kind === 'physics-prop' ? this.world.systems.props?.chunkState(e.id) : undefined;
        batch.push({ tick: this.world.tick, entity, ...(prop ? { prop } : {}), ...(excess.has(e.id) && { trimmed: true }) });
        if (prop) this.world.systems.props!.unloadChunk(e.id);
        if (e.infected && !e.corpse) this.world.systems.infected?.release(e);
        this.world.entities.delete(e.id);
        this.world.spatial.delete(e.id);
      }
    for (const [id, batch] of batches) {
      this.store(id, batch);
      this.waiting.delete(id);
    }
  }
  private wakeInside(): void {
    const w = this.world,
      ai = w.systems.infected;
    for (const id of this.loaded) {
      const saved = this.inactive.get(id);
      if (!saved || (this.waiting.has(id) && ai && (ai.population.room('ceiling') <= 0 || w.tick % wakeTicks))) continue;
      const waiting: SleepingEntity[] = [];
      for (const record of JSON.parse(saved) as SleepingEntity[]) {
        const e = record.entity;
        const weight = 1;
        const seen = () => !!record.trimmed && !ai!.director.wellHidden(e.transform, e.transform.y - 0.7);
        if (e.infected && !e.corpse && (!ai || !ai.population.admits(weight) || seen())) {
          waiting.push(record);
          continue;
        }
        rebaseEntity(w, e, w.tick - record.tick);
        w.entities.replace(e);
        w.spatial.set(e.id, e.transform.x, e.transform.z);
        if (record.prop) w.systems.props!.loadChunk(e.id, record.prop);
        if (e.infected && !e.corpse) {
          ai!.pool.pop();
          ai!.active.push(e);
        }
      }
      if (waiting.length) {
        this.store(id, waiting);
        this.waiting.add(id);
      } else {
        this.inactive.delete(id);
        this.inactiveCounts.delete(id);
        this.inactiveLiving.delete(id);
        this.waiting.delete(id);
      }
    }
  }
  /** Compact inactive records are counted only for authored spawn admission, never every AI tick. */
  *inactiveEntities(): IterableIterator<EntitySnapshot> {
    for (const json of this.inactive.values()) for (const record of JSON.parse(json) as SleepingEntity[]) yield record.entity;
  }
  /** Mutate compact sleeping snapshots without loading any region assets, physics or AI. */
  applyToSleeping(affect: (entity: EntitySnapshot) => boolean, reached?: (chunk: TerrainChunk) => boolean): void {
    for (const [id, json] of this.inactive) {
      if (this.sleepingChecked.get(id) === json || (reached && !reached(this.lookup.get(id)!))) continue;
      const records = JSON.parse(json) as SleepingEntity[];
      let changed = false;
      for (const record of records)
        if (affect(record.entity)) {
          record.tick = this.world.tick;
          changed = true;
        }
      const updated = changed ? JSON.stringify(records) : json;
      if (changed) {
        this.inactive.set(id, updated);
        this.waiting.delete(id);
      }
      if (!records.some(r => r.entity.infected && !r.entity.corpse && (r.entity.health.current > 0 || r.entity.infected.recoverAt >= 0)))
        this.sleepingChecked.set(id, updated);
    }
  }
  consumedPickups(): number[] {
    const consumed: number[] = [];
    for (const json of this.inactive.values())
      for (const { entity: e } of JSON.parse(json) as SleepingEntity[])
        if (e.pickup && 'kind' in e.pickup && e.pickup.collected && e.pickup.kind !== 'item' && e.pickup.kind !== 'throwable')
          consumed.push(e.id);
    return consumed;
  }
  /** Campaign save includes resident actors; checkpoints already capture them in EntityStore. */
  save() {
    this.events.emit({ type: 'preparing', tick: this.world.tick });
    return {
      state: this.snapshot(),
      entities: structuredClone(this.world.entities.values().filter(e => this.managed(e))),
      props: (this.world.systems.props?.items ?? [])
        .filter(p => {
          const e = this.world.entities.get(p.entityId);
          return !!e && this.managed(e);
        })
        .map(p => [p.entityId, this.world.systems.props!.chunkState(p.entityId)!] as const),
    };
  }
  load(saved: ReturnType<ChunkResidency['save']>): void {
    this.events.emit({ type: 'preparing', tick: this.world.tick });
    const w = this.world,
      ai = w.systems.infected;
    for (const e of w.entities.values())
      if (this.managed(e)) {
        if (e.infected && !e.corpse) ai?.release(e);
        if (e.kind === 'physics-prop') w.systems.props?.unloadChunk(e.id);
        w.entities.delete(e.id);
        w.spatial.delete(e.id);
      }
    for (const e of structuredClone(saved.entities)) {
      rebaseEntity(w, e, w.tick - saved.state.tick);
      w.entities.replace(e);
      w.spatial.set(e.id, e.transform.x, e.transform.z);
      if (e.infected && !e.corpse) {
        ai?.pool.pop();
        ai?.active.push(e);
      }
    }
    for (const [id, prop] of saved.props ?? []) w.systems.props?.loadChunk(id, prop);
    this.restore(saved.state);
  }
  /** The snapshot's sleep records keep their own clock (rebased from their sleep tick on wake-up), so nothing moves here. */
  readonly ticks = { tick: 'notTick' } as const;
  snapshot(): ChunkSnapshot {
    return { tick: this.world.tick, resident: [...this.loaded].sort(), inactive: [...this.inactive] };
  }
  restore(value: unknown): void {
    this.events.emit({ type: 'preparing', tick: this.world.tick });
    const saved = structuredClone(value) as ChunkSnapshot;
    for (const p of [...(this.world.systems.props?.items ?? [])])
      if (!this.world.entities.get(p.entityId)) this.world.systems.props!.unloadChunk(p.entityId);
    const consumed = new Set(this.consumedPickups());
    this.inactive.clear();
    this.sleepingChecked.clear();
    this.inactiveCounts.clear();
    this.inactiveLiving.clear();
    this.waiting.clear();
    // Keep each record in its capture clock. Wake shifts once from that clock to the current tick;
    // pre-shifting on save reload can turn a future recovery into the -1/no-recovery sentinel range.
    for (const [id, json] of saved.inactive) {
      const records = JSON.parse(json) as SleepingEntity[];
      for (const r of records)
        if (consumed.has(r.entity.id) && r.entity.pickup && 'kind' in r.entity.pickup) r.entity.pickup.collected = true;
      this.store(id, records);
      this.world.entities.reserveIds(records.map(r => r.entity.id));
    }
    this.activate(saved.resident.map(id => this.lookup.get(id)!).filter(Boolean));
    this.sleepOutside();
    this.wakeInside();
  }
  private store(id: string, records: SleepingEntity[]): void {
    this.inactive.set(id, JSON.stringify(records));
    this.inactiveCounts.set(id, records.length);
    let living = 0;
    for (const { entity: e } of records)
      if (e.infected && !e.corpse && !this.world.systems.infected?.holdsResidency(e) && (e.health.current > 0 || (e.infected.recoverAt ?? -1) >= 0)) living++;
    if (living) this.inactiveLiving.set(id, living);
    else this.inactiveLiving.delete(id);
  }
  /** Living ordinary infected asleep within one chunk ring beyond the residency window around `at`. The director trims
   * bodies for cap room, and the prefetch lead drops the chunk behind a moving courier and loads it again when she
   * stops; either way they wake as soon as the count allows, so a population budget that ignores them overfills. */
  sleepingInfectedNear(at: { x: number; z: number }): number {
    const reach = 3,
      cx = Math.floor((at.x - this.min[0]) / this.size),
      cz = Math.floor((at.z - this.min[1]) / this.size);
    let n = 0;
    for (const [id, living] of this.inactiveLiving) {
      const c = this.lookup.get(id);
      if (!c) continue;
      if (
        Math.abs(Math.round((c.origin[0] - this.min[0]) / this.size) - cx) <= reach &&
        Math.abs(Math.round((c.origin[1] - this.min[1]) / this.size) - cz) <= reach
      )
        n += living;
    }
    return n;
  }
  stats() {
    return {
      resident: this.loaded.size,
      queued: [...this.loaded].reduce((n, id) => n + (this.inactiveCounts.get(id) ?? 0), 0),
      unloaded: this.chunks.length - this.loaded.size,
      inactive: this.inactive.size,
      colliders: this.colliders.filter(c => c.handle !== undefined).length,
      navCells: this.world.systems.infected?.nav.blocked.length ?? 0,
    };
  }
  dispose(): void {
    this.events.dispose();
    this.supportPoints.clear();
    this.heldActors.clear();
    this.pinnedActors.clear();
    for (const c of this.colliders) if (c.handle !== undefined) this.world.physics.removeBlocker(c.handle);
    this.loaded.clear();
    this.inactive.clear();
    this.sleepingChecked.clear();
    this.inactiveCounts.clear();
    this.inactiveLiving.clear();
    this.waiting.clear();
  }
}
