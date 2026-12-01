import type { ScenarioDefinition } from '../district/loader';
import { dCos, dSin, dHypot } from '../../core/deterministicMath';
export type Wall = NonNullable<ScenarioDefinition['walls']>[number];
/** A parked budgeted A* frontier: the open heap plus parent/cost/state of every cell it touched, valid for one grid
 * revision. `path` keeps one per reused output array; `search` lets a caller own it (the PathQueue request). */
export class PathSearch {
  from = -1;
  to = -1;
  revision = -1;
  size = 0;
  readonly heap: number[] = [];
  readonly cells: number[] = [];
  readonly parents: number[] = [];
  readonly costs: number[] = [];
  readonly states: number[] = [];
}
type ReachMemo = { from: number; x: number; z: number; path: number[] };
/** Coarse look-ahead offsets (path nodes) for budgeted NPC steering. */
const lookAhead = [40, 30, 22, 15, 10, 6, 3, 1, 0];
/** Radius cuts (m) `move` tries, smallest first, for a body that already stands inside the baked wall margin. */
const marginSteps = [0.002, 0.005, 0.01, 0.02, 0.04, 0.06, 0.08, 0.1];
// Morning population has more than sixteen simultaneous route targets.
// Retain those exact answers between ticks instead of evicting an entire round.
const nearestMemoCapacity = 64;
/** Exact capsule-margin segment test, shared by one-cell and multi-cell queries. */
function segmentIntersectsWall(
  wall: Wall,
  from: { x: number; z: number },
  to: { x: number; z: number },
  dx: number,
  dz: number,
  radius: number,
): boolean {
  if (wall.navFootprint) {
    const f = wall.navFootprint,
      c = dCos(f.yaw),
      s = dSin(f.yaw);
    const local = (p: { x: number; z: number }) => ({ x: (p.x - f.x) * c - (p.z - f.z) * s, z: (p.x - f.x) * s + (p.z - f.z) * c });
    const a = local(from),
      b = local(to);
    const box = { ...wall, x: 0, z: 0, halfX: f.halfX, halfZ: f.halfZ, navFootprint: undefined };
    const vx = b.x - a.x,
      vz = b.z - a.z;
    if (!segmentIntersectsWall(box, a, b, vx, vz, radius)) return false;
    // The same rounded rectangle used by the cell bake: two face strips and
    // four corner circles. A square-expanded slab rejects valid corner routes.
    if (
      segmentIntersectsWall({ ...box, halfX: box.halfX + radius }, a, b, vx, vz, 0) ||
      segmentIntersectsWall({ ...box, halfZ: box.halfZ + radius }, a, b, vx, vz, 0)
    )
      return true;
    const length2 = vx * vx + vz * vz;
    for (const x of [-box.halfX, box.halfX])
      for (const z of [-box.halfZ, box.halfZ]) {
        const t = length2 ? Math.max(0, Math.min(1, ((x - a.x) * vx + (z - a.z) * vz) / length2)) : 0;
        if ((a.x + t * vx - x) ** 2 + (a.z + t * vz - z) ** 2 < radius * radius) return true;
      }
    return false;
  }
  const minX = wall.x - wall.halfX - radius,
    maxX = wall.x + wall.halfX + radius;
  const minZ = wall.z - wall.halfZ - radius,
    maxZ = wall.z + wall.halfZ + radius;
  // Rapier's rounded capsule can rest inside a conservative expanded box
  // corner. Permit an outward escape, never a route through the solid.
  if (
    from.x > minX &&
    from.x < maxX &&
    from.z > minZ &&
    from.z < maxZ &&
    ((from.x <= wall.x && to.x <= minX) ||
      (from.x >= wall.x && to.x >= maxX) ||
      (from.z <= wall.z && to.z <= minZ) ||
      (from.z >= wall.z && to.z >= maxZ))
  )
    return false;
  let enter = 0,
    leave = 1;
  // Keep the exact two slab tests without allocating three arrays per wall.
  if (dx === 0) {
    if (from.x <= minX || from.x >= maxX) return false;
  } else {
    const a = (minX - from.x) / dx,
      b = (maxX - from.x) / dx;
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
  }
  if (enter >= leave) return false;
  if (dz === 0) {
    if (from.z <= minZ || from.z >= maxZ) return false;
  } else {
    const a = (minZ - from.z) / dz,
      b = (maxZ - from.z) / dz;
    enter = Math.max(enter, Math.min(a, b));
    leave = Math.min(leave, Math.max(a, b));
  }
  return enter < leave;
}
/** Collider-baked district grid (0.5 m by default). Fixed workspaces serve budgeted A* and shared reverse flow fields. */
export class NavGrid {
  get hasSolids(): boolean {
    return this.buckets.size > 0 || this.blockers.size > 0;
  }
  /** Changes invalidate solid contact audits as well as routes. */
  revision = 0;
  readonly width: number;
  readonly depth: number;
  readonly blocked: Uint8Array;
  readonly distance: Int32Array;
  private readonly queue: Int32Array;
  private readonly parent: Int32Array;
  private readonly cost: Float64Array;
  /** Optional walkable terrain cost (dry crop); absent on existing campaign grids. */
  movementCost?: (x: number, z: number) => number;
  private readonly open: Uint8Array;
  private readonly pathSeen: Uint32Array;
  private pathStamp = 0;
  // Interleaved cell/score pairs avoid an object allocation for every A* push
  // when the alarm sends the crowd along fresh paths in the same tick.
  private readonly heap: number[] = [];
  private readonly buckets = new Map<number, Map<number, Wall[]>>();
  private readonly routeBuckets = new Map<number, Map<number, Wall[]>>();
  private readonly interruptedPaths = new WeakMap<number[], PathSearch>();
  private readonly interruptedPathPool: PathSearch[] = [];
  private searchResult: number[] | null = null;
  private readonly searchCells: number[] = [];
  private searchFrom = -1;
  private searchTo = -1;
  private searching = false;
  private head = 0;
  private tail = 0;
  private readonly blockers = new Map<number, Wall>();
  private readonly blockerBuckets = new Map<number, Map<number, Map<number, Wall>>>();
  /** Optional active-district footprint, supplied by campaign assembly without importing render data. */
  mask: ((x: number, z: number) => boolean) | null = null;
  private playerRoutes: NavGrid | null = null;
  private playerMask: NavGrid['mask'] = null;
  /** A player floor boundary must not change the crowd's routing or sight domain. */
  setPlayerMask(mask: NavGrid['mask']): void {
    this.playerMask = mask;
    this.playerRoutes = null;
  }
  private exactPlayerDestination = false;
  private playerBounds: { x0: number; x1: number; z0: number; z1: number } | null = null;
  /** Story perimeters constrain player routes without closing the battle to infected or soldiers. */
  setPlayerBounds(bounds: NavGrid['playerBounds']): void {
    this.playerBounds = bounds;
    this.reach.active = false;
    this.reachMemo = null;
    this.previousReachMemo = null;
    this.reachComplete = false;
    this.reachComponent = null;
    this.playerRoutes?.setPlayerBounds(bounds);
  }
  /** Clamp click destinations to the same inside face used by the player capsule. */
  clampPlayerTarget(point: { x: number; z: number }, radius: number): { x: number; z: number } {
    const b = this.playerBounds,
      margin = radius + 0.05;
    return b
      ? { x: Math.max(b.x0 + margin, Math.min(b.x1 - margin, point.x)), z: Math.max(b.z0 + margin, Math.min(b.z1 - margin, point.z)) }
      : point;
  }
  private playerWall(wall: Wall): Wall {
    return { ...wall, halfX: wall.playerHalfX ?? wall.halfX, halfZ: wall.playerHalfZ ?? wall.halfZ };
  }
  /** Player routes use capsule clearance; NPC-only body margins never become invisible player walls. */
  forPlayer(radius: number, cellSize = 0.5): NavGrid {
    if (radius >= this.clearance - 1e-6 && !this.playerMask) return this;
    if (!this.playerRoutes || Math.abs(this.playerRoutes.clearance - radius) > 1e-6 || this.playerRoutes.cellSize !== cellSize) {
      // Crowd-only lane edges (navOnly) never become player walls (PO 10-20 #63).
      this.playerRoutes = new NavGrid(
        this.ground,
        this.walls.filter(w => !(w as { navOnly?: boolean }).navOnly),
        radius,
        this.center,
        this.playerMask ?? this.mask,
        cellSize,
      );
      this.playerRoutes.exactPlayerDestination = true;
      this.playerRoutes.movementCost = this.movementCost;
      for (const [id, wall] of this.blockers) this.playerRoutes.setBlocker(id, this.playerWall(wall), true);
      this.playerRoutes.setPlayerBounds(this.playerBounds);
    }
    return this.playerRoutes;
  }
  private insidePlayerBounds(x: number, z: number, radius: number): boolean {
    const b = this.playerBounds;
    return !b || (x >= b.x0 + radius && x <= b.x1 - radius && z >= b.z0 + radius && z <= b.z1 - radius);
  }
  target = -1;
  expansions = 0;
  constructor(
    readonly ground: { width: number; depth: number },
    readonly walls: readonly Wall[],
    readonly clearance = 0.65,
    readonly center = { x: 0, z: 0 },
    mask: NavGrid['mask'] = null,
    readonly cellSize = 0.5,
  ) {
    this.mask = mask;
    this.width = Math.ceil(ground.width / this.cellSize);
    this.depth = Math.ceil(ground.depth / this.cellSize);
    const count = this.width * this.depth;
    this.blocked = new Uint8Array(count);
    this.distance = new Int32Array(count);
    this.queue = new Int32Array(count);
    this.parent = new Int32Array(count);
    this.cost = new Float64Array(count);
    this.open = new Uint8Array(count);
    this.pathSeen = new Uint32Array(count);
    this.distance.fill(-1);
    this.indexWalls();
    this.bake();
  }
  /** Rectangle windows can rasterize wall footprints directly. This is exactly clear(..., clearance)
   * at cell centres, without a broad-phase lookup for every empty terrain cell on each stream seam. */
  private bake(): void {
    this.blocked.fill(0);
    const r = this.clearance,
      step = this.cellSize;
    for (let z = 0; z < this.depth; z++) {
      const offset = z * this.width;
      if (Math.abs(this.z(offset) - this.center.z) + r >= this.ground.depth / 2) {
        this.blocked.fill(1, offset, offset + this.width);
        continue;
      }
      for (let x = 0; x < this.width && Math.abs(this.x(x) - this.center.x) + r >= this.ground.width / 2; x++) this.blocked[offset + x] = 1;
      for (let x = this.width - 1; x >= 0 && Math.abs(this.x(x) - this.center.x) + r >= this.ground.width / 2; x--)
        this.blocked[offset + x] = 1;
    }
    const walls = this.walls.filter(w => w.navBlocker || (w.y - w.halfY < 1.8 && w.y + w.halfY > 0.05));
    for (const wall of [...walls, ...this.blockers.values()]) {
      const f = wall.navFootprint,
        c = dCos(f?.yaw ?? 0),
        s = dSin(f?.yaw ?? 0),
        hx = f?.halfX ?? wall.halfX,
        hz = f?.halfZ ?? wall.halfZ,
        ox = f?.x ?? wall.x,
        oz = f?.z ?? wall.z;
      const extentX = Math.abs(c) * hx + Math.abs(s) * hz + r,
        extentZ = Math.abs(s) * hx + Math.abs(c) * hz + r;
      const cx = (ox - this.center.x + this.ground.width / 2) / step - 0.5,
        cz = (oz - this.center.z + this.ground.depth / 2) / step - 0.5;
      const x0 = Math.max(0, Math.floor(cx - extentX / step)),
        x1 = Math.min(this.width - 1, Math.ceil(cx + extentX / step));
      const z0 = Math.max(0, Math.floor(cz - extentZ / step)),
        z1 = Math.min(this.depth - 1, Math.ceil(cz + extentZ / step));
      for (let z = z0; z <= z1; z++)
        for (let x = x0; x <= x1; x++) {
          const dx = this.x(x) - ox,
            dz = this.z(z * this.width) - oz;
          if (f ? this.intersects(wall, this.x(x), this.z(z * this.width), r) : Math.abs(dx) < hx + r && Math.abs(dz) < hz + r)
            this.blocked[z * this.width + x] = 1;
        }
    }
    if (this.mask)
      for (let cell = 0; cell < this.blocked.length; cell++) {
        if (!this.blocked[cell] && !this.mask(this.x(cell), this.z(cell))) this.blocked[cell] = 1;
      }
  }
  cell(x: number, z: number): number {
    const cx = Math.floor((x - this.center.x + this.ground.width / 2) / this.cellSize),
      cz = Math.floor((z - this.center.z + this.ground.depth / 2) / this.cellSize);
    return cx < 0 || cz < 0 || cx >= this.width || cz >= this.depth ? -1 : cz * this.width + cx;
  }
  /** Player clearance is smaller than AI clearance. Route to the nearest walkable
   * cell when the player hugs a collider, then use direct movement once visible. */
  /** Memo of recent `nearestCell` answers (fixed targets such as refuges are asked every tick by every fleeing agent;
   * a blocked target cell costs up to 169 line tests). Invalidate only answers near changed blockers. */
  private readonly nearestMemo: { x: number; z: number; r: number; cell: number }[] = [];
  private readonly nearestBlockers = new Map<number, Pick<Wall, 'x' | 'z' | 'halfX' | 'halfZ'>>();
  /** Geometry each live blocker was last baked with; a repeated identical announcement skips the cell re-bake. */
  private readonly blockerGeometry = new Map<number, string>();
  /** Test hook: false forces the full re-bake of every announcement (the pre-r29 path). */
  static fastReannounce = true;
  private static geometryKey(w: Wall): string {
    const f = w.navFootprint;
    return `${w.x},${w.y},${w.z},${w.halfX},${w.halfY},${w.halfZ},${w.playerHalfX ?? ''},${w.playerHalfZ ?? ''},${f ? `${f.x},${f.z},${f.halfX},${f.halfZ},${f.yaw}` : ''}`;
  }
  private nearestNext = 0;
  nearestCell(x: number, z: number, radius?: number): number {
    const r = radius ?? -1;
    for (const m of this.nearestMemo) if (m.x === x && m.z === z && m.r === r) return m.cell;
    const cell = this.nearestCellUncached(x, z, radius);
    const slot = { x, z, r, cell };
    if (this.nearestMemo.length < nearestMemoCapacity) this.nearestMemo.push(slot);
    else this.nearestMemo[this.nearestNext] = slot;
    this.nearestNext = (this.nearestNext + 1) % nearestMemoCapacity;
    return cell;
  }
  private nearestCellUncached(x: number, z: number, radius?: number): number {
    const cell = this.cell(x, z);
    if (cell < 0 || (!this.blocked[cell] && (radius === undefined || this.visible({ x, z }, { x: this.x(cell), z: this.z(cell) }, radius))))
      return cell;
    let nearest = -1,
      distance = Infinity;
    for (let dz = -6; dz <= 6; dz++)
      for (let dx = -6; dx <= 6; dx++) {
        const candidate = this.cell(x + dx * this.cellSize, z + dz * this.cellSize);
        if (candidate < 0 || this.blocked[candidate]) continue;
        // A farther cell cannot replace the current answer; avoid its segment test.
        const d = (this.x(candidate) - x) ** 2 + (this.z(candidate) - z) ** 2;
        if (d < distance && (radius === undefined || this.visible({ x, z }, { x: this.x(candidate), z: this.z(candidate) }, radius))) {
          nearest = candidate;
          distance = d;
        }
      }
    return nearest;
  }
  x(cell: number): number {
    return ((cell % this.width) + 0.5) * this.cellSize - this.ground.width / 2 + this.center.x;
  }
  z(cell: number): number {
    return (Math.floor(cell / this.width) + 0.5) * this.cellSize - this.ground.depth / 2 + this.center.z;
  }
  /** Navigation domain only. Exact physical admission uses the shared solid bake/hull registry. */
  contains(x: number, z: number, radius = 0): boolean {
    return (
      (!this.mask || this.mask(x, z)) &&
      Math.abs(x - this.center.x) + radius < this.ground.width / 2 &&
      Math.abs(z - this.center.z) + radius < this.ground.depth / 2
    );
  }
  clear(x: number, z: number, radius = 0, rounded = false, ignoreBlocker?: number): boolean {
    if (!this.contains(x, z, radius)) return false;
    if (!this.routeBuckets.size && !this.blockers.size) return true;
    const cellX = Math.floor(x / 4),
      cellZ = Math.floor(z / 4);
    const walls = this.routeBuckets.get(cellX)?.get(cellZ);
    if (walls)
      for (const w of walls)
        if (
          rounded || w.navFootprint
            ? this.intersects(w, x, z, radius, rounded)
            : Math.abs(x - w.x) < w.halfX + radius && Math.abs(z - w.z) < w.halfZ + radius
        )
          return false;
    const blockers = this.blockerBuckets.get(cellX)?.get(cellZ);
    if (blockers) {
      // Corpse sweeps and ordinary moves have no ignored blocker. Values avoid
      // allocating an entry pair for every obstacle in every sampled substep.
      if (ignoreBlocker === undefined) {
        for (const w of blockers.values())
          if (
            rounded || w.navFootprint
              ? this.intersects(w, x, z, radius, rounded)
              : Math.abs(x - w.x) < w.halfX + radius && Math.abs(z - w.z) < w.halfZ + radius
          )
            return false;
      } else
        for (const [id, w] of blockers)
          if (
            id !== ignoreBlocker &&
            (rounded || w.navFootprint
              ? this.intersects(w, x, z, radius, rounded)
              : Math.abs(x - w.x) < w.halfX + radius && Math.abs(z - w.z) < w.halfZ + radius)
          )
            return false;
    }
    return true;
  }
  /** Deepest wall-margin overlap; reviewed hulls use circular capsule corners. Infinity outside the navigation domain. */
  private penetration(x: number, z: number, radius: number): number {
    if (!this.contains(x, z, radius)) return Infinity;
    const cellX = Math.floor(x / 4),
      cellZ = Math.floor(z / 4);
    let deepest = 0;
    const visit = (w: Wall) => {
      const f = w.navFootprint,
        c = dCos(f?.yaw ?? 0),
        s = dSin(f?.yaw ?? 0),
        dx = x - (f?.x ?? w.x),
        dz = z - (f?.z ?? w.z);
      const ox = (f?.halfX ?? w.halfX) + radius - Math.abs(dx * c - dz * s),
        oz = (f?.halfZ ?? w.halfZ) + radius - Math.abs(dx * s + dz * c);
      if (ox > 0 && oz > 0) {
        const outsideX = Math.max(0, radius - ox),
          outsideZ = Math.max(0, radius - oz);
        const depth = f && (outsideX || outsideZ) ? radius - dHypot(outsideX, outsideZ) : Math.min(ox, oz);
        deepest = Math.max(deepest, depth);
      }
    };
    for (const w of this.routeBuckets.get(cellX)?.get(cellZ) ?? []) visit(w);
    for (const w of this.blockerBuckets.get(cellX)?.get(cellZ)?.values() ?? []) visit(w);
    return deepest;
  }
  private intersects(w: Wall, x: number, z: number, radius: number, rounded = true): boolean {
    const f = w.navFootprint,
      c = dCos(f?.yaw ?? 0),
      s = dSin(f?.yaw ?? 0),
      px = x - (f?.x ?? w.x),
      pz = z - (f?.z ?? w.z);
    const dx = Math.abs(px * c - pz * s),
      dz = Math.abs(px * s + pz * c),
      hx = f?.halfX ?? w.halfX,
      hz = f?.halfZ ?? w.halfZ;
    if (dx >= hx + radius || dz >= hz + radius) return false;
    if (!rounded && !f) return true;
    // Match the circular capsule footprint at box corners, rather than a square
    // dilation that can declare a valid Rapier position trapped inside a wall.
    const outsideX = Math.max(0, dx - hx),
      outsideZ = Math.max(0, dz - hz);
    return radius === 0 || outsideX * outsideX + outsideZ * outsideZ < radius * radius;
  }
  /** Exact solid query over the existing bake buckets; no second static collision world.
   * Buckets already include a 2 m body margin. Larger footprints visit adjoining buckets. */
  visitSolids(x: number, z: number, radius: number, visit: (wall: Wall, id: string) => void): void {
    if (!this.buckets.size && !this.blockers.size) return;
    const reach = Math.max(0, radius - 2),
      seen = reach ? new Set<Wall>() : null;
    for (let cx = Math.floor((x - reach) / 4); cx <= Math.floor((x + reach) / 4); cx++)
      for (let cz = Math.floor((z - reach) / 4); cz <= Math.floor((z + reach) / 4); cz++) {
        for (const w of this.buckets.get(cx)?.get(cz) ?? [])
          if (!seen?.has(w)) {
            seen?.add(w);
            visit(w, this.wallIds.get(w)!);
          }
        for (const [id, w] of this.blockerBuckets.get(cx)?.get(cz) ?? [])
          if (!seen?.has(w)) {
            seen?.add(w);
            visit(w, `blocker:${id}`);
          }
      }
  }
  private readonly wallIds = new WeakMap<Wall, string>();
  private indexWalls(): void {
    this.revision++;
    this.walls.forEach((wall, i) => this.wallIds.set(wall, `static:${i}`));
    // Both indexes borrow the same authored walls. Route queries keep their
    // original ground-height subset; contact queries also inspect raised solids.
    const index = (walls: readonly Wall[], buckets: typeof this.buckets) => {
      buckets.clear();
      for (const wall of walls)
        for (let z = Math.floor((wall.z - wall.halfZ - 2) / 4); z <= Math.floor((wall.z + wall.halfZ + 2) / 4); z++)
          for (let x = Math.floor((wall.x - wall.halfX - 2) / 4); x <= Math.floor((wall.x + wall.halfX + 2) / 4); x++) {
            let column = buckets.get(x);
            if (!column) buckets.set(x, (column = new Map()));
            let bucket = column.get(z);
            if (!bucket) column.set(z, (bucket = []));
            bucket.push(wall);
          }
    };
    index(this.walls, this.buckets);
    index(
      this.walls.filter(w => w.navBlocker || (w.y - w.halfY < 1.8 && w.y + w.halfY > 0.05)),
      this.routeBuckets,
    );
  }
  /** The same walls, live blockers and mask baked for a wider body (E32 Mega Alpha); the caller forwards later blocker changes. */
  withClearance(clearance: number): NavGrid {
    const grid = new NavGrid(this.ground, this.walls, clearance, this.center, this.mask, this.cellSize);
    grid.movementCost = this.movementCost;
    for (const [id, wall] of this.blockers) grid.setBlocker(id, wall, true);
    return grid;
  }
  rebake(): void {
    this.playerRoutes = null;
    this.reachMemo = null;
    this.previousReachMemo = null;
    this.reachComplete = false;
    this.reachComponent = null;
    this.indexWalls();
    this.nearestBlockers.clear();
    this.blockerGeometry.clear();
    for (const [id, wall] of this.blockers) {
      this.nearestBlockers.set(id, { x: wall.x, z: wall.z, halfX: wall.halfX, halfZ: wall.halfZ });
      this.blockerGeometry.set(id, NavGrid.geometryKey(wall));
    }
    this.bake();
    this.target = -1;
    this.searching = false;
    this.head = this.tail = 0;
    this.nearestMemo.length = 0;
  }
  /** Stream windows keep their bounded search buffers while their global origin changes. */
  recenter(center: { x: number; z: number }): void {
    this.center.x = center.x;
    this.center.z = center.z;
    this.reach.active = false;
    this.reach.key = -1;
    this.rebake();
  }
  /** E11 doors and broken props invalidate only their affected cells and cached searches. */
  setBlocker(id: number, wall: Wall, blocked: boolean): void {
    this.revision++;
    this.playerRoutes?.setBlocker(id, this.playerWall(wall), blocked);
    this.reachMemo = null;
    this.previousReachMemo = null;
    this.reachComplete = false;
    this.reachComponent = null;
    const previousBounds = this.nearestBlockers.get(id);
    const geometry = blocked ? NavGrid.geometryKey(wall) : '';
    if (blocked) {
      // Checkpoint restores re-announce hundreds of unchanged walls: the baked cells already match, so only refresh the references and caches.
      if (NavGrid.fastReannounce && previousBounds && this.blockerGeometry.get(id) === geometry && this.blockers.has(id)) {
        this.blockers.set(id, wall);
        this.indexBlocker(id, wall, wall);
        this.target = -1;
        this.searching = false;
        this.invalidateNearest(wall);
        return;
      }
      this.blockerGeometry.set(id, geometry);
    } else this.blockerGeometry.delete(id);
    if (previousBounds) this.indexBlocker(id, previousBounds);
    if (blocked) {
      this.blockers.set(id, wall);
      this.indexBlocker(id, wall, wall);
    } else this.blockers.delete(id);
    // Keep old bounds even when the caller mutates its retained wall object in place.
    if (blocked) this.nearestBlockers.set(id, { x: wall.x, z: wall.z, halfX: wall.halfX, halfZ: wall.halfZ });
    else this.nearestBlockers.delete(id);
    if (previousBounds) this.updateBlockerCells(previousBounds);
    this.updateBlockerCells(wall);
    this.target = -1;
    this.searching = false;
    if (previousBounds) this.invalidateNearest(previousBounds);
    this.invalidateNearest(wall);
  }
  /** Live furniture uses the same local 4 m broad phase as static walls. */
  private indexBlocker(id: number, bounds: Pick<Wall, 'x' | 'z' | 'halfX' | 'halfZ'>, wall?: Wall): void {
    for (let x = Math.floor((bounds.x - bounds.halfX - 2) / 4); x <= Math.floor((bounds.x + bounds.halfX + 2) / 4); x++) {
      let column = this.blockerBuckets.get(x);
      if (!column && wall) this.blockerBuckets.set(x, (column = new Map()));
      if (!column) continue;
      for (let z = Math.floor((bounds.z - bounds.halfZ - 2) / 4); z <= Math.floor((bounds.z + bounds.halfZ + 2) / 4); z++) {
        let bucket = column.get(z);
        if (wall) {
          if (!bucket) column.set(z, (bucket = new Map()));
          bucket.set(id, wall);
        } else {
          bucket?.delete(id);
          if (!bucket?.size) column.delete(z);
        }
      }
      if (!column.size) this.blockerBuckets.delete(x);
    }
  }
  private invalidateNearest(wall: Pick<Wall, 'x' | 'z' | 'halfX' | 'halfZ'>): void {
    for (let i = this.nearestMemo.length - 1; i >= 0; i--) {
      const memo = this.nearestMemo[i];
      // nearestCell searches six cells in each direction; include rounding to the candidate's centre
      // and both baked clearance and the query's segment radius. Distant walls cannot change its answer.
      const pad = 7 * this.cellSize + Math.max(this.clearance, memo.r);
      if (Math.abs(memo.x - wall.x) <= wall.halfX + pad && Math.abs(memo.z - wall.z) <= wall.halfZ + pad) this.nearestMemo.splice(i, 1);
    }
  }
  private updateBlockerCells(wall: Pick<Wall, 'x' | 'z' | 'halfX' | 'halfZ'>): void {
    const pad = this.clearance + this.cellSize;
    const x0 = Math.max(0, Math.floor((wall.x - wall.halfX - pad - this.center.x + this.ground.width / 2) / this.cellSize));
    const x1 = Math.min(this.width - 1, Math.ceil((wall.x + wall.halfX + pad - this.center.x + this.ground.width / 2) / this.cellSize));
    const z0 = Math.max(0, Math.floor((wall.z - wall.halfZ - pad - this.center.z + this.ground.depth / 2) / this.cellSize));
    const z1 = Math.min(this.depth - 1, Math.ceil((wall.z + wall.halfZ + pad - this.center.z + this.ground.depth / 2) / this.cellSize));
    for (let z = z0; z <= z1; z++)
      for (let x = x0; x <= x1; x++) {
        const cell = z * this.width + x;
        this.blocked[cell] = Number(!this.clear(this.x(cell), this.z(cell), this.clearance));
      }
  }
  visible(from: { x: number; z: number }, to: { x: number; z: number }, radius: number): boolean {
    if (!this.mask && !this.walls.length && !this.blockers.size) return this.clear(to.x, to.z, radius);
    const dx = to.x - from.x,
      dz = to.z - from.z,
      steps = Math.ceil(dHypot(dx, dz) / 0.2);
    if (!this.clear(to.x, to.z, radius)) return false;
    // The outer ground is convex: endpoint clearance covers the complete ray.
    if (
      Math.abs(from.x - this.center.x) + radius >= this.ground.width / 2 ||
      Math.abs(from.z - this.center.z) + radius >= this.ground.depth / 2
    )
      return false;
    const divisor = Math.max(1, steps);
    // A segment contained in one bucket needs neither a Set nor query closures.
    const startX = Math.floor(from.x / 4),
      startZ = Math.floor(from.z / 4);
    if (startX === Math.floor(to.x / 4) && startZ === Math.floor(to.z / 4)) {
      if (this.mask)
        for (let i = 0; i <= steps; i++) if (!this.mask(from.x + (dx * i) / divisor, from.z + (dz * i) / divisor)) return false;
      const bucket = this.routeBuckets.get(startX)?.get(startZ);
      if (bucket) for (const wall of bucket) if (segmentIntersectsWall(wall, from, to, dx, dz, radius)) return false;
      const blockers = this.blockerBuckets.get(startX)?.get(startZ);
      if (blockers) for (const wall of blockers.values()) if (segmentIntersectsWall(wall, from, to, dx, dz, radius)) return false;
      return true;
    }
    const walls = new Set<Wall>();
    // Test each new candidate immediately: a blocked segment need not visit
    // the remaining cells or materialize their walls before returning false.

    const collect = (x: number, z: number): boolean => {
      const bucket = this.routeBuckets.get(x)?.get(z);
      if (bucket)
        for (const wall of bucket) {
          if (walls.has(wall)) continue;
          walls.add(wall);
          if (segmentIntersectsWall(wall, from, to, dx, dz, radius)) return true;
        }
      const blockers = this.blockerBuckets.get(x)?.get(z);
      if (blockers)
        for (const wall of blockers.values()) {
          if (walls.has(wall)) continue;
          walls.add(wall);
          if (segmentIntersectsWall(wall, from, to, dx, dz, radius)) return true;
        }
      return false;
    };
    if (!this.mask) {
      // Empty streamed terrain needs only the crossed broad-phase cells. Exact slab tests
      // still cover every candidate; no fixed-distance samples can skip a narrow corner.
      let x = Math.floor(from.x / 4),
        z = Math.floor(from.z / 4);
      const endX = Math.floor(to.x / 4),
        endZ = Math.floor(to.z / 4),
        sx = Math.sign(dx),
        sz = Math.sign(dz);
      let nextX = dx ? ((x + (sx > 0 ? 1 : 0)) * 4 - from.x) / dx : Infinity;
      let nextZ = dz ? ((z + (sz > 0 ? 1 : 0)) * 4 - from.z) / dz : Infinity;
      const deltaX = dx ? 4 / Math.abs(dx) : Infinity,
        deltaZ = dz ? 4 / Math.abs(dz) : Infinity;
      for (;;) {
        if (collect(x, z)) return false;
        if (x === endX && z === endZ) break;
        // Rounding at an endpoint boundary must never advance an already completed axis.
        if (x === endX) nextX = Infinity;
        if (z === endZ) nextZ = Infinity;
        if (nextX < nextZ) {
          x += sx;
          nextX += deltaX;
        } else if (nextZ < nextX) {
          z += sz;
          nextZ += deltaZ;
        } else {
          x += sx;
          z += sz;
          nextX += deltaX;
          nextZ += deltaZ;
        }
      }
    } else {
      let previousX = Infinity,
        previousZ = Infinity;
      for (let i = 0; i <= steps; i++) {
        const x = from.x + (dx * i) / divisor,
          z = from.z + (dz * i) / divisor;
        if (!this.mask(x, z)) return false;
        const bucketX = Math.floor(x / 4),
          bucketZ = Math.floor(z / 4);
        if (bucketX !== previousX || bucketZ !== previousZ) {
          if (collect(bucketX, bucketZ)) return false;
          previousX = bucketX;
          previousZ = bucketZ;
        }
      }
    }

    return true;
  }
  /** Sweeps movement in subcell increments; axis fallback slides around collider corners. */
  move(position: { x: number; z: number }, dx: number, dz: number, radius: number, capsule = false): void {
    // Keep substeps in numeric locals. Shared callers pass many transform
    // shapes; publishing each substep boxes coordinates on that hot path.
    let x = position.x,
      z = position.z;
    // This square is strictly inside the 0.2 m step circle. Its common small
    // moves have exactly one substep, without a hypotenuse calculation.
    const count = Math.abs(dx) <= 0.125 && Math.abs(dz) <= 0.125 ? 1 : Math.max(1, Math.ceil(dHypot(dx, dz) / 0.2));
    dx /= count;
    dz /= count;
    // Rapier contact or crowd pushes can leave a body inside the grid's conservative margin.
    // Recover enough clearance to slide out instead of rejecting every step along the face.
    // Checked only once a step is refused, so free movement costs nothing extra.
    let touched = false,
      rounded = false,
      wedged = Infinity;
    for (let i = 0; i < count; i++) {
      if (this.clear(x + dx, z + dz, radius, rounded)) {
        x += dx;
        z += dz;
        continue;
      }
      if (!touched) {
        touched = true;
        if (!this.clear(x, z, radius)) {
          // Rapier's capsule fits beside box corners that the square grid margin rejects.
          // Recover using its circular footprint first, retaining the full body radius;
          // shallow contact corrections still use the smallest bounded margin cut.
          rounded = capsule && this.clear(x, z, radius, true);
          let fit: number | undefined;
          if (!rounded)
            for (const cut of marginSteps) {
              if (cut < radius && this.clear(x, z, radius - cut, capsule)) {
                fit = cut;
                break;
              }
            }
          if (rounded || fit !== undefined) {
            if (fit !== undefined) radius -= fit;
            rounded = capsule;
            i--;
            continue;
          }
          // A body shoved deeper than the largest margin cut (the corgi pressed 0.12 m into a kerb blocker by
          // a crowd) refused every step, outward ones included, and stood wedged for good. Accept steps that do not push it
          // further in, so it can slide along the face and out; inward steps stay refused.
          wedged = this.penetration(x, z, radius);
        }
      }
      if (Number.isFinite(wedged)) {
        const both = this.penetration(x + dx, z + dz, radius);
        if (both <= wedged) {
          x += dx;
          z += dz;
          wedged = both;
          continue;
        }
        const alongX = this.penetration(x + dx, z, radius);
        if (alongX <= wedged) {
          x += dx;
          wedged = alongX;
        }
        const alongZ = this.penetration(x, z + dz, radius);
        if (alongZ <= wedged) {
          z += dz;
          wedged = alongZ;
        }
        continue;
      }
      if (this.clear(x + dx, z, radius, rounded)) x += dx;
      if (this.clear(x, z + dz, radius, rounded)) z += dz;
    }
    position.x = x;
    position.z = z;
  }
  private neighbor(cell: number, direction: number): number {
    const x = cell % this.width,
      z = Math.floor(cell / this.width);
    return direction === 0
      ? x > 0
        ? cell - 1
        : -1
      : direction === 1
        ? x + 1 < this.width
          ? cell + 1
          : -1
        : direction === 2
          ? z > 0
            ? cell - this.width
            : -1
          : z + 1 < this.depth
            ? cell + this.width
            : -1;
  }
  /** Reverse BFS for groups >20. Never exceeds the supplied expansion budget in one tick. */
  flow(x: number, z: number, budget: number): void {
    // The courier can fit closer to geometry than the grid's obstacle clearance.
    const target = this.nearestCell(x, z);
    if (target !== this.target) {
      this.target = target;
      this.distance.fill(-1);
      this.head = this.tail = 0;
      if (target >= 0 && !this.blocked[target]) {
        this.distance[target] = 0;
        this.queue[this.tail++] = target;
      }
    }
    this.expansions = 0;
    while (this.head < this.tail && this.expansions++ < budget) {
      const cell = this.queue[this.head++];
      for (let d = 0; d < 4; d++) {
        const n = this.neighbor(cell, d);
        if (n >= 0 && !this.blocked[n] && this.distance[n] < 0) {
          this.distance[n] = this.distance[cell] + 1;
          this.queue[this.tail++] = n;
        }
      }
    }
    this.expansions = Math.min(this.expansions, budget);
  }
  flowNext(cell: number): number {
    if (cell < 0 || this.distance[cell] <= 0) return cell;
    let next = cell;
    for (let d = 0; d < 4; d++) {
      const n = this.neighbor(cell, d);
      if (n >= 0 && this.distance[n] >= 0 && this.distance[n] < this.distance[next]) next = n;
    }
    return next;
  }
  private readonly flowAhead = new Int32Array(8);
  private readonly flowPoint = { x: 0, z: 0 };
  /** Motion has inertia: steering at the next half-metre cell either crawls or
   * overshoots it. Look along the same flow route, stopping before cover, so
   * actors can carry their normal pace down a clear leg and brake at a turn. */
  flowWaypoint(cell: number, from: { x: number; z: number }, radius: number): number {
    let count = 0,
      next = cell;
    while (count < this.flowAhead.length) {
      const candidate = this.flowNext(next);
      if (candidate < 0 || candidate === next) break;
      this.flowAhead[count++] = next = candidate;
    }
    for (let i = count - 1; i >= 0; i -= i > 1 ? 2 : 1) {
      const candidate = this.flowAhead[i];
      this.flowPoint.x = this.x(candidate);
      this.flowPoint.z = this.z(candidate);
      if (this.visible(from, this.flowPoint, radius)) return candidate;
    }
    return count ? this.flowAhead[0] : cell;
  }
  private push(cell: number, score: number): void {
    let index = this.heap.length;
    this.heap.push(cell, score);
    while (index > 0) {
      const parent = ((index - 2) >> 2) * 2;
      if (this.heap[parent + 1] <= score) break;
      this.heap[index] = this.heap[parent];
      this.heap[index + 1] = this.heap[parent + 1];
      index = parent;
    }
    this.heap[index] = cell;
    this.heap[index + 1] = score;
  }
  private pop(): number {
    const cell = this.heap[0],
      score = this.heap.pop()!,
      item = this.heap.pop()!;
    if (this.heap.length) {
      let index = 0;
      while (index * 2 + 2 < this.heap.length) {
        let next = index * 2 + 2;
        if (next + 2 < this.heap.length && this.heap[next + 3] < this.heap[next + 1]) next += 2;
        if (this.heap[next + 1] >= score) break;
        this.heap[index] = this.heap[next];
        this.heap[index + 1] = this.heap[next + 1];
        index = next;
      }
      this.heap[index] = item;
      this.heap[index + 1] = score;
    }
    return cell;
  }
  /** Shared string-pulled route: skip all visible waypoints, so actors do not zig-zag on the grid. */
  /** `nearest`: when the target is unreachable (a click into a fenced yard), route to the reachable cell closest to it. */
  steer(
    position: { x: number; z: number },
    target: { x: number; z: number },
    route: { path: number[]; goal: number; pathIndex: number; hold?: number },
    radius: number,
    waypoint: { x: number; z: number },
    budget = 1600,
    nearest = false,
    lookAheadCells = 40,
  ): boolean {
    if (nearest && this.playerMask)
      return this.forPlayer(radius).steer(position, target, route, radius, waypoint, budget, nearest, lookAheadCells);
    if (nearest && this.playerBounds) {
      const b = this.playerBounds,
        margin = Math.max(radius, this.clearance);
      target = {
        x: Math.max(b.x0 + margin, Math.min(b.x1 - margin, target.x)),
        z: Math.max(b.z0 + margin, Math.min(b.z1 - margin, target.z)),
      };
    }
    // Budgeted NPC steering skips the direct sweep to far targets (a 100 m refuge line test per agent per tick); the
    // routed look-ahead below covers them.
    const far = Number.isFinite(budget) && Math.abs(target.x - position.x) + Math.abs(target.z - position.z) > 30;
    if (!far && this.visible(position, target, radius)) {
      route.path.length = 0;
      route.goal = -1;
      Object.assign(waypoint, target);
      return true;
    }
    const to = this.nearestCell(target.x, target.z, radius);
    if (to !== route.goal || route.pathIndex >= route.path.length) {
      let from = this.nearestCell(position.x, position.z, radius);
      // A closest cell across a collider corner is not a reachable starting point.
      if (from >= 0 && !this.visible(position, { x: this.x(from), z: this.z(from) }, radius)) {
        let distance = Infinity;
        from = -1;
        for (let dz = -3; dz <= 3; dz++)
          for (let dx = -3; dx <= 3; dx++) {
            const cell = this.cell(position.x + dx * this.cellSize, position.z + dz * this.cellSize);
            if (cell < 0 || this.blocked[cell]) continue;
            const point = { x: this.x(cell), z: this.z(cell) },
              d = (point.x - position.x) ** 2 + (point.z - position.z) ** 2;
            if (d < distance && this.visible(position, point, radius)) {
              from = cell;
              distance = d;
            }
          }
      }
      if (!(nearest ? this.reachPath(from, target, route.path, budget) : this.path(from, to, route.path, budget))) return false;
      // Align with that visible start before rounding the first corner.
      if (from >= 0) route.path.unshift(from);
      route.goal = to;
      route.pathIndex = 0;
      route.hold = 0;
    }
    while (
      route.pathIndex < route.path.length &&
      dHypot(position.x - this.x(route.path[route.pathIndex]), position.z - this.z(route.path[route.pathIndex])) < 0.12
    ) {
      const next = route.path[route.pathIndex + 1];
      if (next !== undefined && !this.visible(position, { x: this.x(next), z: this.z(next) }, radius)) break;
      route.pathIndex++;
    }
    // Look ahead a bounded window: line tests over a whole cross-district path cost ~30 ms per call.
    // NPC steering (finite budget) samples the window coarsely: forty line tests per agent per tick dominated crowded
    // scenes (E20 rescue: ~16 ms/tick); bots and vehicles (infinite budget) keep the exact farthest-visible node.
    if (Number.isFinite(budget)) {
      // Walking the straight segment toward the chosen node keeps it visible: re-run the look-ahead every fourth tick.
      if (route.hold && route.pathIndex < route.path.length) {
        route.hold--;
        waypoint.x = this.x(route.path[route.pathIndex]);
        waypoint.z = this.z(route.path[route.pathIndex]);
        return true;
      }
      const last = route.path.length - 1;
      let above = Math.min(last, route.pathIndex + lookAheadCells) + 1;
      for (const k of lookAhead) {
        const i = Math.min(last, route.pathIndex + k);
        if (i >= above) continue;
        waypoint.x = this.x(route.path[i]);
        waypoint.z = this.z(route.path[i]);
        if (this.visible(position, waypoint, radius)) {
          // Bisect between the visible sample and the blocked one above it, so corners are cut (nearly) as tightly as
          // the exact scan at a few extra line tests.
          let lo = i,
            hi = above;
          while (hi - lo > 1) {
            const mid = (lo + hi) >> 1;
            waypoint.x = this.x(route.path[mid]);
            waypoint.z = this.z(route.path[mid]);
            if (this.visible(position, waypoint, radius)) lo = mid;
            else hi = mid;
          }
          waypoint.x = this.x(route.path[lo]);
          waypoint.z = this.z(route.path[lo]);
          route.pathIndex = lo;
          route.hold = 3;
          return true;
        }
        above = i;
      }
      route.goal = -1;
      return false;
    }
    for (let i = Math.min(route.path.length - 1, route.pathIndex + lookAheadCells); i >= route.pathIndex; i--) {
      waypoint.x = this.x(route.path[i]);
      waypoint.z = this.z(route.path[i]);
      if (this.visible(position, waypoint, radius)) {
        route.pathIndex = i;
        return true;
      }
    }
    route.goal = -1;
    return false;
  }
  private reachParent: Int32Array | null = null;
  private reachQueue: Int32Array | null = null;
  private reachSeen: Uint32Array | null = null;
  private reachStamp = 0;
  private reachMemo: ReachMemo | null = null;
  private previousReachMemo: ReachMemo | null = null;
  private reachComplete = false;
  private reachComponent: Uint8Array | null = null;
  private reachDepth: Int32Array | null = null;
  private readonly reach = {
    active: false,
    key: -1,
    from: -1,
    tx: 0,
    tz: 0,
    head: 0,
    tail: 0,
    best: -1,
    bestD: Infinity,
    far: -1,
    farD: Infinity,
    stamp: 0,
  };
  /** A local lower bound is enough to prove the nearest walkable cell without flooding the district.
   * If an unchecked cell could be closer, retain the full search. Connectivity and BFS tie order stay with reachPath. */
  private nearestReachDistance(tx: number, tz: number, minDepth = 0, component?: Uint8Array): number {
    const cx = Math.max(0, Math.min(this.width - 1, Math.floor(tx))),
      cz = Math.max(0, Math.min(this.depth - 1, Math.floor(tz)));
    for (let radius = minDepth || 2; radius <= 32; radius *= 2) {
      const x0 = Math.max(0, cx - radius),
        x1 = Math.min(this.width - 1, cx + radius);
      const z0 = Math.max(0, cz - radius),
        z1 = Math.min(this.depth - 1, cz + radius);
      let best = Infinity;
      for (let z = z0; z <= z1; z++)
        for (let x = x0; x <= x1; x++) {
          const cell = z * this.width + x;
          if (
            !this.blocked[cell] &&
            (!component || component[cell]) &&
            !(minDepth && this.reachSeen![cell] === this.reach.stamp && this.reachDepth![cell] < minDepth)
          )
            best = Math.min(best, (x - tx) ** 2 + (z - tz) ** 2);
        }
      const dx = Math.max(0, Math.min(this.width - 1, tx)) - tx,
        dz = Math.max(0, Math.min(this.depth - 1, tz)) - tz;
      const outside = Math.min(
        x0 > 0 ? (x0 - 1 - tx) ** 2 + dz ** 2 : Infinity,
        x1 < this.width - 1 ? (x1 + 1 - tx) ** 2 + dz ** 2 : Infinity,
        z0 > 0 ? (z0 - 1 - tz) ** 2 + dx ** 2 : Infinity,
        z1 < this.depth - 1 ? (z1 + 1 - tz) ** 2 + dx ** 2 : Infinity,
      );
      if (Number.isFinite(best) && best <= outside) return best;
    }
    return -1;
  }
  /** Player route (E19 QA1-02): a breadth-first flood from the player's cell (own workspace, never starved by
   * the crowd's shared A*), time-sliced at `budget` cells per call so no click costs a frame (~1–4 ms for a full
   * district flood on desktop otherwise). The goal is the reachable cell closest to the click (the click when
   * reachable; early exit). Returns true with `result` filled when done, false while still flooding. */
  reachPath(from: number, target: { x: number; z: number }, result: number[], budget = Infinity): boolean {
    // Bots can request the same unreachable destination every tick from the
    // same start cell. Reuse that exact completed answer until topology changes.
    // Budgeted player searches still expand on their original tick schedule.
    const cacheable = budget === Infinity && !this.reach.active;
    const memo =
      cacheable && [this.reachMemo, this.previousReachMemo].find(m => m && m.from === from && m.x === target.x && m.z === target.z);
    if (memo) {
      if (memo !== this.reachMemo) {
        this.previousReachMemo = this.reachMemo;
        this.reachMemo = memo;
      }
      result.length = 0;
      for (const cell of memo.path) result.push(cell);
      return true;
    }
    const count = this.width * this.depth,
      r = this.reach;
    // A complete flood's queue/parents/depths are independent of its target.
    // Scan that same BFS order for a new click without expanding it again.
    const reuse = cacheable && this.reachComplete && r.from === from,
      completeTail = r.tail;
    this.reachParent ??= new Int32Array(count);
    this.reachQueue ??= new Int32Array(count);
    this.reachSeen ??= new Uint32Array(count);
    this.reachDepth ??= new Int32Array(count);
    const parent = this.reachParent,
      queue = this.reachQueue,
      seen = this.reachSeen,
      depth = this.reachDepth;
    const key = this.cell(target.x, target.z);
    if (!r.active || r.key !== key) {
      if (from < 0 || this.blocked[from]) {
        r.active = false;
        result.length = 0;
        return false;
      }
      Object.assign(r, {
        active: true,
        key,
        from,
        head: 0,
        tail: 0,
        best: from,
        bestD: Infinity,
        far: -1,
        farD: Infinity,
        stamp: ++this.reachStamp,
        tx: (target.x - this.center.x + this.ground.width / 2) / this.cellSize - 0.5,
        tz: (target.z - this.center.z + this.ground.depth / 2) / this.cellSize - 0.5,
      });
      if (reuse) r.tail = completeTail;
      else {
        this.reachComplete = false;
        seen[from] = r.stamp;
        parent[from] = -1;
        depth[from] = 0;
        queue[r.tail++] = from;
      }
    }
    // Only unbounded, ordinary queries may finish early. Budgeted clicks keep their
    // original tick schedule; exact player destinations still require a clear segment.
    const component = this.reachComponent?.[from] ? this.reachComponent : undefined;
    const nearest =
      cacheable && !this.exactPlayerDestination && !this.playerBounds ? this.nearestReachDistance(r.tx, r.tz, 0, component) : -1;
    let steps = 0,
      done = false,
      nearestFar: number | undefined;
    while (r.head < r.tail) {
      if (steps++ >= budget) return false;
      const cell = queue[r.head++],
        x = cell % this.width,
        z = Math.floor(cell / this.width),
        d = (x - r.tx) ** 2 + (z - r.tz) ** 2;
      if (d < r.bestD) {
        r.bestD = d;
        r.best = cell;
      }
      // A player click needs a clear final segment, even when its closest grid cell lies behind a chair corner.
      if (this.exactPlayerDestination && d < 16 && this.visible({ x: this.x(cell), z: this.z(cell) }, target, this.clearance)) {
        r.best = cell;
        done = true;
        break;
      }
      if (!this.exactPlayerDestination && d < 0.5 && depth[cell] >= 4) {
        done = true;
        break;
      } // the click itself is reachable: no need to flood the district
      if (depth[cell] >= 8 && d < r.farD) {
        r.farD = d;
        r.far = cell;
      }
      // The first minimum in BFS order is the same answer as a complete flood.
      // Preserve the distant-click fallback when the nearest cell is beside the start.
      if (r.bestD === nearest && (depth[r.best] >= 4 || r.bestD <= 4)) {
        done = true;
        break;
      }
      if (!reuse && r.bestD === nearest && depth[r.best] < 4 && r.bestD > 4 && depth[cell] >= 8) {
        // BFS has discovered every cell fewer than eight steps away. Exclude
        // those from the same bound to prove the original slide-along-wall answer.
        nearestFar ??= this.nearestReachDistance(r.tx, r.tz, 8, component);
        if (r.farD === nearestFar) {
          done = true;
          break;
        }
      }
      if (reuse) continue;
      for (let k = 0; k < 4; k++) {
        const n =
          k === 0
            ? x > 0
              ? cell - 1
              : -1
            : k === 1
              ? x + 1 < this.width
                ? cell + 1
                : -1
              : k === 2
                ? z > 0
                  ? cell - this.width
                  : -1
                : z + 1 < this.depth
                  ? cell + this.width
                  : -1;
        if (
          n >= 0 &&
          !this.blocked[n] &&
          seen[n] !== r.stamp &&
          (!this.playerBounds || this.insidePlayerBounds(this.x(n), this.z(n), this.clearance))
        ) {
          seen[n] = r.stamp;
          parent[n] = cell;
          depth[n] = depth[cell] + 1;
          queue[r.tail++] = n;
        }
      }
    }
    this.reachComplete = reuse || (cacheable && !done && r.head === r.tail);
    if (this.reachComplete && !component) {
      // Membership survives a moving start; parents/depths do not. Cache only
      // completed floods, and discard the mask whenever topology changes.
      this.reachComponent ??= new Uint8Array(count);
      this.reachComponent.fill(0);
      for (let i = 0; i < r.tail; i++) this.reachComponent[queue[i]] = 1;
    }
    // Repeated clicks behind the same fence must still make progress: when the closest reachable spot is where
    // the player already stands, take the closest one at least 4 m of walking away (slides along the fence and
    // around its end, toward the click).
    let best = r.best;
    if (!(this.exactPlayerDestination && done) && depth[best] < 4 && r.far >= 0 && r.bestD > 4) best = r.far;
    result.length = 0;
    for (let cell = best; cell !== r.from && cell >= 0; cell = parent[cell]) result.push(cell);
    result.reverse();
    r.active = false;
    r.key = -1;
    // The route begins at the flood's start cell (the player may have moved a few cells while it ran).
    if (r.from !== from && r.from >= 0) result.unshift(r.from);
    if (cacheable) {
      this.previousReachMemo = this.reachMemo;
      this.reachMemo = { from, x: target.x, z: target.z, path: result.slice() };
    }
    return true;
  }
  /** Cells the current (or last finished) A* search expanded in total, across resumed calls. */
  searchSize = 0;
  /** True while a budget-limited A* between these cells is still in progress (call `path` again to resume it). */
  pending(from: number, to: number): boolean {
    return this.searching && this.searchFrom === from && this.searchTo === to;
  }
  /**
   * Every walkable cell connected to `from` (4-neighbour, like `path`), as a 0/1 mask over the grid. A full flood with its own
   * buffers (never the shared A* or flow workspace), for one-off questions such as "which candidate spots can reach the
   * objective" where a budgeted `path` per candidate gives false "unreachable" answers over long distances.
   */
  reachableFrom(from: number): Uint8Array {
    const seen = new Uint8Array(this.width * this.depth);
    if (from < 0 || this.blocked[from]) return seen;
    const queue = new Int32Array(seen.length);
    let head = 0,
      tail = 0;
    seen[from] = 1;
    queue[tail++] = from;
    while (head < tail) {
      const cell = queue[head++];
      for (let d = 0; d < 4; d++) {
        const n = this.neighbor(cell, d);
        if (n >= 0 && !this.blocked[n] && !seen[n]) {
          seen[n] = 1;
          queue[tail++] = n;
        }
      }
    }
    return seen;
  }
  /**
   * Start cell for a route: the nearest walkable cell that is in straight reach of the body (`radius`), so an agent beside a
   * thin wall never starts on the cell behind it (same rule as `steer`). -1 when no walkable cell within 1.5 m is in reach
   * (the body stands in a slot narrower than the baked clearance: see `escapeCell`).
   */
  startCell(position: { x: number; z: number }, radius: number): number {
    const nearest = this.nearestCell(position.x, position.z);
    if (nearest < 0 || this.visible(position, { x: this.x(nearest), z: this.z(nearest) }, radius)) return nearest;
    let best = -1,
      distance = Infinity;
    for (let dz = -3; dz <= 3; dz++)
      for (let dx = -3; dx <= 3; dx++) {
        const cell = this.cell(position.x + dx * this.cellSize, position.z + dz * this.cellSize);
        if (cell < 0 || this.blocked[cell]) continue;
        const d = (this.x(cell) - position.x) ** 2 + (this.z(cell) - position.z) ** 2;
        if (d < distance && this.visible(position, { x: this.x(cell), z: this.z(cell) }, radius)) {
          best = cell;
          distance = d;
        }
      }
    return best;
  }
  /**
   * After a failed `path` search: the nearest walkable cell within `range` metres that the search never reached (outside the
   * start's pocket) and that the body (`radius`) can walk to in a straight line, or -1. A fence gap or porch alley narrower
   * than the baked clearance leaves a few isolated cells; this is the way out of them. `outsideSearch` false: any walkable cell
   * at least `minRange` away.
   */
  escapeCell(position: { x: number; z: number }, radius: number, range = 6, outsideSearch = true, minRange = 0): number {
    // E18: offsets nearest-first, stopping once no remaining cell can beat the best one; the line-of-sight test is the cost
    // (a follower off the crowd grid ran ~1000 of them per tick). Same answer as the full square scan.
    const n = Math.ceil(range / this.cellSize),
      offsets = this.escapeOffsets(n),
      slack = this.cellSize * Math.SQRT1_2;
    let best = -1,
      distance = range * range;
    for (let i = 0; i < offsets.length; i += 3) {
      const reach = Math.max(0, offsets[i + 2] - slack);
      if (reach * reach > distance) break;
      const cell = this.cell(position.x + offsets[i] * this.cellSize, position.z + offsets[i + 1] * this.cellSize);
      if (cell < 0 || this.blocked[cell] || (outsideSearch && this.pathSeen[cell] === this.pathStamp)) continue;
      const d = (this.x(cell) - position.x) ** 2 + (this.z(cell) - position.z) ** 2;
      if (
        (d < distance || (d === distance && cell < best)) &&
        d >= minRange * minRange &&
        this.visible(position, { x: this.x(cell), z: this.z(cell) }, radius)
      ) {
        best = cell;
        distance = d;
      }
    }
    return best;
  }
  private readonly escapeOffsetCache = new Map<number, Float64Array>();
  /** (dx, dz, metres) triples of the (2n+1)^2 square, nearest first. */
  private escapeOffsets(n: number): Float64Array {
    let offsets = this.escapeOffsetCache.get(n);
    if (!offsets) {
      const list: [number, number, number][] = [];
      for (let dz = -n; dz <= n; dz++) for (let dx = -n; dx <= n; dx++) list.push([dx, dz, dHypot(dx, dz) * this.cellSize]);
      list.sort((a, b) => a[2] - b[2] || a[1] - b[1] || a[0] - b[0]);
      this.escapeOffsetCache.set(n, (offsets = Float64Array.from(list.flat())));
    }
    return offsets;
  }
  private searchRevision = -1;
  private failRevision = -1;
  private failSize = 0;
  private failStamp = 0;
  private failSeen: Uint32Array | null = null;
  /** A large search that closed its whole start pocket without the goal (an unreachable run target retried every second). */
  private rememberPocket(): void {
    if (this.searchSize < 2000 || this.searchRevision !== this.revision) return;
    (this.failSeen ??= new Uint32Array(this.pathSeen.length)).set(this.pathSeen);
    this.failRevision = this.revision;
    this.failSize = this.searchSize;
    this.failStamp = this.pathStamp;
  }
  /** Budgeted A*; caller retries later if the tick budget is exhausted. Writes into a reused path array. */
  path(from: number, to: number, result: number[], budget: number): boolean {
    result.length = 0;
    this.expansions = 0;
    if (from < 0 || to < 0 || this.blocked[from] || this.blocked[to]) return false;
    // Each reused output array owns its unfinished request. Other callers may use
    // the shared workspace between retries without discarding this request's frontier.
    if (this.searchResult !== result) {
      if (this.searchResult && this.searching && this.searchRevision === this.revision) {
        // Multiple infected can switch this shared A* workspace every tick.
        // Reuse each route's snapshot buffers instead of allocating five arrays
        // for every switch during the roadblock cohort.
        const saved = this.interruptedPaths.get(this.searchResult) ?? this.interruptedPathPool.pop() ?? new PathSearch();
        this.interruptedPaths.set(this.searchResult, saved);
        this.park(saved);
      }
      this.searching = false;
      const saved = this.interruptedPaths.get(result);
      this.interruptedPaths.delete(result);
      if (saved && saved.from === from && saved.to === to && saved.revision === this.revision) this.rehydrate(saved);
      if (saved) this.interruptedPathPool.push(saved);
      this.searchResult = result;
    }
    const resuming = this.searching && this.searchRevision === this.revision && this.searchFrom === from && this.searchTo === to,
      fail = this.failSeen;
    if (
      !resuming &&
      fail &&
      this.failRevision === this.revision &&
      this.failSize < budget &&
      fail[from] === this.failStamp &&
      fail[to] !== this.failStamp
    ) {
      // perf-w5d: the grid is unchanged and the start lies in the pocket the last exhaustive search
      // closed without the goal. A fresh search would expand exactly that pocket again and fail; leave
      // the same visible state (visited cells for escapeCell, sizes) without repeating it.
      this.searchFrom = from;
      this.searchTo = to;
      this.searching = false;
      this.heap.length = 0;
      this.pathSeen.set(fail);
      this.pathStamp = this.failStamp;
      this.searchSize = this.expansions = this.failSize;
      return false;
    }
    if (!resuming) this.begin(from, to);
    const state = this.expand(from, to, result, budget);
    if (state === 'failed') this.rememberPocket();
    return state === 'found';
  }

  /** Start a fresh workspace search at `from`. */
  private begin(from: number, to: number): void {
    this.searchFrom = from;
    this.searchTo = to;
    this.searching = true;
    this.searchSize = 0;
    this.searchRevision = this.revision;
    this.searchCells.length = 0;
    this.searchCells.push(from);
    this.heap.length = 0;
    this.push(from, 0);
    // As with reachPath, stamp visited cells instead of clearing the entire district for each agent.
    this.pathStamp = (this.pathStamp + 1) >>> 0;
    if (!this.pathStamp) {
      this.pathSeen.fill(0);
      this.pathStamp = 1;
    }
    this.pathSeen[from] = this.pathStamp;
    this.cost[from] = 0;
    this.parent[from] = -1;
    this.open[from] = 1;
  }
  /** Copy the live workspace frontier into `saved`. */
  private park(saved: PathSearch): void {
    saved.from = this.searchFrom;
    saved.to = this.searchTo;
    saved.revision = this.searchRevision;
    saved.size = this.searchSize;
    saved.heap.length = 0;
    for (const value of this.heap) saved.heap.push(value);
    saved.cells.length = 0;
    saved.parents.length = 0;
    saved.costs.length = 0;
    saved.states.length = 0;
    for (const cell of this.searchCells) {
      saved.cells.push(cell);
      saved.parents.push(this.parent[cell]);
      saved.costs.push(this.cost[cell]);
      saved.states.push(this.open[cell]);
    }
  }
  /** Load a parked frontier back into the workspace under a fresh visit stamp. */
  private rehydrate(saved: PathSearch): void {
    this.searchFrom = saved.from;
    this.searchTo = saved.to;
    this.searchRevision = saved.revision;
    this.searchSize = saved.size;
    this.pathStamp = (this.pathStamp + 1) >>> 0;
    if (!this.pathStamp) {
      this.pathSeen.fill(0);
      this.pathStamp = 1;
    }
    this.heap.length = 0;
    for (const value of saved.heap) this.heap.push(value);
    this.searchCells.length = 0;
    for (let i = 0; i < saved.cells.length; i++) {
      const cell = saved.cells[i];
      this.searchCells.push(cell);
      this.pathSeen[cell] = this.pathStamp;
      this.parent[cell] = saved.parents[i];
      this.cost[cell] = saved.costs[i];
      this.open[cell] = saved.states[i];
    }
    this.searching = true;
  }
  /** Run the started workspace A* for up to `budget` expansions (`expansions` counts this call). */
  private expand(from: number, to: number, result: number[], budget: number): 'found' | 'failed' | 'partial' {
    const tx = to % this.width,
      tz = Math.floor(to / this.width);
    while (this.expansions < budget) {
      let best = -1;
      while (this.heap.length) {
        const candidate = this.pop();
        if (this.open[candidate] === 1) {
          best = candidate;
          break;
        }
      }
      if (best < 0) {
        this.searching = false;
        return 'failed';
      }
      this.expansions++;
      this.searchSize++;
      this.open[best] = 2;
      if (best === to) {
        this.searching = false;
        for (let cell = to; cell !== from; cell = this.parent[cell]) result.push(cell);
        result.reverse();
        return 'found';
      }
      // Decode the expanded cell once; all four neighbors and their heuristic
      // coordinates differ by one integer. Preserve the original L/R/U/D order.
      const x = best % this.width,
        z = Math.floor(best / this.width);
      for (let d = 0; d < 4; d++) {
        const nx = x + (d === 0 ? -1 : d === 1 ? 1 : 0),
          nz = z + (d === 2 ? -1 : d === 3 ? 1 : 0);
        if (nx < 0 || nx >= this.width || nz < 0 || nz >= this.depth) continue;
        const n = nz * this.width + nx;
        if (this.blocked[n]) continue;
        const cost = this.cost[best] + (this.movementCost?.(this.x(n), this.z(n)) ?? 1);
        if (this.pathSeen[n] !== this.pathStamp || (this.open[n] !== 2 && cost < this.cost[n])) {
          if (this.pathSeen[n] !== this.pathStamp) this.searchCells.push(n);
          this.pathSeen[n] = this.pathStamp;
          this.cost[n] = cost;
          this.parent[n] = best;
          this.open[n] = 1;
          this.push(n, cost + (Math.abs(nx - tx) + Math.abs(nz - tz)) * 1.00001);
        }
      }
    }
    return 'partial';
  }
  /**
   * Budgeted A* whose frontier is owned by the caller (one `PathSearch` per path request): resumes `s` when it holds
   * an unfinished search for the same (from, to) on this grid revision, else starts fresh; parks the frontier again
   * when the budget runs out. Shares the workspace with `path` without disturbing a parked `path` request. Not used by
   * the simulation yet (PathQueue scaffold, wave 3 K).
   */
  search(s: PathSearch, from: number, to: number, budget: number, out: number[]): 'found' | 'failed' | 'partial' {
    out.length = 0;
    this.expansions = 0;
    if (from < 0 || to < 0 || this.blocked[from] || this.blocked[to]) return 'failed';
    if (this.searchResult && this.searching && this.searchRevision === this.revision) {
      const saved = this.interruptedPaths.get(this.searchResult) ?? this.interruptedPathPool.pop() ?? new PathSearch();
      this.interruptedPaths.set(this.searchResult, saved);
      this.park(saved);
    }
    this.searchResult = null;
    this.searching = false;
    if (s.from === from && s.to === to && s.revision === this.revision && s.heap.length) this.rehydrate(s);
    else this.begin(from, to);
    const state = this.expand(from, to, out, budget);
    if (state === 'partial') this.park(s);
    else {
      s.from = s.to = s.revision = -1;
      s.heap.length = 0;
    }
    this.searching = false;
    return state;
  }
}
