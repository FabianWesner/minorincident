import { BufferGeometry, Float32BufferAttribute } from 'three/webgpu';
import type { Point, Placement } from '../../../content/districts/types';
import { farmAccessWidthM, type Section } from '../streets';
import { cureEvacuationLane } from '../vignettes';
import { cureCrossingLines } from '../crossingStories';
import { roadRibbon } from './roadJoins';

const repeatM = 36,
  jointM = 0.001;
export { sections, type Section } from '../streets';

/** Kerbs, lane paint and tyres share one axis through every straight run; bends are curves and junctions share one patch
 * (roadJoins.ts). Dead ends keep a half-width run-out. */
export function roadPrint(spans: Section[], baseM: number, widenM = 0) {
  const { pos, uv, tris } = roadRibbon(spans, baseM, widenM, repeatM, jointM);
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
  for (const [index, path] of paths.entries()) {
    // The farm crossing is a narrow access road. Full loading aprons start at the complex.
    const width = index === 0 ? farmAccessWidthM : apronWidthM;
    for (let i = 1; i < path.length; i++) spans.push({ a: path[i - 1], b: path[i], width });
  }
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
