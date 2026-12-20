import type { Aabb, Point } from '../../content/districts/types';
import type { SolidBox } from '../../sim/world/SolidGeometry';

export type Wall = SolidBox & { yaw: number };
export type Strip = Omit<Wall, 'y' | 'halfY'>;

/** The nav AABB is only a broad phase when the placement has an oriented footprint. */
export function placedWall(box: Aabb, origin: Point): Wall {
  const { min, max, navFootprint: f } = box;
  return {
    x: origin[0] + (f?.x ?? (min[0] + max[0]) / 2),
    z: origin[1] + (f?.z ?? (min[2] + max[2]) / 2),
    y: (min[1] + max[1]) / 2,
    halfX: f?.halfX ?? (max[0] - min[0]) / 2,
    halfZ: f?.halfZ ?? (max[2] - min[2]) / 2,
    halfY: (max[1] - min[1]) / 2,
    yaw: f?.yaw ?? 0,
  };
}

/** Slice at the standing capsule's contact band (StaticSolids.solids). In each placement's
 * common yaw frame, a cell edge is exposed iff exactly one neighbour is solid. Split only
 * at actual box coordinates, so even a narrow jamb, setback or passage survives. */
export function cutFootprint(walls: readonly Wall[], feet: number): Strip[] {
  const active = walls.filter(w => w.y + w.halfY > feet + 0.1 && w.y - w.halfY < feet + 1.35);
  if (!active.length) return [];
  const yaw = active[0].yaw,
    c = Math.cos(yaw),
    s = Math.sin(yaw);
  const local = active.map(w => {
    const x = c * w.x - s * w.z,
      z = s * w.x + c * w.z;
    // Shared faces can differ by a few floating point bits after a turn.
    return [x - w.halfX, x + w.halfX, z - w.halfZ, z + w.halfZ].map(v => Math.round(v * 1e6) / 1e6);
  });
  const coordinates = (i: number) => [...new Set(local.flatMap(b => [b[i], b[i + 1]]))].sort((a, b) => a - b);
  const xs = coordinates(0),
    zs = coordinates(2);
  const stride = xs.length + 1,
    cells = new Uint8Array(stride * (zs.length + 1));
  for (const [left, right, back, front] of local) {
    const start = xs.indexOf(left) + 1,
      end = xs.indexOf(right) + 1;
    for (let j = zs.indexOf(back) + 1; j <= zs.indexOf(front); j++) cells.fill(1, j * stride + start, j * stride + end);
  }
  const strips: Strip[] = [];
  // Put the entire coping on the solid side. Thin panels get a narrower cap.
  for (const across of [true, false]) {
    const edges = across ? xs : zs,
      runs = across ? zs : xs;
    for (let i = 0; i < edges.length; i++) {
      let width = 0,
        start = 0,
        side = 0;
      for (let j = 0; j < runs.length; j++) {
        const index = across ? (j + 1) * stride + i : i * stride + j + 1;
        const next = j === runs.length - 1 ? 0 : cells[index + (across ? 1 : stride)] - cells[index];
        // An unrelated wall can introduce an arbitrarily close grid coordinate.
        // Measure the occupied span behind this particular face instead.
        let depth = 0;
        if (next) {
          const step = across ? 1 : stride;
          let k = next > 0 ? 1 : 0;
          while (cells[index + k * step] && depth < 0.23) {
            depth = Math.min(0.23, Math.abs(edges[i + k + (next < 0 ? -1 : 0)] - edges[i]));
            k += next;
          }
        }
        if (next === side && width === depth) continue;
        if (side) {
          const half = width / 2;
          const edge = edges[i] + side * half,
            mid = (runs[j] + runs[start]) / 2,
            span = (runs[j] - runs[start]) / 2;
          const x = across ? edge : mid,
            z = across ? mid : edge;
          strips.push({ x: c * x + s * z, z: c * z - s * x, halfX: across ? half : span, halfZ: across ? span : half, yaw });
        }
        width = depth;
        start = j;
        side = next;
      }
    }
  }
  return strips;
}
