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
/** A body (0.35 m) needs a gap of at least this many cells to pass; narrower gaps (raster slits, mullions, a door leaf drawn ajar) seal a room. Matches the walk grid, which needs ~0.9 m. */
const passHalfCells = 4;
/** Empty cells around the model: the sealed-room flood starts from the border, which must be farther than `passHalfCells`
 * from any face so it always has outside cells to start from. */
const gridMargin = passHalfCells + 1;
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

/** Grid covering the xz bounds of `polygons` (each a list of [x, y, z] points) with `gridMargin` empty cells around. */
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
  x0 = Math.floor(x0 / cell) * cell - gridMargin * cell;
  z0 = Math.floor(z0 / cell) * cell - gridMargin * cell;
  const nx = Math.ceil((x1 - x0) / cell) + gridMargin + 1,
    nz = Math.ceil((z1 - z0) / cell) + gridMargin + 1;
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
/** Highest rise from a low support onto a narrow raised strip that still reads as a stair tread (a step riser). */
const stairRiser = 0.2;

/**
 * Greedy rectangles of equal height band. `boxes`: walls and low supports (top below `groundTop`, walkable at runtime by
 * height). `supports`: broad raised floors (top `groundTop`..`raisedFloorTop`) the runtime must mark walkable explicitly.
 * A raised floor is a connected region of such cells whose bounds are at least 0.5 m on both sides; a knee wall or ledge
 * narrower than that stays a wall.
 */
export function gridBoxes(
  grid: SlabGrid,
  slab: readonly [number, number],
  options: { hollow?: boolean; openings?: readonly Aabb[] } = {},
): { boxes: Aabb[]; supports: Aabb[] } {
  const { nx, nz, cell } = grid,
    band = new Array<string | undefined>(nx * nz),
    top = new Float64Array(nx * nz);
  // Snap outward to the band step; the epsilon keeps a flat face exactly on a step (0.5 m) in one band across cells.
  for (let c = 0; c < nx * nz; c++) {
    if (Number.isNaN(grid.lo[c])) continue;
    let lo = Math.max(slab[0], Math.floor(grid.lo[c] / bandStep + 1e-6) * bandStep),
      hi = Math.min(slab[1], Math.ceil(grid.hi[c] / bandStep - 1e-6) * bandStep);
    // A flat face (floor, sill) keeps its drawn top and gets one step of thickness below it.
    if (hi < lo + bandStep) lo = Math.max(slab[0], hi - bandStep);
    if (hi < lo + bandStep) hi = lo + bandStep;
    band[c] = `${lo.toFixed(2)},${hi.toFixed(2)}`;
    top[c] = hi;
  }
  // Authored openings (building-collision.ts): every wall cell touching one is cleared before rooms are judged sealed, so
  // the room behind stays open and no box reaches into the opening.
  for (const o of options.openings ?? [])
    for (let k = 0; k < nz; k++)
      for (let i = 0; i < nx; i++) {
        const c = k * nx + i,
          x = grid.x0 + (i + 0.5) * cell,
          z = grid.z0 + (k + 0.5) * cell;
        if (top[c] > raisedFloorTop && x + cell / 2 > o.min[0] && x - cell / 2 < o.max[0] && z + cell / 2 > o.min[2] && z - cell / 2 < o.max[2])
          band[c] = undefined;
      }
  if (!options.hollow) fillEnclosed(nx, nz, band, top, slab);
  // Floor regions (4-connected cells of one class): raised floors (top groundTop..raisedFloorTop) are kept as supports when
  // their bounds are broad enough to stand on; low supports (below groundTop) when the region covers 0.15 m² (the default
  // bake's rule, applied per region so a narrow strip next to a slab is not dropped into a seam).
  const regions = (member: (c: number) => boolean, keep: (cells: number[], w: number, h: number) => void) => {
    const seen = new Uint8Array(nx * nz);
    for (let start = 0; start < nx * nz; start++) {
      if (seen[start] || !member(start)) continue;
      const region = [start];
      seen[start] = 1;
      let i0 = nx,
        i1 = 0,
        k0 = nz,
        k1 = 0;
      for (let r = 0; r < region.length; r++) {
        const c = region[r],
          i = c % nx,
          k = (c - i) / nx;
        i0 = Math.min(i0, i);
        i1 = Math.max(i1, i);
        k0 = Math.min(k0, k);
        k1 = Math.max(k1, k);
        for (const n of [i > 0 ? c - 1 : -1, i < nx - 1 ? c + 1 : -1, k > 0 ? c - nx : -1, k < nz - 1 ? c + nx : -1])
          if (n >= 0 && !seen[n] && member(n)) {
            seen[n] = 1;
            region.push(n);
          }
      }
      keep(region, (i1 - i0 + 1) * cell, (k1 - k0 + 1) * cell);
    }
  };
  regions(
    c => band[c] !== undefined && top[c] >= groundTop && top[c] <= raisedFloorTop,
    (cells, w, h) => {
      if (Math.min(w, h) >= raisedFloorMinSide - 1e-9 || isStairTread(cells, Math.max(w, h), { nx, nz, cell, band, top })) for (const c of cells) band[c] = 's' + band[c];
    },
  );
  regions(
    c => band[c] !== undefined && top[c] < groundTop,
    cells => {
      if (cells.length * cell * cell < 0.15 - 1e-9) for (const c of cells) band[c] = undefined;
    },
  );
  const under = closeFloorSeams(nx, nz, band, top);
  const boxes: Aabb[] = [],
    supports: Aabb[] = [];
  for (const keys of [band, under]) {
    const used = new Uint8Array(nx * nz);
    for (let k = 0; k < nz; k++)
      for (let i = 0; i < nx; i++) {
        const key = keys[k * nx + i];
        if (!key || used[k * nx + i]) continue;
        let w = 1;
        while (i + w < nx && !used[k * nx + i + w] && keys[k * nx + i + w] === key) w++;
        let h = 1;
        grow: while (k + h < nz) {
          for (let d = 0; d < w; d++) if (used[(k + h) * nx + i + d] || keys[(k + h) * nx + i + d] !== key) break grow;
          h++;
        }
        for (let e = 0; e < h; e++) for (let d = 0; d < w; d++) used[(k + e) * nx + i + d] = 1;
        const [lo, hi] = key.replace('s', '').split(',').map(Number);
        const box: Aabb = {
          min: [+(grid.x0 + i * cell).toFixed(4), lo, +(grid.z0 + k * cell).toFixed(4)],
          max: [+(grid.x0 + (i + w) * cell).toFixed(4), hi, +(grid.z0 + (k + h) * cell).toFixed(4)],
        };
        (key.startsWith('s') ? supports : boxes).push(box);
      }
  }
  return { boxes, supports };
}

/**
 * A narrow raised strip is a stair tread, not a ledge, when a low support runs along it one riser below (entrance steps in
 * front of a door, Astra 12-15 greengrocer): it must be walkable or the drawn top step becomes a 0.5 m wall. `long` is the
 * strip's longer side; both it and the edge it shares with the lower step must be at least `raisedFloorMinSide`.
 */
function isStairTread(
  cells: readonly number[],
  long: number,
  g: { nx: number; nz: number; cell: number; band: readonly (string | undefined)[]; top: Float64Array },
): boolean {
  if (long < raisedFloorMinSide - 1e-9) return false;
  let edge = 0;
  for (const c of cells) {
    const i = c % g.nx;
    for (const n of [i > 0 ? c - 1 : -1, i < g.nx - 1 ? c + 1 : -1, c - g.nx, c + g.nx])
      if (n >= 0 && n < g.nx * g.nz && g.band[n] !== undefined && g.top[n] < groundTop && g.top[c] - g.top[n] <= stairRiser + 1e-9) {
        edge++;
        break;
      }
  }
  return edge * g.cell >= raisedFloorMinSide - 1e-9;
}

/** Floor seams closed in place on `band`/`top`; returns the floors laid under thin walls (one key per cell or undefined). */
function closeFloorSeams(nx: number, nz: number, band: (string | undefined)[], top: Float64Array): (string | undefined)[] {
  // Close one- and two-cell seams between floor cells of the same key (a raster line between two slab faces, or a thin wall
  // standing on one slab): an actor would sink into the seam (content-invariants "support seams"). An empty cell takes
  // the floor; a wall cell keeps its wall and gets the floor under it.
  const floorKey = (c: number) => (band[c] !== undefined && top[c] <= raisedFloorTop ? band[c] : undefined),
    under = new Array<string | undefined>(nx * nz);
  // Gaps up to two cells (a 0.1-0.2 m wall or an opening cut through one) between two floor cells of one top; a floor
  // laid under a wall counts as floor for the next gap. Repeated until nothing changes.
  const floorAt = (c: number) => floorKey(c) ?? under[c],
    topOf = (key: string) => +key.replace('s', '').split(',')[1];
  for (let changed = true; changed; ) {
    changed = false;
    for (const [count, stride, lines, lineStride] of [
      [nx, 1, nz, nx],
      [nz, nx, nx, 1],
    ])
      for (let line = 0; line < lines; line++)
        for (let p = 0; p < count; p++) {
          const a = line * lineStride + p * stride,
            key = floorAt(a);
          if (key === undefined) continue;
          for (const gap of [1, 2]) {
            if (p + gap + 1 >= count) break;
            const b = a + (gap + 1) * stride;
            let open = true;
            for (let g = 1; g <= gap; g++) if (floorAt(a + g * stride) !== undefined) open = false;
            // Same walkable top on both sides (the band bottoms may differ: a slab and a thinner step).
            const other = open ? floorAt(b) : undefined;
            if (other === undefined || topOf(other) !== topOf(key)) continue;
            for (let g = 1; g <= gap; g++) {
              const c = a + g * stride;
              if (band[c] === undefined) {
                band[c] = key;
                top[c] = topOf(key);
              } else under[c] = key;
              changed = true;
            }
            break;
          }
        }
  }
  // Inner corners: an empty cell with floor of one top on one horizontal and one vertical side.
  for (let k = 1; k < nz - 1; k++)
    for (let i = 1; i < nx - 1; i++) {
      const c = k * nx + i;
      if (band[c] !== undefined) continue;
      const h = [c - 1, c + 1].find(n => floorKey(n) !== undefined),
        v = [c - nx, c + nx].find(n => floorKey(n) !== undefined);
      if (h !== undefined && v !== undefined && top[h] === top[v]) {
        band[c] = band[h];
        top[c] = top[h];
      }
    }
  return under;
}


/**
 * Closed rooms are solid: cells a body cannot reach from outside the model through gaps of at least 0.9 m become wall
 * (slab height). A sealed interior would otherwise be an isolated walk-grid pocket that actors are pushed or spawned
 * into (the default bake made such buildings one solid block). Rooms behind a real doorway stay open.
 */
function fillEnclosed(nx: number, nz: number, band: (string | undefined)[], top: Float64Array, slab: readonly [number, number]): void {
  const wall = (c: number) => band[c] !== undefined && top[c] > raisedFloorTop,
    near = new Uint8Array(nx * nz);
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++)
      if (wall(k * nx + i))
        for (let dk = -passHalfCells; dk <= passHalfCells; dk++)
          for (let di = -passHalfCells; di <= passHalfCells; di++) {
            const kk = k + dk,
              ii = i + di;
            if (kk >= 0 && ii >= 0 && kk < nz && ii < nx) near[kk * nx + ii] = 1;
          }
  // Flood from the grid border (`gridMargin` keeps it clear of every face) through cells with body clearance.
  const out = new Uint8Array(nx * nz),
    queue: number[] = [];
  for (let c = 0; c < nx * nz; c++) {
    const i = c % nx,
      k = (c - i) / nx;
    if ((i === 0 || k === 0 || i === nx - 1 || k === nz - 1) && !near[c]) {
      out[c] = 1;
      queue.push(c);
    }
  }
  for (let q = 0; q < queue.length; q++) {
    const c = queue[q],
      i = c % nx;
    for (const n of [i > 0 ? c - 1 : -1, i < nx - 1 ? c + 1 : -1, c - nx, c + nx])
      if (n >= 0 && n < nx * nz && !out[n] && !near[n]) {
        out[n] = 1;
        queue.push(n);
      }
  }
  // Cells within a body radius of reached space are outside too (the clearance band along every outer wall).
  const outside = new Uint8Array(out);
  for (let k = 0; k < nz; k++)
    for (let i = 0; i < nx; i++)
      if (out[k * nx + i])
        for (let dk = -passHalfCells; dk <= passHalfCells; dk++)
          for (let di = -passHalfCells; di <= passHalfCells; di++) {
            const kk = k + dk,
              ii = i + di;
            if (kk >= 0 && ii >= 0 && kk < nz && ii < nx) outside[kk * nx + ii] = 1;
          }
  const fill = `${slab[0].toFixed(2)},${slab[1].toFixed(2)}`;
  for (let c = 0; c < nx * nz; c++)
    if (!outside[c] && !wall(c)) {
      band[c] = fill;
      top[c] = slab[1];
    }
}
