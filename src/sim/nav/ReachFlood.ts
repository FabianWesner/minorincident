/** Player breadth-first reach queries, their sliced frontier and completed-route caches. */
import type { NavGrid } from './NavGrid';
type Point = { x: number; z: number };
type ReachMemo = { from: number; x: number; z: number; path: number[] };
export class ReachFlood {
  constructor(
    private readonly grid: NavGrid,
    private readonly insideBounds: (x: number, z: number, radius: number) => boolean,
  ) {}
  invalidate(): void {
    this.reachMemo = null;
    this.previousReachMemo = null;
    this.reachComplete = false;
    this.reachComponent = null;
  }
  cancel(): void {
    this.reach.active = false;
  }
  clearKey(): void {
    this.reach.key = -1;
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
    const cx = Math.max(0, Math.min(this.grid.width - 1, Math.floor(tx))),
      cz = Math.max(0, Math.min(this.grid.depth - 1, Math.floor(tz)));
    for (let radius = minDepth || 2; radius <= 32; radius *= 2) {
      const x0 = Math.max(0, cx - radius),
        x1 = Math.min(this.grid.width - 1, cx + radius);
      const z0 = Math.max(0, cz - radius),
        z1 = Math.min(this.grid.depth - 1, cz + radius);
      let best = Infinity;
      for (let z = z0; z <= z1; z++)
        for (let x = x0; x <= x1; x++) {
          const cell = z * this.grid.width + x;
          if (
            !this.grid.blocked[cell] &&
            (!component || component[cell]) &&
            !(minDepth && this.reachSeen![cell] === this.reach.stamp && this.reachDepth![cell] < minDepth)
          )
            best = Math.min(best, (x - tx) ** 2 + (z - tz) ** 2);
        }
      const dx = Math.max(0, Math.min(this.grid.width - 1, tx)) - tx,
        dz = Math.max(0, Math.min(this.grid.depth - 1, tz)) - tz;
      const outside = Math.min(
        x0 > 0 ? (x0 - 1 - tx) ** 2 + dz ** 2 : Infinity,
        x1 < this.grid.width - 1 ? (x1 + 1 - tx) ** 2 + dz ** 2 : Infinity,
        z0 > 0 ? (z0 - 1 - tz) ** 2 + dx ** 2 : Infinity,
        z1 < this.grid.depth - 1 ? (z1 + 1 - tz) ** 2 + dx ** 2 : Infinity,
      );
      if (Number.isFinite(best) && best <= outside) return best;
    }
    return -1;
  }
  /** Player route (E19 QA1-02): a breadth-first flood from the player's cell (own workspace, never starved by
   * the crowd's shared A*), time-sliced at `budget` cells per call so no click costs a frame (~1–4 ms for a full
   * district flood on desktop otherwise). The goal is the reachable cell closest to the click (the click when
   * reachable; early exit). Returns true with `result` filled when done, false while still flooding. */
  path(from: number, target: Point, result: number[], budget: number, exact: boolean, bounds: unknown): boolean {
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
    const count = this.grid.width * this.grid.depth,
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
      depth = this.reachDepth;
    const key = this.grid.cell(target.x, target.z);
    if ((!r.active || r.key !== key) && !this.startReach(from, key, target, reuse, completeTail)) {
      result.length = 0;
      return false;
    }
    // Only unbounded, ordinary queries may finish early. Budgeted clicks keep their
    // original tick schedule; exact player destinations still require a clear segment.
    const component = this.reachComponent?.[from] ? this.reachComponent : undefined;
    const nearest = cacheable && !exact && !bounds ? this.nearestReachDistance(r.tx, r.tz, 0, component) : -1;
    let steps = 0,
      done = false,
      nearestFar: number | undefined;
    while (r.head < r.tail) {
      if (steps++ >= budget) return false;
      const cell = queue[r.head++],
        x = cell % this.grid.width,
        z = Math.floor(cell / this.grid.width),
        d = (x - r.tx) ** 2 + (z - r.tz) ** 2;
      if (d < r.bestD) {
        r.bestD = d;
        r.best = cell;
      }
      // A player click needs a clear final segment, even when its closest grid cell lies behind a chair corner.
      if (exact && d < 16 && this.grid.visible({ x: this.grid.x(cell), z: this.grid.z(cell) }, target, this.grid.clearance)) {
        r.best = cell;
        done = true;
        break;
      }
      if (!exact && d < 0.5 && depth[cell] >= 4) {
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
      this.expandReach(cell, x, z, bounds);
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
    if (!(exact && done) && depth[best] < 4 && r.far >= 0 && r.bestD > 4) best = r.far;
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
  /** Starts a new flood toward `key` (reusing a complete flood's order when allowed); false when the start cell is blocked. */
  private startReach(from: number, key: number, target: Point, reuse: boolean, completeTail: number): boolean {
    const r = this.reach,
      parent = this.reachParent!,
      queue = this.reachQueue!,
      seen = this.reachSeen!,
      depth = this.reachDepth!;
    if (from < 0 || this.grid.blocked[from]) {
      r.active = false;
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
      tx: (target.x - this.grid.center.x + this.grid.ground.width / 2) / this.grid.cellSize - 0.5,
      tz: (target.z - this.grid.center.z + this.grid.ground.depth / 2) / this.grid.cellSize - 0.5,
    });
    if (reuse) r.tail = completeTail;
    else {
      this.reachComplete = false;
      seen[from] = r.stamp;
      parent[from] = -1;
      depth[from] = 0;
      queue[r.tail++] = from;
    }
    return true;
  }
  /** Queues the unvisited, open (and in-bounds for the player) 4-neighbours of a flooded cell. */
  private expandReach(cell: number, x: number, z: number, bounds: unknown): void {
    const r = this.reach,
      parent = this.reachParent!,
      queue = this.reachQueue!,
      seen = this.reachSeen!,
      depth = this.reachDepth!;
    for (let k = 0; k < 4; k++) {
      const n =
        k === 0
          ? x > 0
            ? cell - 1
            : -1
          : k === 1
            ? x + 1 < this.grid.width
              ? cell + 1
              : -1
            : k === 2
              ? z > 0
                ? cell - this.grid.width
                : -1
              : z + 1 < this.grid.depth
                ? cell + this.grid.width
                : -1;
      if (
        n >= 0 &&
        !this.grid.blocked[n] &&
        seen[n] !== r.stamp &&
        (!bounds || this.insideBounds(this.grid.x(n), this.grid.z(n), this.grid.clearance))
      ) {
        seen[n] = r.stamp;
        parent[n] = cell;
        depth[n] = depth[cell] + 1;
        queue[r.tail++] = n;
      }
    }
  }
}
