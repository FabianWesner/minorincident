import { dCos, dSin } from '../../core/deterministicMath';
import { wallIntersects } from './wallSegments';
import type { NavGrid, Wall } from './NavGrid';

/** Rectangle windows can rasterize wall footprints directly. This is exactly clear(..., clearance)
 * at cell centres, without a broad-phase lookup for every empty terrain cell on each stream seam. */
export function bakeGrid(grid: NavGrid, blockers: ReadonlyMap<number, Wall>): void {
  grid.blocked.fill(0);
  const r = grid.clearance,
    step = grid.cellSize;
  for (let z = 0; z < grid.depth; z++) {
    const offset = z * grid.width;
    if (Math.abs(grid.z(offset) - grid.center.z) + r >= grid.ground.depth / 2) {
      grid.blocked.fill(1, offset, offset + grid.width);
      continue;
    }
    for (let x = 0; x < grid.width && Math.abs(grid.x(x) - grid.center.x) + r >= grid.ground.width / 2; x++) grid.blocked[offset + x] = 1;
    for (let x = grid.width - 1; x >= 0 && Math.abs(grid.x(x) - grid.center.x) + r >= grid.ground.width / 2; x--)
      grid.blocked[offset + x] = 1;
  }
  const walls = grid.walls.filter(w => w.navBlocker || (w.y - w.halfY < 1.8 && w.y + w.halfY > 0.05));
  for (const wall of [...walls, ...blockers.values()]) {
    const f = wall.navFootprint,
      c = dCos(f?.yaw ?? 0),
      s = dSin(f?.yaw ?? 0),
      hx = f?.halfX ?? wall.halfX,
      hz = f?.halfZ ?? wall.halfZ,
      ox = f?.x ?? wall.x,
      oz = f?.z ?? wall.z;
    const extentX = Math.abs(c) * hx + Math.abs(s) * hz + r,
      extentZ = Math.abs(s) * hx + Math.abs(c) * hz + r;
    const cx = (ox - grid.center.x + grid.ground.width / 2) / step - 0.5,
      cz = (oz - grid.center.z + grid.ground.depth / 2) / step - 0.5;
    const x0 = Math.max(0, Math.floor(cx - extentX / step)),
      x1 = Math.min(grid.width - 1, Math.ceil(cx + extentX / step));
    const z0 = Math.max(0, Math.floor(cz - extentZ / step)),
      z1 = Math.min(grid.depth - 1, Math.ceil(cz + extentZ / step));
    for (let z = z0; z <= z1; z++)
      for (let x = x0; x <= x1; x++) {
        const dx = grid.x(x) - ox,
          dz = grid.z(z * grid.width) - oz;
        if (f ? wallIntersects(wall, grid.x(x), grid.z(z * grid.width), r) : Math.abs(dx) < hx + r && Math.abs(dz) < hz + r)
          grid.blocked[z * grid.width + x] = 1;
      }
  }
  if (grid.mask)
    for (let cell = 0; cell < grid.blocked.length; cell++) {
      if (!grid.blocked[cell] && !grid.mask(grid.x(cell), grid.z(cell))) grid.blocked[cell] = 1;
    }
}
