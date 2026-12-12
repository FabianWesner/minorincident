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
