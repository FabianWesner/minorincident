/** Independent connectivity queries over a navigation grid. */
import type { NavGrid } from './NavGrid';

export function neighbor(grid: NavGrid, cell: number, direction: number): number {
  const x = cell % grid.width,
    z = Math.floor(cell / grid.width);
  return direction === 0
    ? x > 0
      ? cell - 1
      : -1
    : direction === 1
      ? x + 1 < grid.width
        ? cell + 1
        : -1
      : direction === 2
        ? z > 0
          ? cell - grid.width
          : -1
        : z + 1 < grid.depth
          ? cell + grid.width
          : -1;
}

export function reachableFrom(grid: NavGrid, from: number): Uint8Array {
  const seen = new Uint8Array(grid.width * grid.depth);
  if (from < 0 || grid.blocked[from]) return seen;
  const queue = new Int32Array(seen.length);
  let head = 0,
    tail = 0;
  seen[from] = 1;
  queue[tail++] = from;
  while (head < tail) {
    const cell = queue[head++];
    for (let d = 0; d < 4; d++) {
      const n = neighbor(grid, cell, d);
      if (n >= 0 && !grid.blocked[n] && !seen[n]) {
        seen[n] = 1;
        queue[tail++] = n;
      }
    }
  }
  return seen;
}

const blockerKeys = new Map<number, string>();
/** perf: the `blocker:<id>` solid id, one string per blocker id instead of a new one per visit. */
export function blockerKey(id: number): string {
  let key = blockerKeys.get(id);
  if (key === undefined) blockerKeys.set(id, (key = `blocker:${id}`));
  return key;
}

/** Per grid: 4-connected component label of every free cell (0 = blocked) and the cell count per label, for a grid revision. */
export interface Components {
  revision: number;
  /** World tick of the last full relabel (bounds the cost on grids whose connectivity changes every few ticks). */
  builtAt: number;
  labels: Int32Array;
  /** Cells per label. After a patch that blocked cells a label may cover two parts that no longer touch (its size is then
   * their sum): callers treat equal labels as "search", which stays correct. */
  sizes: number[];
  queue: Int32Array;
}
const components = new WeakMap<NavGrid, Components>();
/** A grid whose connectivity changed again within this many ticks of its last full relabel is not relabelled: callers search. */
const relabelEvery = 30;
const touching: number[] = [];
/** Diagnostics only (QA measurements): how often labels were patched, fully rebuilt or withheld while throttled. */
export const labelStats = { patches: 0, relabels: 0, throttled: 0 };

/**
 * Brings `c` to the grid's revision from the cells changed since (`NavGrid.changedCellsSince`): newly blocked cells leave
 * their label, a freed cell joins the one label around it (or starts a new one). False when a freed cell joins two labels
 * (a merge needs a relabel) or the change history is gone; `c` is then invalid.
 */
function patch(grid: NavGrid, c: Components): boolean {
  const { labels, sizes } = c;
  const changed: (readonly number[])[] = [];
  if (!grid.changedCellsSince(c.revision, cells => cells.length && changed.push(cells))) return false;
  for (const cells of changed)
    for (const cell of cells)
      if (grid.blocked[cell] && labels[cell]) {
        sizes[labels[cell]]--;
        labels[cell] = 0;
      }
  for (const cells of changed)
    for (const cell of cells) {
      if (grid.blocked[cell] || labels[cell]) continue;
      touching.length = 0;
      for (let d = 0; d < 4; d++) {
        const n = neighbor(grid, cell, d);
        if (n >= 0 && labels[n] && !touching.includes(labels[n])) touching.push(labels[n]);
      }
      if (touching.length > 1) return false;
      const label = touching[0] ?? sizes.length;
      if (label === sizes.length) sizes.push(0);
      labels[cell] = label;
      sizes[label]++;
    }
  c.revision = grid.revision;
  return true;
}

/**
 * Component labels of `grid` (A* moves exactly like this: 4 neighbours, `blocked` only) for its current revision: patched
 * from the changed cells when that is exact (no-op blocker calls change nothing), else rebuilt at most once per
 * `relabelEvery` ticks. Undefined while stale and throttled: callers fall back to searching.
 * Deterministic (revision, change history and tick only); the buffers are reused per grid.
 */
export function componentLabels(grid: NavGrid, tick: number): Components | undefined {
  const size = grid.width * grid.depth;
  let c = components.get(grid);
  if (c && c.labels.length === size) {
    if (c.revision === grid.revision) return c;
    if (c.revision >= 0 && patch(grid, c)) {
      labelStats.patches++;
      return c;
    }
    c.revision = -1;
    if (tick - c.builtAt < relabelEvery && tick >= c.builtAt) {
      labelStats.throttled++;
      return undefined;
    }
  } else components.set(grid, (c = { revision: -1, builtAt: tick, labels: new Int32Array(size), sizes: [0], queue: new Int32Array(size) }));
  labelStats.relabels++;
  const { labels, queue, sizes } = c;
  labels.fill(0);
  sizes.length = 1;
  let next = 0;
  for (let start = 0; start < size; start++) {
    if (labels[start] || grid.blocked[start]) continue;
    next++;
    let head = 0,
      tail = 0;
    labels[start] = next;
    queue[tail++] = start;
    while (head < tail) {
      const cell = queue[head++];
      for (let d = 0; d < 4; d++) {
        const n = neighbor(grid, cell, d);
        if (n >= 0 && !grid.blocked[n] && !labels[n]) {
          labels[n] = next;
          queue[tail++] = n;
        }
      }
    }
    sizes.push(tail);
  }
  c.revision = grid.revision;
  c.builtAt = tick;
  return c;
}

/** Whether the 4 m solid bucket (cx, cz) lies within `reach` (+ 1 cm) of the segment a -> b (NavGrid.visitSolids along a sweep). */
export function bucketNearSegment(cx: number, cz: number, ax: number, az: number, b: { x: number; z: number }, reach: number): boolean {
  const x0 = cx * 4,
    z0 = cz * 4,
    dx = b.x - ax,
    dz = b.z - az,
    length = dx * dx + dz * dz;
  // The segment point nearest the bucket centre, then the distance from that point to the bucket rectangle; a point
  // of the segment nearer to the rectangle is at most the half diagonal (2.83 m) nearer, so the test keeps that slack.
  const t = length ? Math.max(0, Math.min(1, ((x0 + 2 - ax) * dx + (z0 + 2 - az) * dz) / length)) : 0,
    px = ax + t * dx,
    pz = az + t * dz;
  const ox = Math.max(x0 - px, 0, px - x0 - 4),
    oz = Math.max(z0 - pz, 0, pz - z0 - 4);
  return ox * ox + oz * oz <= (reach + 2 * Math.SQRT2 + 0.01) ** 2;
}
