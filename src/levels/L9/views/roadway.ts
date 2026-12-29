import { BufferGeometry, Float32BufferAttribute } from 'three/webgpu';
import { crossing } from '../../../content/districts/crossing';
import type { Point } from '../../../content/districts/types';
import { l9Course } from '../data';
import { trainTuning } from '../driving/trainLoop';

type Route = (typeof crossing.routes)[number];
const run = 72;
export const deckHalfWidth = 1.42;

function tangent(a: Point, b: Point): Point {
  const dx = b[0] - a[0],
    dz = b[1] - a[1],
    l = Math.hypot(dx, dz);
  return [dx / l, dz / l];
}

/** Lateral offset of a joint on a mitered route, as in the streamed ground. */
function joint(points: Point[], i: number, r: number): Point {
  const prev = points[i - 1],
    next = points[i + 1],
    here = points[i];
  const a = prev ? tangent(prev, here) : tangent(here, next);
  if (!prev || !next) return [-r * a[1], r * a[0]];
  const b = tangent(here, next),
    k = r / Math.max(0.35, 1 + a[0] * b[0] + a[1] * b[1]);
  return [-(a[1] + b[1]) * k, (a[0] + b[0]) * k];
}

/** l9-train: the train loop's legs cross every route; `railLeg` is the leg inside a segment (each segment holds at most one). */
const railLeg = (ax: number, bx: number) => [trainTuning.x0, trainTuning.x1].find(x => ax < x && x <= bx);
export function railPose({ points }: Route, x: number) {
  const i = points.findIndex((b, j) => j > 0 && points[j - 1][0] <= x && x <= b[0]);
  const a = points[i - 1],
    b = points[i],
    [tx, tz] = tangent(a, b);
  return { x, z: a[1] + ((x - a[0]) * tz) / tx, yaw: -Math.atan2(tz, tx) };
}

/** Crop the forks onto the crowned through road. Every branch ends at
 * the merge. There is deliberately no static paint over the falling bridge. */
export function roadway(route: Route) {
  const main = route.id === 'road',
    dust = route.id === 'dry-shortcut';
  const points = route.points,
    last = points.length - 1,
    r = route.width / 2;
  const pos: number[] = [],
    uv: number[] = [],
    indices: number[] = [];
  const h = main ? 0.025 : dust ? 0.020 : 0.016;
  let distance = 0;
  for (let j = main ? 0 : 1; j < (main ? last : last - 1); j++) {
    const a = points[j],
      b = points[j + 1],
      [tx, tz] = tangent(a, b);
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const start = j === 0 ? -49 : !main && j === 1 ? -8 : 0;
    const end = j + 1 === last ? l9Course.bridge.x - a[0] : !main && j === last - 2 ? length + 8 : length;
    const normal: Point = [-tz * r, tx * r];
    const startJoint = !main && j === 1 ? normal : joint(points, j, r);
    const endJoint = !main && j === last - 2 ? normal : joint(points, j + 1, r);
    // Only the two cross-sections at a bend shear. Straight sections are
    // perpendicular, including the opening around each timber rail deck.
    function section(at: number, offset: Point) {
      for (const side of [1, -1]) {
        pos.push(a[0] + at * tx + offset[0] * side, h, a[1] + at * tz + offset[1] * side);
        uv.push((distance + at) / run, 0.5 - side * 0.5);
      }
    }
    function strip(lo: number, hi: number) {
      const n = pos.length / 3;
      section(lo, lo === start ? startJoint : normal);
      if (hi - lo > 46) {
        section(lo + 19, normal);
        section(hi - 19, normal);
      }
      section(hi, hi === end ? endJoint : normal);
      for (let v = n; v + 3 < pos.length / 3; v += 2) indices.push(v, v + 2, v + 1, v + 1, v + 2, v + 3);
    }
    const leg = railLeg(a[0], b[0]);
    if (leg !== undefined) {
      const rail = (leg - a[0]) / tx;
      strip(start, rail - deckHalfWidth);
      strip(rail + deckHalfWidth, end);
    } else strip(start, end);
    // The far bank's piece (gully lip to the route end) is the shared crash site's (CrossingSite), which L10 opens on.
    distance += length;
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}
