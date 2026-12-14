import type { SurfaceStep } from '../presentation/levelViewConfig';
import { type Box3, type BufferAttribute, type InterleavedBufferAttribute, type Mesh } from 'three/webgpu';

const CELL = 2;
/**
 * Top of the ground a district actually draws (baked layout GLB roads, road paint, kerbs, paving slabs, lawns): its
 * low triangles in 2 m buckets, as a height field (the highest face over each point). The sim walks a flat y = 0 plane and the layout `surfaces` only carry
 * paving heights (asphalt has none, yet the road boxes top out at 5 cm), so anything that must touch the drawn
 * surface (bicycle tyres, car tyres) asks here instead.
 */
export class GroundField {
  private readonly tris: number[] = [];
  private readonly cells = new Map<number, number[]>();
  private readonly sorted = new Set<number>();
  private readonly uniformCells = new Map<number, number | null>();
  private static readonly scratch = new Float64Array(9);
  get triangles(): number {
    return this.tris.length / 15;
  }
  /** Add a mesh (world matrix already updated): every face whose top is below `maxHeight`. */
  add(mesh: Mesh, maxHeight = 0.4): void {
    const position = mesh.geometry.getAttribute('position') as BufferAttribute | InterleavedBufferAttribute,
      index = mesh.geometry.index;
    const count = index ? index.count : position.count;
    // Same arithmetic as Vector3.fromBufferAttribute().applyMatrix4(), on raw arrays: the layout holds hundreds of
    // thousands of triangles and the per-vertex vector calls dominated this build.
    const e = mesh.matrixWorld.elements,
      interleaved = 'isInterleavedBufferAttribute' in position;
    const array = (
      interleaved ? (position as InterleavedBufferAttribute).data.array : (position as BufferAttribute).array
    ) as ArrayLike<number>;
    const stride = interleaved ? (position as InterleavedBufferAttribute).data.stride : position.itemSize,
      offset = interleaved ? (position as InterleavedBufferAttribute).offset : 0;
    const raw = !position.normalized,
      indices = index?.array as ArrayLike<number> | undefined;
    const affine = e[3] === 0 && e[7] === 0 && e[11] === 0 && e[15] === 1;
    const e0 = e[0],
      e1 = e[1],
      e2 = e[2],
      e4 = e[4],
      e5 = e[5],
      e6 = e[6],
      e8 = e[8],
      e9 = e[9],
      e10 = e[10],
      e12 = e[12],
      e13 = e[13],
      e14 = e[14];
    // Scratch array and one loop instead of Vector3 / closure calls: this runs over every triangle of the layout during load.
    const s9 = GroundField.scratch;
    const cleanCells = this.sorted.size === 0 && this.uniformCells.size === 0;
    for (let i = 0; i + 2 < count; i += 3) {
      for (let k = 0; k < 3; k++) {
        const vertex = indices ? indices[i + k] : i + k;
        let x: number, y: number, z: number;
        if (raw) {
          const o = vertex * stride + offset;
          x = array[o];
          y = array[o + 1];
          z = array[o + 2];
        } else {
          x = position.getX(vertex);
          y = position.getY(vertex);
          z = position.getZ(vertex);
        }
        const w = affine ? 1 : 1 / (e[3] * x + e[7] * y + e[11] * z + e[15]);
        s9[k * 3] = (e0 * x + e4 * y + e8 * z + e12) * w;
        s9[k * 3 + 1] = (e1 * x + e5 * y + e9 * z + e13) * w;
        s9[k * 3 + 2] = (e2 * x + e6 * y + e10 * z + e14) * w;
      }
      this.addTriangle(s9, maxHeight, cleanCells);
    }
  }
  /** Register one transformed triangle (scratch xyz × 3) when it lies below `maxHeight` and has a footprint. */
  private addTriangle(s9: Float64Array, maxHeight: number, cleanCells: boolean): void {
    const ax = s9[0],
      ay = s9[1],
      az = s9[2],
      bx = s9[3],
      by = s9[4],
      bz = s9[5],
      cx = s9[6],
      cy = s9[7],
      cz = s9[8];
    if (Math.max(ay, by, cy) > maxHeight) return;
    // Any face with a footprint (tops, kerb bevels, road paint edges); vertical walls have none. The highest face wins.
    const ux = bx - ax,
      uz = bz - az,
      vx = cx - ax,
      vz = cz - az;
    if (Math.abs(uz * vx - ux * vz) < 1e-8) return;
    // Tyre contacts move even on idling vehicles. Precompute the constant
    // barycentric terms rather than retaining a history of moving points.
    const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    const top = Math.max(ay, by, cy),
      bottom = Math.min(ay, by, cy);
    // Barycentric edge tolerance can extrapolate two negative weights. Keep
    // that bound for slopes; a horizontal face has exactly constant height.
    const ceiling = top + (top === bottom ? 0 : (top - bottom) * 2e-6 + 1e-12);
    const id = this.tris.length / 15;
    const minX = Math.min(ax, bx, cx),
      maxX = Math.max(ax, bx, cx);
    const minZ = Math.min(az, bz, cz),
      maxZ = Math.max(az, bz, cz);
    // Two negative barycentric weights can extrapolate past a vertex. Retain that edge tolerance.
    const padX = (maxX - minX) * 2e-6 + 1e-9,
      padZ = (maxZ - minZ) * 2e-6 + 1e-9;
    this.tris.push(cx, cz, bz - cz, cx - bx, cz - az, ax - cx, d, ay, by, cy, ceiling, minX - padX, maxX + padX, minZ - padZ, maxZ + padZ);
    const x0 = Math.floor(minX / CELL),
      x1 = Math.floor(maxX / CELL);
    const z0 = Math.floor(minZ / CELL),
      z1 = Math.floor(maxZ / CELL);
    for (let z = z0; z <= z1; z++)
      for (let x = x0; x <= x1; x++) {
        const key = GroundField.key(x, z),
          list = this.cells.get(key);
        if (list) list.push(id);
        else this.cells.set(key, [id]);
        if (!cleanCells) {
          this.sorted.delete(key);
          this.uniformCells.delete(key);
        }
      }
  }
  private static key(x: number, z: number): number {
    return (x + 32768) * 65536 + (z + 32768);
  }
  /** Conservative height for an entire footprint, including sloping
   * faces and the same edge tolerance used by the point query. */
  upperBound({ min, max }: Box3): number {
    let peak = -Infinity;
    for (let z = Math.floor(min.z / CELL); z <= Math.floor(max.z / CELL); z++)
      for (let x = Math.floor(min.x / CELL); x <= Math.floor(max.x / CELL); x++) {
        const ids = this.cells.get(GroundField.key(x, z));
        if (ids) for (const id of ids) peak = Math.max(peak, this.tris[id * 15 + 10]);
      }
    return peak;
  }
  /** Highest drawn ground point at (x, z), or null where the district draws none of its own (off-slice backdrop). */
  height(x: number, z: number, ceiling = Infinity): number | null {
    const key = GroundField.key(Math.floor(x / CELL), Math.floor(z / CELL)),
      list = this.cells.get(key);
    if (!list) return null;
    const t = this.tris;
    let best: number | null = null;
    if (!this.sorted.has(key)) {
      list.sort((a, b) => t[b * 15 + 10] - t[a * 15 + 10]);
      this.sorted.add(key);
    }
    let uniform = this.uniformCells.get(key);
    if (uniform === undefined) {
      // The highest flat triangle may cover the entire bucket (large road/floor
      // faces). Every point then has this exact height, even if lower faces overlap.
      const o = list[0] * 15,
        height = t[o + 7],
        d = t[o + 6];
      let covered = height === t[o + 8] && height === t[o + 9] && Math.abs(d) >= 1e-12;
      const left = Math.floor(x / CELL) * CELL,
        top = Math.floor(z / CELL) * CELL;
      for (const cx of [left, left + CELL])
        for (const cz of [top, top + CELL]) {
          if (!covered) break;
          const dx = cx - t[o],
            dz = cz - t[o + 1];
          const u = (t[o + 2] * dx + t[o + 3] * dz) / d,
            v = (t[o + 4] * dx + t[o + 5] * dz) / d;
          covered = u >= 1e-9 && v >= 1e-9 && 1 - u - v >= 1e-9;
        }
      uniform = covered ? height : null;
      this.uniformCells.set(key, uniform);
    }
    if (uniform !== null && uniform <= ceiling) return uniform;
    for (const id of list) {
      const o = id * 15;
      if (best !== null && best >= t[o + 10]) break;
      if (x < t[o + 11] || x > t[o + 12] || z < t[o + 13] || z > t[o + 14]) continue;
      const dx = x - t[o],
        dz = z - t[o + 1],
        d = t[o + 6];
      if (Math.abs(d) < 1e-12) continue;
      const u = (t[o + 2] * dx + t[o + 3] * dz) / d,
        v = (t[o + 4] * dx + t[o + 5] * dz) / d,
        w = 1 - u - v;
      if (u < -1e-6 || v < -1e-6 || w < -1e-6) continue;
      const y = t[o + 7] === t[o + 8] && t[o + 8] === t[o + 9] ? t[o + 7] : u * t[o + 7] + v * t[o + 8] + w * t[o + 9];
      if (y <= ceiling && (best === null || y > best)) best = y;
    }
    return best;
  }
}

export type StreetHeight = ((x: number, z: number) => number | null) & { steps?: readonly SurfaceStep[] };

/** Include raised district supports over the grass that extends under buildings. */
export function walkingSurface(
  drawn: StreetHeight,
  support: (x: number, z: number) => number,
  steps?: readonly SurfaceStep[],
): StreetHeight {
  const height: StreetHeight = (x, z) => {
    const top = support(x, z);
    const street = drawn(x, z);
    return top > 0 && (street === null || top > street) ? top : street;
  };
  height.steps = steps;
  return height;
}

export function stepAt(street: StreetHeight | undefined, x: number, z: number) {
  return street?.steps?.find(step => Math.abs(x - step.x) < step.halfWidth && z > step.landingZ && z < step.apronEndZ);
}

export function lowerTread(street: StreetHeight | undefined, x: number, z: number) {
  const step = stepAt(street, x, z);
  return step && z >= step.edgeZ ? step : undefined;
}
