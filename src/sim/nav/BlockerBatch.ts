/**
 * Exact batched blocker edits for one NavGrid (checkpoint restores re-announce every prop wall: L8 un-blocks and
 * re-blocks ~1,000 of them in one tick). Every `setBlocker` inside a batch still runs in order with its own revision,
 * Map edits and recorded changed cells, so blocker order, buckets and the search history stay byte-identical to the
 * sequential path. Only the per-cell re-evaluation is cheaper: a cell's `clear(x, z, clearance)` answer is its static part
 * (outside the domain, route wall) plus a count of the live blockers in its bucket that hit it, cached on first touch and
 * kept exact by re-testing only the edited blocker's own entries before and after each step.
 * Assumes no live blocker wall object is mutated in place while the batch runs (the grid's walls and mask are fixed).
 */
import { dCos, dSin } from '../../core/deterministicMath';
import type { NavGrid, Wall } from './NavGrid';
import { wallIntersects } from './wallSegments';

type Bounds = Pick<Wall, 'x' | 'z' | 'halfX' | 'halfZ'>;
type Grid = Pick<NavGrid, 'width' | 'depth' | 'cellSize' | 'clearance' | 'center' | 'ground' | 'x' | 'z' | 'contains'>;

type Buckets<T> = Map<number, Map<number, T>>;

/** Cells `updateBlockerCells` re-evaluates for a wall (shared, so both paths visit the same cells in the same order). */
export function blockerCellRange(grid: Grid, wall: Bounds): [x0: number, x1: number, z0: number, z1: number] {
  const pad = grid.clearance + grid.cellSize;
  return [
    Math.max(0, Math.floor((wall.x - wall.halfX - pad - grid.center.x + grid.ground.width / 2) / grid.cellSize)),
    Math.min(grid.width - 1, Math.ceil((wall.x + wall.halfX + pad - grid.center.x + grid.ground.width / 2) / grid.cellSize)),
    Math.max(0, Math.floor((wall.z - wall.halfZ - pad - grid.center.z + grid.ground.depth / 2) / grid.cellSize)),
    Math.min(grid.depth - 1, Math.ceil((wall.z + wall.halfZ + pad - grid.center.z + grid.ground.depth / 2) / grid.cellSize)),
  ];
}

/** Box covering a wall's margin box and its oriented footprint (every cell its hit test can accept lies in its cell range). */
export function wallReach(wall: Wall): Bounds {
  const f = wall.navFootprint;
  if (!f) return wall;
  const c = Math.abs(dCos(f.yaw)),
    s = Math.abs(dSin(f.yaw)),
    ex = c * f.halfX + s * f.halfZ,
    ez = s * f.halfX + c * f.halfZ;
  const x0 = Math.min(wall.x - wall.halfX, f.x - ex),
    x1 = Math.max(wall.x + wall.halfX, f.x + ex),
    z0 = Math.min(wall.z - wall.halfZ, f.z - ez),
    z1 = Math.max(wall.z + wall.halfZ, f.z + ez);
  return { x: (x0 + x1) / 2, z: (z0 + z1) / 2, halfX: (x1 - x0) / 2, halfZ: (z1 - z0) / 2 };
}

export class BlockerBatch {
  /** Nesting depth (a grid can be reached twice through one NavSet). */
  depth = 1;
  /** Player route grids fed by this grid's `setBlocker`, batched with it. */
  readonly children: NavGrid[] = [];
  /** Per cell: -1 while its 4 m bucket is not cached, else its static code (0 open, 1 outside the navigation domain, 2
   * route wall). A bucket is cached on the first re-evaluation of one of its cells. */
  private readonly code: Int8Array;
  /** Per cached cell: the live blockers in its bucket that hit it. */
  private readonly hits: Int16Array;
  /** Per cached cell: 1 until the grid re-evaluates it and whenever its hit count changes (else its stored answer is exact). */
  private readonly pending: Uint8Array;
  /** `clear`'s wall-free shortcut when the cells were last evaluated (flipping it re-evaluates every cell). */
  private open: boolean;
  /** The cell range the current step already re-evaluated (a withdrawal visits the same range twice). */
  private readonly last = [-1, -1, -1, -1];
  /** The grid's own indexes (read only): live blocker buckets, route wall buckets and live blockers. */
  constructor(
    private readonly grid: Grid,
    private readonly buckets: Buckets<Map<number, Wall>>,
    private readonly routes: Buckets<Wall[]>,
    private readonly live: Map<number, Wall>,
  ) {
    this.code = new Int8Array(grid.width * grid.depth).fill(-1);
    this.hits = new Int16Array(grid.width * grid.depth);
    this.pending = new Uint8Array(grid.width * grid.depth);
    this.columns = new Uint8Array(Math.ceil(4 / grid.cellSize) + 2);
    this.open = this.isOpen();
  }
  private isOpen(): boolean {
    return !this.routes.size && !this.live.size;
  }
  /** A player route grid fed by this grid joins the batch until it closes. */
  adopt(child: NavGrid): void {
    if (this.children.includes(child)) return;
    this.children.push(child);
    child.batchBlockers(true);
  }
  /** The grid re-baked (walls, mask or centre may have changed): drop every cached cell. */
  reset(): void {
    this.code.fill(-1);
  }
  /** Before a step's index edits: blocker `id`'s current entries stop counting. */
  begin(id: number, old: Wall | undefined): void {
    this.last[0] = -1;
    if (old) this.count(id, old, -1);
  }
  /** After the step's index edits: blocker `id`'s new entries count. */
  finish(id: number, wall: Wall | undefined): void {
    if (wall) this.count(id, wall, 1);
  }
  /** Adds `delta` to every cached cell `w` hits where its bucket holds `w` for `id`. A bucket not cached yet counts its
   * entries as they are when it is first cached. */
  private count(id: number, w: Wall, delta: number): void {
    const [x0, x1, z0, z1] = blockerCellRange(this.grid, wallReach(w)),
      { width, clearance: r } = this.grid,
      { code: codes, hits, pending } = this,
      box = !w.navFootprint;
    for (let z = z0; z <= z1; z++) {
      const pz = this.grid.z(z * width);
      if (box && !(Math.abs(pz - w.z) < w.halfZ + r)) continue;
      let bx = NaN,
        present = false;
      for (let x = x0; x <= x1; x++) {
        const cell = z * width + x;
        if (codes[cell] < 0) continue;
        const px = this.grid.x(x);
        if (box ? !(Math.abs(px - w.x) < w.halfX + r) : !wallIntersects(w, px, pz, r, false)) continue;
        const cx = Math.floor(px / 4);
        if (cx !== bx) {
          bx = cx;
          present =
            this.buckets
              .get(cx)
              ?.get(Math.floor(pz / 4))
              ?.get(id) === w;
        }
        if (!present) continue;
        hits[cell] += delta;
        pending[cell] = 1;
      }
    }
  }
  /** Calls `visit` for every cell of the range whose centre `w` hits (the `clear` wall test at the grid clearance). The
   * margin-box test is separable: each column and row of the range is tested once. */
  private visitHits(w: Wall, x0: number, x1: number, z0: number, z1: number, visit: (cell: number) => void): void {
    const { width, clearance: r } = this.grid;
    if (w.navFootprint) {
      for (let z = z0; z <= z1; z++)
        for (let x = x0; x <= x1; x++) if (wallIntersects(w, this.grid.x(x), this.grid.z(z * width), r, false)) visit(z * width + x);
      return;
    }
    const columns = this.columns;
    let any = false;
    for (let x = x0; x <= x1; x++) any = (columns[x - x0] = Math.abs(this.grid.x(x) - w.x) < w.halfX + r ? 1 : 0) === 1 || any;
    if (!any) return;
    for (let z = z0; z <= z1; z++) {
      if (!(Math.abs(this.grid.z(z * width) - w.z) < w.halfZ + r)) continue;
      for (let x = x0; x <= x1; x++) if (columns[x - x0]) visit(z * width + x);
    }
  }
  /** Scratch: per column of a bucket, whether the wall `visitHits` tests covers it. */
  private readonly columns: Uint8Array;
  /** `updateBlockerCells` for one wall range: each cell's `clear(x, z, clearance)` answer from the cache. */
  update(bounds: Bounds, blocked: Uint8Array, changed: Set<number>): void {
    const [x0, x1, z0, z1] = blockerCellRange(this.grid, bounds),
      last = this.last;
    // A second visit of the same range in one step re-reads the same answers: nothing can change.
    if (last[0] === x0 && last[1] === x1 && last[2] === z0 && last[3] === z1) return;
    last.splice(0, 4, x0, x1, z0, z1);
    const open = this.isOpen(),
      width = this.grid.width,
      { code: codes, pending, hits } = this;
    if (open !== this.open) {
      this.open = open;
      pending.fill(1);
    }
    for (let z = z0; z <= z1; z++)
      for (let x = x0; x <= x1; x++) {
        const cell = z * width + x;
        let code = codes[cell];
        if (code < 0) code = this.fillBucket(x, z);
        else if (!pending[cell]) continue; // unchanged since its last evaluation
        pending[cell] = 0;
        const next = code === 1 ? 1 : open ? 0 : code === 2 || hits[cell] > 0 ? 1 : 0;
        if (blocked[cell] !== next) {
          blocked[cell] = next;
          changed.add(cell);
        }
      }
  }
  /** Caches every cell whose centre lies in the same 4 m bucket as cell (x, z): its static code (1 outside the navigation
   * domain, 2 inside one of the bucket's route walls, else 0) and the bucket's live blockers that hit it. Returns cell
   * (x, z)'s code. */
  private fillBucket(x: number, z: number): number {
    const { width, depth, clearance: r } = this.grid,
      { code: codes, hits, pending } = this,
      bx = Math.floor(this.grid.x(x) / 4),
      bz = Math.floor(this.grid.z(z * width) / 4);
    let x0 = x,
      x1 = x,
      z0 = z,
      z1 = z;
    while (x0 > 0 && Math.floor(this.grid.x(x0 - 1) / 4) === bx) x0--;
    while (x1 < width - 1 && Math.floor(this.grid.x(x1 + 1) / 4) === bx) x1++;
    while (z0 > 0 && Math.floor(this.grid.z((z0 - 1) * width) / 4) === bz) z0--;
    while (z1 < depth - 1 && Math.floor(this.grid.z((z1 + 1) * width) / 4) === bz) z1++;
    for (let cz = z0; cz <= z1; cz++)
      for (let cx = x0; cx <= x1; cx++) {
        const cell = cz * width + cx;
        codes[cell] = this.grid.contains(this.grid.x(cx), this.grid.z(cell), r) ? 0 : 1;
        hits[cell] = 0;
        pending[cell] = 1;
      }
    for (const w of this.routes.get(bx)?.get(bz) ?? [])
      this.visitHits(w, x0, x1, z0, z1, cell => {
        if (codes[cell] === 0) codes[cell] = 2;
      });
    for (const w of this.buckets.get(bx)?.get(bz)?.values() ?? []) this.visitHits(w, x0, x1, z0, z1, cell => void hits[cell]++);
    return codes[z * width + x];
  }
}
