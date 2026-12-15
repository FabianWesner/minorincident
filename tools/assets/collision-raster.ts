import type { Aabb } from '../../src/content/districts/types';

/**
 * Wall-shell decomposition of a body-height slab (asset frame, glTF y-up, metres).
 *
 * The default bake (bake-static-collision.ts) keeps one AABB per connected piece of geometry, so a building whose walls
 * are one connected mesh becomes a solid block and an open doorway in it disappears. This rasterizes the slab-clipped
 * faces onto an xz grid instead: every cell a face passes through becomes solid with the height band of the faces in it,
 * cells nothing passes through stay open (doorways, gaps between posts, the hollow interior). Cells are merged into
 * rectangles per height band. Pure functions; the bake feeds them the clipped polygons.
 */
export const rasterCell = 0.1;
/** Bands are snapped outward to this step so one wall keeps one band across cells. */
const bandStep = 0.05;
/** Tops below this are walkable supports (steps, floor slabs): the default bake's ground split. */
export const groundTop = 0.45;

export interface SlabGrid {
  x0: number;
  z0: number;
  nx: number;
  nz: number;
  cell: number;
  /** Per cell: lowest and highest drawn point (NaN = empty). */
  lo: Float64Array;
  hi: Float64Array;
}

/** Grid covering the xz bounds of `polygons` (each a list of [x, y, z] points) with one cell margin. */
export function slabGrid(polygons: readonly (readonly number[])[][], cell = rasterCell): SlabGrid {
  let x0 = Infinity,
    x1 = -Infinity,
    z0 = Infinity,
    z1 = -Infinity;
  for (const poly of polygons)
    for (const p of poly) {
      x0 = Math.min(x0, p[0]);
      x1 = Math.max(x1, p[0]);
      z0 = Math.min(z0, p[2]);
      z1 = Math.max(z1, p[2]);
    }
  if (!Number.isFinite(x0)) return { x0: 0, z0: 0, nx: 0, nz: 0, cell, lo: new Float64Array(0), hi: new Float64Array(0) };
  x0 = Math.floor(x0 / cell) * cell - cell;
  z0 = Math.floor(z0 / cell) * cell - cell;
  const nx = Math.ceil((x1 - x0) / cell) + 2,
    nz = Math.ceil((z1 - z0) / cell) + 2;
  return { x0, z0, nx, nz, cell, lo: new Float64Array(nx * nz).fill(NaN), hi: new Float64Array(nx * nz).fill(NaN) };
}

/** Mark the cells a convex polygon passes through, sampling it at a quarter cell (edges and vertices included). */
export function rasterizePolygon(grid: SlabGrid, poly: readonly (readonly number[])[]): void {
  const mark = (x: number, y: number, z: number) => {
    const i = Math.floor((x - grid.x0) / grid.cell),
      k = Math.floor((z - grid.z0) / grid.cell);
    if (i < 0 || k < 0 || i >= grid.nx || k >= grid.nz) return;
    const c = k * grid.nx + i;
    if (Number.isNaN(grid.lo[c]) || y < grid.lo[c]) grid.lo[c] = y;
    if (Number.isNaN(grid.hi[c]) || y > grid.hi[c]) grid.hi[c] = y;
  };
  const step = grid.cell / 4;
  for (let t = 1; t + 1 < Math.max(poly.length, 2); t++) {
    const a = poly[0],
      b = poly[t],
      c = poly[t + 1] ?? poly[t];
    const span = Math.max(Math.hypot(b[0] - a[0], b[2] - a[2]), Math.hypot(c[0] - a[0], c[2] - a[2]), Math.hypot(c[0] - b[0], c[2] - b[2]));
    const vspan = Math.max(Math.abs(b[1] - a[1]), Math.abs(c[1] - a[1]), Math.abs(c[1] - b[1]));
    const n = Math.max(1, Math.ceil(span / step), Math.ceil(vspan / (bandStep * 2)));
    for (let i = 0; i <= n; i++)
      for (let j = 0; i + j <= n; j++) {
        const u = i / n,
          v = j / n,
          w = 1 - u - v;
        mark(a[0] * w + b[0] * u + c[0] * v, a[1] * w + b[1] * u + c[1] * v, a[2] * w + b[2] * u + c[2] * v);
      }
  }
}

/** Raised floors up to this top are stepped onto (DistrictWorld.groundBelow rise 0.6) when broad enough to stand on. */
export const raisedFloorTop = 0.6;
const raisedFloorMinSide = 0.5;

/**
 * Greedy rectangles of equal height band. `boxes`: walls and low supports (top below `groundTop`, walkable at runtime by
 * height). `supports`: broad raised floors (top up to `raisedFloorTop`, both sides at least 0.5 m) the runtime must mark
 * walkable explicitly; a knee wall or ledge narrower than that stays a wall.
 */
export function gridBoxes(grid: SlabGrid, slab: readonly [number, number]): { boxes: Aabb[]; supports: Aabb[] } {
  const { nx, nz, cell } = grid,
    band = new Array<string | undefined>(nx * nz);
  for (let c = 0; c < nx * nz; c++) {
    if (Number.isNaN(grid.lo[c])) continue;
    const lo = Math.max(slab[0], Math.floor(grid.lo[c] / bandStep) * bandStep),
      hi = Math.min(slab[1], Math.ceil(grid.hi[c] / bandStep) * bandStep);
    band[c] = `${lo.toFixed(2)},${Math.max(hi, lo + bandStep).toFixed(2)}`;
  }
  const used = new Uint8Array(nx * nz),
    out: Aabb[] = [];
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++) {
      const key = band[k * nx + i];
      if (!key || used[k * nx + i]) continue;
      let w = 1;
      while (i + w < nx && !used[k * nx + i + w] && band[k * nx + i + w] === key) w++;
      let h = 1;
      grow: while (k + h < nz) {
        for (let d = 0; d < w; d++) if (used[(k + h) * nx + i + d] || band[(k + h) * nx + i + d] !== key) break grow;
        h++;
      }
      for (let e = 0; e < h; e++) for (let d = 0; d < w; d++) used[(k + e) * nx + i + d] = 1;
      const [lo, hi] = key.split(',').map(Number);
      out.push({
        min: [+(grid.x0 + i * cell).toFixed(4), lo, +(grid.z0 + k * cell).toFixed(4)],
        max: [+(grid.x0 + (i + w) * cell).toFixed(4), hi, +(grid.z0 + (k + h) * cell).toFixed(4)],
      });
    }
  // Low supports keep the default bake's rule: broad enough to stand on (0.15 m²); smaller low bits are trim.
  const raised = (b: Aabb) =>
    b.max[1] >= groundTop && b.max[1] <= raisedFloorTop && Math.min(b.max[0] - b.min[0], b.max[2] - b.min[2]) >= raisedFloorMinSide;
  return {
    boxes: out.filter(b => !raised(b) && (b.max[1] >= groundTop || (b.max[0] - b.min[0]) * (b.max[2] - b.min[2]) >= 0.15)),
    supports: out.filter(raised),
  };
}
