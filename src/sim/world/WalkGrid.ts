import type { Aabb, DistrictLayout, Point } from '../../content/districts/types';
import { inside } from '../../content/districts/validate';
import { dCos, dSin } from '../../core/deterministicMath';
export interface WalkGridDistrict {
  layout: DistrictLayout;
  origin: Point;
  colliders: Aabb[];
}
function blocksCell(a: Aabb, x: number, z: number): boolean {
  const f = a.navFootprint;
  if (!f) return x >= a.min[0] - 0.4 && x <= a.max[0] + 0.4 && z >= a.min[2] - 0.4 && z <= a.max[2] + 0.4;
  const dx = x - f.x,
    dz = z - f.z,
    c = dCos(f.yaw),
    s = dSin(f.yaw);
  const ox = Math.max(0, Math.abs(dx * c - dz * s) - f.halfX),
    oz = Math.max(0, Math.abs(dx * s + dz * c) - f.halfZ);
  return ox * ox + oz * oz <= 0.4 * 0.4;
}
/** District-layout walk grid (`DistrictWorld.nav`): dense 1m occupancy baked once at load from the layouts, used by layout
 * validation, interactables and trap rescue. Not the agent pathfinding grid (`src/sim/nav/NavGrid.ts`). The occupancy/hash contains no wall time or render data. */
export class WalkGrid {
  readonly width: number;
  readonly height: number;
  readonly cells: Uint8Array;
  /** A reachability calculation may have looked ahead across a door edit. */
  blockerRevision = 0;
  private hashValue = '';
  private hashDirty = false;
  /** Cells change immediately; a batch of blocker edits needs only one hash pass. */
  get hash(): string {
    if (this.hashDirty) this.rehash();
    return this.hashValue;
  }
  set hash(value: string) {
    this.hashValue = value;
    this.hashDirty = false;
  }
  private readonly blocks = new Map<number, number[]>();
  private readonly occupancy = new Map<number, { count: number; base: number }>();
  /** Dynamic blockers preserve baked occupancy and overlapping doors/fences. */
  block(id: number, wall: { x: number; z: number; halfX: number; halfZ: number }): void {
    if (this.blocks.has(id)) return;
    const indices: number[] = [];
    const x0 = Math.max(0, Math.ceil((wall.x - wall.halfX - 0.4 - this.min[0]) / this.cellSize - 0.5)),
      x1 = Math.min(this.width - 1, Math.floor((wall.x + wall.halfX + 0.4 - this.min[0]) / this.cellSize - 0.5)),
      z0 = Math.max(0, Math.ceil((wall.z - wall.halfZ - 0.4 - this.min[1]) / this.cellSize - 0.5)),
      z1 = Math.min(this.height - 1, Math.floor((wall.z + wall.halfZ + 0.4 - this.min[1]) / this.cellSize - 0.5));
    for (let z = z0; z <= z1; z++)
      for (let x = x0; x <= x1; x++) {
        const px = this.min[0] + (x + 0.5) * this.cellSize,
          pz = this.min[1] + (z + 0.5) * this.cellSize;
        if (Math.abs(px - wall.x) > wall.halfX + 0.4 || Math.abs(pz - wall.z) > wall.halfZ + 0.4) continue;
        const index = z * this.width + x,
          cell = this.occupancy.get(index) ?? { count: 0, base: this.cells[index] };
        cell.count++;
        this.occupancy.set(index, cell);
        this.cells[index] = 0;
        indices.push(index);
      }
    this.blocks.set(id, indices);
    this.blockerRevision++;
    this.hashDirty = true;
  }
  unblock(id: number): void {
    const indices = this.blocks.get(id);
    if (!indices) return;
    for (const index of indices) {
      const cell = this.occupancy.get(index)!;
      if (--cell.count === 0) {
        this.cells[index] = cell.base;
        this.occupancy.delete(index);
      }
    }
    this.blocks.delete(id);
    this.blockerRevision++;
    this.hashDirty = true;
  }
  private rehash(): void {
    let hash = (2166136261 ^ this.hashSeed) >>> 0;
    for (const cell of this.cells) hash = Math.imul(hash ^ cell, 16777619) >>> 0;
    this.hash = `${this.width}x${this.height}:${hash.toString(16).padStart(8, '0')}`;
  }
  constructor(
    readonly min: Point,
    readonly max: Point,
    readonly cellSize = 1,
    private readonly hashSeed = 0,
  ) {
    this.width = Math.ceil((max[0] - min[0]) / cellSize);
    this.height = Math.ceil((max[1] - min[1]) / cellSize);
    this.cells = new Uint8Array(this.width * this.height);
  }
  index(x: number, z: number): number {
    const cx = Math.floor((x - this.min[0]) / this.cellSize),
      cz = Math.floor((z - this.min[1]) / this.cellSize);
    return cx < 0 || cz < 0 || cx >= this.width || cz >= this.height ? -1 : cz * this.width + cx;
  }
  walkable(p: Point): boolean {
    return this.cells[this.index(...p)] === 1;
  }
  /** Click destinations stay on baked walkable ground, including clicks beyond a district edge. */
  clamp(p: Point): Point {
    if (this.walkable(p)) return [...p];
    let nearest: Point | null = null,
      distance = Infinity;
    for (let i = 0; i < this.cells.length; i++)
      if (this.cells[i]) {
        const x = this.min[0] + ((i % this.width) + 0.5) * this.cellSize;
        const z = this.min[1] + (Math.floor(i / this.width) + 0.5) * this.cellSize;
        const d = (x - p[0]) ** 2 + (z - p[1]) ** 2;
        if (d < distance) {
          distance = d;
          nearest = [x, z];
        }
      }
    if (!nearest) throw new Error('No walkable destination');
    return nearest;
  }
  /** Load/test-time scanline flood. Queue row spans instead of every open cell. */
  flood(start: Point): Uint8Array {
    const reached = new Uint8Array(this.cells.length),
      queue = new Int32Array(this.cells.length),
      first = this.index(...start);
    if (first < 0 || !this.cells[first]) return reached;
    let read = 0,
      write = 1;
    queue[0] = first;
    reached[first] = 1;
    while (read < write) {
      const i = queue[read++],
        row = i - (i % this.width),
        end = row + this.width;
      let left = i,
        right = i;
      while (left > row && this.cells[left - 1] && !reached[left - 1]) reached[--left] = 1;
      while (right + 1 < end && this.cells[right + 1] && !reached[right + 1]) reached[++right] = 1;
      for (const offset of [-this.width, this.width]) {
        if (left + offset < 0 || right + offset >= this.cells.length) continue;
        let span = false;
        for (let j = left + offset; j <= right + offset; j++) {
          if (!this.cells[j] || reached[j]) {
            span = false;
            continue;
          }
          if (!span) {
            reached[j] = 1;
            queue[write++] = j;
            span = true;
          }
        }
      }
    }
    return reached;
  }
}
export function bakeWalkGrid(districts: WalkGridDistrict[], seed: number, cellSize = 1): WalkGrid {
  const min: Point = [Infinity, Infinity],
    max: Point = [-Infinity, -Infinity];
  for (const d of districts)
    for (const p of d.layout.bounds)
      for (let a = 0; a < 2; a++) {
        min[a] = Math.min(min[a], p[a] + d.origin[a]);
        max[a] = Math.max(max[a], p[a] + d.origin[a]);
      }
  const nav = new WalkGrid(min, max, cellSize, seed);
  for (const d of districts) {
    const excluded = d.layout.walkable.excluded.map(area => ({
      area,
      minX: Math.min(...area.map(p => p[0])),
      maxX: Math.max(...area.map(p => p[0])),
      minZ: Math.min(...area.map(p => p[1])),
      maxZ: Math.max(...area.map(p => p[1])),
    }));
    const buckets = new Map<string, Aabb[]>();
    for (const a of d.colliders.filter(a => a.navBlocker || (a.min[1] < 1.8 && a.max[1] > 0.05)))
      for (let z = Math.floor((a.min[2] - 0.4) / 4); z <= Math.floor((a.max[2] + 0.4) / 4); z++)
        for (let x = Math.floor((a.min[0] - 0.4) / 4); x <= Math.floor((a.max[0] + 0.4) / 4); x++) {
          const key = `${x},${z}`,
            bucket = buckets.get(key) ?? [];
          bucket.push(a);
          buckets.set(key, bucket);
        }
    const bounds = d.layout.bounds,
      xs = bounds.map(p => p[0]),
      zs = bounds.map(p => p[1]);
    const minX = Math.min(...xs),
      maxX = Math.max(...xs),
      minZ = Math.min(...zs),
      maxZ = Math.max(...zs);
    // Rectangle layouts (including 8.88 million cells) need no polygon test. Other outlines retain it.
    const rectangle =
      bounds.length >= 4 &&
      bounds.length <= 5 &&
      new Set(bounds.map(p => p.join(','))).size === 4 &&
      bounds.every(
        (p, i) =>
          (p[0] === minX || p[0] === maxX) &&
          (p[1] === minZ || p[1] === maxZ) &&
          (p[0] === bounds[(i + 1) % bounds.length][0] || p[1] === bounds[(i + 1) % bounds.length][1]),
      );
    const x0 = Math.max(0, Math.ceil((minX + d.origin[0] - min[0]) / cellSize - 0.5)),
      x1 = Math.min(nav.width, Math.ceil((maxX + d.origin[0] - min[0]) / cellSize - 0.5));
    const z0 = Math.max(0, Math.ceil((minZ + d.origin[1] - min[1]) / cellSize - 0.5)),
      z1 = Math.min(nav.height, Math.ceil((maxZ + d.origin[1] - min[1]) / cellSize - 0.5));
    if (districts.length === 1 && rectangle && !excluded.length) {
      // One rectangular district can fill open rows and rasterize its collider boxes directly. A huge layout otherwise
      // queried an empty spatial bucket for most of its 8.88M cells. Multi-district unions keep the general path.
      rasterizeRectangle(nav, d, min, cellSize, [x0, x1, z0, z1]);
      continue;
    }
    for (let z = z0; z < z1; z++) {
      const p: Point = [0, min[1] + (z + 0.5) * cellSize - d.origin[1]],
        bz = Math.floor(p[1] / 4);
      // perf: the excluded areas whose z range holds this row (same per-cell test, without the z bounds).
      const rowExcluded = excluded.filter(box => p[1] >= box.minZ && p[1] <= box.maxZ);
      let previousBucket = Infinity,
        blockers: Aabb[] = [];
      for (let x = x0; x < x1; x++) {
        p[0] = min[0] + (x + 0.5) * cellSize - d.origin[0];
        const bx = Math.floor(p[0] / 4);
        // Adjacent cells share a collider bucket: build its key once per four metres, not once per cell.
        if (bx !== previousBucket) {
          previousBucket = bx;
          blockers = buckets.get(`${bx},${bz}`) ?? [];
        }
        if (
          (rectangle || inside(p, bounds)) &&
          !rowExcluded.some(box => p[0] >= box.minX && p[0] <= box.maxX && inside(p, box.area)) &&
          !blockers.some(a => blocksCell(a, p[0], p[1]))
        )
          nav.cells[z * nav.width + x] = 1;
      }
    }
  }
  let hash = (2166136261 ^ seed) >>> 0;
  for (const cell of nav.cells) hash = Math.imul(hash ^ cell, 16777619) >>> 0;
  nav.hash = `${nav.width}x${nav.height}:${hash.toString(16).padStart(8, '0')}`;
  return nav;
}

/** One rectangular district: fill its open rows and rasterize its collider boxes directly (oriented footprints per cell). */
function rasterizeRectangle(nav: WalkGrid, d: WalkGridDistrict, min: Point, cellSize: number, [x0, x1, z0, z1]: number[]): void {
  for (let z = z0; z < z1; z++) nav.cells.fill(1, z * nav.width + x0, z * nav.width + x1);
  for (const a of d.colliders) {
    if (!(a.navBlocker || (a.min[1] < 1.8 && a.max[1] > 0.05))) continue;
    const ranges = [0, 1].map(axis => {
      // Oriented footprints are rasterized through the general point test below.
      const margin = 0.4;
      const low = a.min[axis === 0 ? 0 : 2] - margin,
        high = a.max[axis === 0 ? 0 : 2] + margin;
      const limit = axis === 0 ? nav.width : nav.height;
      let first = Math.max(0, Math.ceil((low + d.origin[axis] - min[axis]) / cellSize - 0.5));
      let last = Math.min(limit - 1, Math.floor((high + d.origin[axis] - min[axis]) / cellSize - 0.5));
      // Preserve the general path's exact floating-point boundary comparisons after translating a district.
      const coordinate = (i: number) => min[axis] + (i + 0.5) * cellSize - d.origin[axis];
      if (first < limit && coordinate(first) < low) first++;
      if (first > 0 && coordinate(first - 1) >= low) first--;
      if (last >= 0 && coordinate(last) > high) last--;
      if (last + 1 < limit && coordinate(last + 1) <= high) last++;
      return [first, last];
    });
    if (ranges[0][0] > ranges[0][1]) continue;
    if (a.navFootprint) {
      for (let z = ranges[1][0]; z <= ranges[1][1]; z++)
        for (let x = ranges[0][0]; x <= ranges[0][1]; x++) {
          const px = min[0] + (x + 0.5) * cellSize - d.origin[0],
            pz = min[1] + (z + 0.5) * cellSize - d.origin[1];
          if (blocksCell(a, px, pz)) nav.cells[z * nav.width + x] = 0;
        }
    } else
      for (let z = ranges[1][0]; z <= ranges[1][1]; z++) nav.cells.fill(0, z * nav.width + ranges[0][0], z * nav.width + ranges[0][1] + 1);
  }
}
