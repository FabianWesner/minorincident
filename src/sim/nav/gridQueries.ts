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

/** Per grid: 4-connected component label of every free cell (0 = blocked), for the grid revision it was built on. */
interface Components {
  revision: number;
  /** World tick of the last relabel (bounds the cost on grids whose blockers change every few ticks). */
  builtAt: number;
  labels: Int32Array;
  queue: Int32Array;
}
const components = new WeakMap<NavGrid, Components>();
/** A grid whose walls changed again within this many ticks of its last relabel is not relabelled: callers search. */
const relabelEvery = 30;

/**
 * Component labels of `grid` (A* moves exactly like this: 4 neighbours, `blocked` only), rebuilt when the grid revision
 * changed, at most once per `relabelEvery` ticks. Undefined while stale and throttled: callers fall back to searching.
 * Deterministic (revision and tick only); the buffers are reused per grid.
 */
export function componentLabels(grid: NavGrid, tick: number): Int32Array | undefined {
  const size = grid.width * grid.depth;
  let c = components.get(grid);
  if (c && c.revision === grid.revision && c.labels.length === size) return c.labels;
  if (c && c.labels.length === size && tick - c.builtAt < relabelEvery && tick >= c.builtAt) return undefined;
  if (!c || c.labels.length !== size) components.set(grid, (c = { revision: -1, builtAt: tick, labels: new Int32Array(size), queue: new Int32Array(size) }));
  const { labels, queue } = c;
  labels.fill(0);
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
  }
  c.revision = grid.revision;
  c.builtAt = tick;
  return labels;
}
