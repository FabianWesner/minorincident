/** L4 sim-observer probe: the war's scale (turned soldiers and civilians, slot and character peaks), the closed camp
 * perimeter, in-flight vaults and the destructible rail crossings the every-infected path clause allows. */
import type { SimWorld } from '../../../../../src/sim/root/SimWorld';
import type { EntitySnapshot } from '../../../../../src/sim/world/types';
import type { NavGrid } from '../../../../../src/sim/nav/NavGrid';
import { infectedDef } from '../../../../../src/data/infected';
import { l4 } from '../../../../../src/levels/L4/data';
import { blockerIds } from '../../../../../src/levels/L4/ids';
import { convoyNavMargin } from '../../../../../src/levels/L4/war/convoy';
import type { LevelProbe, Point, ProbeContext } from '../probe';

export class L4Probe implements LevelProbe {
  readonly strictLegalPaths = true;
  private scale = {
    turn: null as { tick: number; soldiers: number[]; civilians: number[]; armed: number[] } | null,
    ticks: 0,
    firstTick: null as number | null,
    lastTick: null as number | null,
    peakSlots: null as { tick: number; living: number; livingIds: number[]; reserved: number; pendingTurns: number; total: number } | null,
    peakCharacters: null as { tick: number; ids: number[] } | null,
  };
  private readonly barrierGrids = new WeakMap<
    NavGrid,
    {
      revision: number;
      x: number;
      z: number;
      grids: Map<number, NavGrid>;
      changes: Map<number, { wall: Parameters<NavGrid['setBlocker']>[1]; blocked: boolean }>;
    }
  >();
  private readonly watchedBarrierGrids = new WeakSet<NavGrid>();
  private readonly convoyGrids = new WeakMap<NavGrid, { revision: number; x: number; z: number; grids: Map<number, NavGrid> }>();
  private readonly watchedConvoyGrids = new WeakSet<NavGrid>();

  calm(world: SimWorld): boolean {
    const s = world.systems.missions?.state;
    return !!s?.l4 && !s.l4.gunAt;
  }
  storyPhase(world: SimWorld): string | undefined {
    return world.systems.missions!.state.l4?.phase;
  }
  controllerPhase(world: SimWorld): string | undefined {
    return world.systems.missions!.state.l4?.phase;
  }
  observe(world: SimWorld, alive: EntitySnapshot[]): void {
    const s = world.systems.missions!.state;
    if (s.l4?.phase !== 'war') return;
    const scale = this.scale,
      population = world.systems.infected!.population;
    const humans = [...world.entities.iterate()].filter(
      e => e.health.current > 0 && !e.corpse && e.civilian && !e.civilian.pet && !e.civilian.enclosureAnimal && !e.infected && !e.infection,
    );
    if (!scale.turn && world.tick === s.l4.turnAt) {
      const soldiers = humans.filter(e => s.l4!.soldierIds.includes(e.id)).map(e => e.id);
      const people = humans.filter(e => !soldiers.includes(e.id));
      scale.turn = {
        tick: world.tick,
        soldiers,
        civilians: people.map(e => e.id),
        armed: people
          .filter(e =>
            s.l4!.armed.some(
              entry => entry.id === e.id && entry.armedAt > 0 && e.civilian?.ally && e.appearance?.handProp === entry.weapon,
            ),
          )
          .map(e => e.id),
      };
    }
    scale.ticks++;
    scale.firstTick ??= world.tick;
    scale.lastTick = world.tick;
    const slots = {
      tick: world.tick,
      living: alive.length,
      livingIds: alive.map(e => e.id),
      reserved: population.reserved,
      pendingTurns: population.pendingTurns,
      total: alive.length + population.reserved + population.pendingTurns,
    };
    if (!scale.peakSlots || slots.total > scale.peakSlots.total) scale.peakSlots = slots;
    const ids = [...world.entities.iterate()]
      .filter(
        e =>
          e.health.current > 0 &&
          !e.corpse &&
          (e.id === 1 || e.infected || e.companion || (e.civilian && !e.civilian.pet && !e.civilian.enclosureAnimal)),
      )
      .map(e => e.id);
    if (!scale.peakCharacters || ids.length > scale.peakCharacters.ids.length) scale.peakCharacters = { tick: world.tick, ids };
  }
  acceptance() {
    return { l4Scale: this.scale };
  }

  /** L4-07: the intact camp perimeter is intentional. Its scheduling clock is not an opening; wait for a recorded
   * physical breach or removed gate. */
  censusPaused(world: SimWorld): boolean {
    const camp = world.systems.missions!.state.l4;
    return !Object.values(camp?.breaches ?? {}).some(b => b?.openAt) && !camp?.gateIds.some(id => world.entities.get(id)?.hidden);
  }
  /** An in-flight native vault already proves its legal barrier crossing: include the remaining crossing distance. */
  authoredRoute(_world: SimWorld, e: EntitySnapshot): { authored: Point[] } {
    const vault = e.infected?.vault;
    return { authored: vault ? [vault.to] : [] };
  }
  /** L4-07: the parked convoy's nav boxes already carry `convoyNavMargin` (posed-body radius plus vehicle clearance) on top of
   * the rendered hull, sized for the 0.35 m AI capsule. The strict census inflates every wall by the body's own radius, so a
   * 0.6 m brute saw hull + 0.85 + 0.6 and the 2.9 m gaps between parked vehicles closed, although brutes walk through them
   * (seed 2: 11 bodies >= 0.5 m entered the courier's lane beside the convoy). Census the convoy against the same hull
   * inflation the AI grid uses (margin + AI clearance); a body wider than that keeps its own radius. Every other wall keeps
   * the body radius. */
  pursuitRoute(world: SimWorld, e: EntitySnapshot, player: Point): { goal: Point; source: NavGrid } | undefined {
    const native = world.systems.infected!.navigation,
      at = e.infected?.vault?.to ?? e.transform,
      source = native.grid(at),
      bodyClearance = Math.max(source.clearance, e.combat?.radius ?? 0.35),
      shrink = Math.min(convoyNavMargin, bodyClearance - source.clearance);
    if (shrink <= 0) return undefined;
    return { goal: native.target(at, player, { x: 0, z: 0 }), source: this.convoyGrid(world, source, shrink) };
  }
  private static convoyId(id: number): boolean {
    return id >= blockerIds.navConvoy && id < blockerIds.navConvoy + l4.convoy.vehicles.length;
  }
  private static shrunk<W extends { halfX: number; halfZ: number }>(wall: W, shrink: number): W {
    return { ...wall, halfX: wall.halfX - shrink, halfZ: wall.halfZ - shrink };
  }
  private convoyGrid(world: SimWorld, source: NavGrid, shrink: number): NavGrid {
    this.watchConvoyGrid(source);
    let cache = this.convoyGrids.get(source);
    if (!cache || cache.revision !== source.revision || cache.x !== source.center.x || cache.z !== source.center.z) {
      cache = { revision: source.revision, x: source.center.x, z: source.center.z, grids: new Map() };
      this.convoyGrids.set(source, cache);
    }
    let grid = cache.grids.get(shrink);
    if (!grid) {
      grid = source.withClearance(source.clearance);
      for (const id of world.systems.missions?.state.l4?.convoyIds ?? []) {
        const vehicle = world.entities.get(id);
        if (!vehicle) continue;
        const walls = new Map<number, Parameters<NavGrid['setBlocker']>[1]>();
        source.visitSolids(vehicle.transform.x, vehicle.transform.z, 0, (wall, key) => {
          const blocker = key.startsWith('blocker:') ? Number(key.slice(8)) : NaN;
          if (L4Probe.convoyId(blocker)) walls.set(blocker, wall);
        });
        for (const [blocker, wall] of walls) grid.setBlocker(blocker, L4Probe.shrunk(wall, shrink), true);
      }
      cache.grids.set(shrink, grid);
    }
    return grid;
  }
  /** Forward live blocker changes into the convoy census grids (the rest of the district is not re-baked per census). */
  private watchConvoyGrid(source: NavGrid): void {
    if (this.watchedConvoyGrids.has(source)) return;
    this.watchedConvoyGrids.add(source);
    const setBlocker = source.setBlocker.bind(source);
    source.setBlocker = (id, wall, blocked) => {
      const before = source.revision;
      setBlocker(id, wall, blocked);
      const cache = this.convoyGrids.get(source);
      if (cache?.revision !== before || cache.x !== source.center.x || cache.z !== source.center.z) return;
      for (const [shrink, grid] of cache.grids)
        grid.setBlocker(id, blocked && L4Probe.convoyId(id) ? L4Probe.shrunk(wall, shrink) : wall, blocked);
      cache.revision = source.revision;
    };
  }
  private watchBarrierGrid(source: NavGrid): void {
    if (this.watchedBarrierGrids.has(source)) return;
    this.watchedBarrierGrids.add(source);
    const setBlocker = source.setBlocker.bind(source);
    source.setBlocker = (id, wall, blocked) => {
      const before = source.revision;
      setBlocker(id, wall, blocked);
      const cache = this.barrierGrids.get(source);
      if (cache?.revision === before && cache.x === source.center.x && cache.z === source.center.z) {
        cache.changes.set(id, { wall, blocked });
        cache.revision = source.revision;
      }
    };
  }
  /** Prove approach + destructible-rail crossing + remaining ground walk. Only the crossed, damageable rail is removed
   * from an independent grid; sheds, other rails, baked masks and all body-clearance tests remain. */
  barrierDistance(ctx: ProbeContext, source: NavGrid, entity: EntitySnapshot, goal: Point, limit: number): number {
    const radius = entity.combat?.radius ?? 0.35,
      pad = Math.max(source.clearance, radius) + 0.1;
    if (pad > 1.5 || infectedDef(entity.archetype).damage <= 0) return Infinity;
    this.watchBarrierGrid(source);
    let cache = this.barrierGrids.get(source);
    if (!cache || cache.revision !== source.revision || cache.x !== source.center.x || cache.z !== source.center.z) {
      cache = { revision: source.revision, x: source.center.x, z: source.center.z, grids: new Map(), changes: new Map() };
      this.barrierGrids.set(source, cache);
    }
    // Coalesce live blocker changes until the next census. Updating each
    // independent grid retains its removed rail without rebaking the district.
    for (const [id, change] of cache.changes)
      for (const [removed, grid] of cache.grids) if (id !== removed) grid.setBlocker(id, change.wall, change.blocked);
    cache.changes.clear();
    const barriers = ctx
      .entities()
      .filter(
        e =>
          e.barricade?.intact &&
          e.health.current > 0 &&
          e.barricade.slot.groupId === 'l4-wall' &&
          (entity.archetype === 'infected.alpha' || (e.barricade.slot.hordeShare ?? 1) > 0),
      );
    barriers.sort(
      (a, b) =>
        Math.hypot(a.transform.x - entity.transform.x, a.transform.z - entity.transform.z) -
        Math.hypot(b.transform.x - entity.transform.x, b.transform.z - entity.transform.z),
    );
    for (const barrier of barriers) {
      const slot = barrier.barricade!.slot,
        depth = slot.depth ?? 0.7;
      const wall = {
        x: barrier.transform.x,
        z: barrier.transform.z,
        y: slot.height / 2,
        halfY: slot.height / 2,
        halfX: Math.max(0.15, Math.abs(slot.b.x - slot.a.x) / 2 + depth / 2),
        halfZ: Math.max(0.15, Math.abs(slot.b.z - slot.a.z) / 2 + depth / 2),
      };
      const alongX = wall.halfZ > wall.halfX;
      const sign = Math.sign(alongX ? entity.transform.x - wall.x : entity.transform.z - wall.z) || 1;
      const parallel = alongX
        ? Math.max(Math.min(entity.transform.z, Math.max(slot.a.z, slot.b.z)), Math.min(slot.a.z, slot.b.z))
        : Math.max(Math.min(entity.transform.x, Math.max(slot.a.x, slot.b.x)), Math.min(slot.a.x, slot.b.x));
      // At a rail seam the projected crossing still touches the adjacent
      // intact segment. A real attacker can approach this segment's centre
      // before crossing it; prove that complete body-clear detour as well.
      for (const crossingAt of [parallel, alongX ? wall.z : wall.x]) {
        const near = alongX
          ? { x: wall.x + sign * (wall.halfX + pad), z: crossingAt }
          : { x: crossingAt, z: wall.z + sign * (wall.halfZ + pad) };
        const far = alongX
          ? { x: wall.x - sign * (wall.halfX + pad), z: crossingAt }
          : { x: crossingAt, z: wall.z - sign * (wall.halfZ + pad) };
        const crossing = Math.hypot(far.x - near.x, far.z - near.z);
        if (
          Math.hypot(near.x - entity.transform.x, near.z - entity.transform.z) + crossing + Math.hypot(far.x - goal.x, far.z - goal.z) >
          limit
        )
          continue;
        let grid = cache.grids.get(barrier.id);
        if (!grid) {
          grid = source.withClearance(source.clearance);
          grid.setBlocker(barrier.id, wall, false);
          cache.grids.set(barrier.id, grid);
        }
        if (!grid.visible(near, far, radius)) continue;
        const destinationRadiusM = entity.levelActor?.l4Retreat?.armyApproach ? radius : undefined;
        const approach = ctx.paths.distance(source, entity, near, destinationRadiusM);
        if (approach + crossing > limit) continue;
        const landed = { ...entity, transform: { ...entity.transform, ...far } };
        const distance = approach + crossing + ctx.paths.distance(source, landed, goal, destinationRadiusM);
        if (distance <= limit) return distance;
      }
    }
    return Infinity;
  }
}
