import { BufferGeometry, Float32BufferAttribute } from 'three/webgpu';
import type { DistrictLayout, Point, Placement } from '../../../content/districts/types';
import { cureEvacuationLane } from '../vignettes';
import { cureCrossingLines } from '../crossingStories';
import { cure } from '../district';

const throughStreets: [Point, Point][] = [
  [
    [807, 25],
    [1057, 25],
  ],
  [
    [1297, 25],
    [1747, 25],
  ],
  [
    [1897, 25],
    [2397, 25],
  ],
  [
    [2977, -5],
    [3577, -5],
  ],
];
const serviceWidthM = 6,
  repeatM = 36,
  jointM = 0.001;
export type Section = { a: Point; b: Point; width: number };

export function sections({ roads }: Pick<DistrictLayout, 'roads'>) {
  const approach: Point = [cure.bounds[0][0], cure.start[1]];
  const spans: Section[] = throughStreets.map(([a, b]) => ({ a, b, width: serviceWidthM }));
  spans.push({ a: approach, b: roads.edges[0].points[0], width: serviceWidthM });
  for (const { points, laneWidth: width } of roads.edges)
    for (let i = 1; i < points.length; i++) spans.push({ a: points[i - 1], b: points[i], width });
  return spans;
}

/** Kerbs, lane paint and tyres share one axis through every straight run.
 * Lap the ends under the junction cut so that even a short dogleg stays sealed. */
export function roadPrint(spans: Section[], baseM: number, widenM = 0) {
  const pos: number[] = [],
    uv: number[] = [],
    tris: number[] = [];
  for (const { a, b, width } of spans) {
    const dx = b[0] - a[0],
      dz = b[1] - a[1],
      length = Math.hypot(dx, dz);
    if (!length) continue;
    const u = dx / length,
      v = dz / length;
    const half = width / 2 + widenM;
    const start = pos.length / 3,
      y = baseM + (Math.abs(v) > 0.5 ? jointM : 0);
    for (const d of [-half, length + half]) {
      for (const side of [1, -1]) {
        pos.push(a[0] + u * d - v * side * half, y, a[1] + v * d + u * side * half);
        uv.push((a[0] * u + a[1] * v + d) / repeatM, 0.5 - side / 2);
      }
    }
    tris.push(start, start + 2, start + 1, start + 1, start + 2, start + 3);
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(tris);
  g.computeVertexNormals();
  return g;
}

/** Service paths and overflow parking follow the same evacuation lots. */
export function serviceYards(placements: readonly Placement[]): Section[] {
  const approach: Point = [3975, -27];
  const apronWidthM = 14;
  const paths = [cureCrossingLines[5].line, [...cureCrossingLines[6].line, approach], cureCrossingLines[7].line];
  const spans: Section[] = [];
  for (const path of paths) for (let i = 1; i < path.length; i++) spans.push({ a: path[i - 1], b: path[i], width: apronWidthM });
  for (const { polygon } of cureEvacuationLane(placements)) {
    const xs = polygon.map(p => p[0]),
      zs = polygon.map(p => p[1]);
    const west = Math.min(...xs),
      east = Math.max(...xs),
      north = Math.min(...zs),
      south = Math.max(...zs);
    const x = (east + west) / 2,
      z = (south + north) / 2;
    const w = east - west,
      d = south - north;
    const half = Math.min(w, d) / 2;
    spans.push(
      w > d ? { a: [west + half, z], b: [east - half, z], width: d } : { a: [x, north + half], b: [x, south - half + 0.001], width: w },
    );
  }
  return spans;
}
