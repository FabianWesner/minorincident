/** Independent connectivity and route-start queries over a navigation grid. */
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

/** The nearest cell to start a route from in straight reach of `position` (a closest cell across a collider corner is
 * not a reachable starting point), or -1.
 * - `near` (default; queued planning, the walk-out guard, level reachability): the nearest unblocked cell when it is in
 *   reach, else the nearest in-reach cell within three cells.
 * - `wide` (searchRoute/reachRoute): the nearest in-reach cell within six cells.
 * Both are measured contracts: making the guard wide strands L4's outside-wire attackers (tests/engine/l4-contact
 * "outside-wire routing"), and making planning near changes L3/L4 play. */
export function startCell(grid: NavGrid, position: { x: number; z: number }, radius: number, reach: 'near' | 'wide' = 'near'): number {
  if (reach === 'wide') return grid.nearestCell(position.x, position.z, radius);
  const nearest = grid.nearestCell(position.x, position.z);
  if (nearest < 0 || grid.visible(position, { x: grid.x(nearest), z: grid.z(nearest) }, radius)) return nearest;
  let best = -1,
    distance = Infinity;
  for (let dz = -3; dz <= 3; dz++)
    for (let dx = -3; dx <= 3; dx++) {
      const cell = grid.cell(position.x + dx * grid.cellSize, position.z + dz * grid.cellSize);
      if (cell < 0 || grid.blocked[cell]) continue;
      const d = (grid.x(cell) - position.x) ** 2 + (grid.z(cell) - position.z) ** 2;
      if (d < distance && grid.visible(position, { x: grid.x(cell), z: grid.z(cell) }, radius)) {
        best = cell;
        distance = d;
      }
    }
  return best;
}
