import authored from '../../../layouts/D-CURE/routes.json' with { type: 'json' };
import type { Point } from '../../content/districts/types';
import { cureEscapeGaps } from './data/story';

/** D1–D3 own R1–R6. D4 appends to the same authored route/cell contract. */
export const cure = authored as unknown as {
  chunkSize: number;
  bounds: Point[];
  start: Point;
  regions: { id: string; envelope: [Point, Point]; checkpoint: string; minutes: number; route: Point[] }[];
  anchors: Record<string, Point>;
  threatDepth: {
    region: string;
    routeStart: number;
    routeEnd: number;
    resident: { high: [number, number]; low: [number, number] };
    dogs?: [number, number];
    alphas: [number, number];
    groupSize?: [number, number];
  }[];
  detours: { id: string; region: string; route: Point[] }[];
};
/** Global coarse pursuit follows the same reachable turn anchors as the detailed route. */
const walkedPoints = cure.regions.flatMap((r, i) => (i ? r.route.slice(1) : r.route));
const pursuitPoints: Point[] = [];
for (let i = 0; i < walkedPoints.length; i++) {
  const p = walkedPoints[i],
    previous = walkedPoints[i - 1];
  const gap = previous && cureEscapeGaps.find(g => previous[1] === g.z && p[1] === g.z && previous[0] < g.x && p[0] >= g.x);
  if (gap) {
    const approach = 'approachX' in gap ? gap.approachX : gap.x - 5;
    pursuitPoints.push([approach, gap.z], [approach, gap.detourZ], [gap.x + 5, gap.detourZ], [gap.x + 5, gap.z]);
  }
  if (!gap || p[0] !== gap.x) pursuitPoints.push(p);
}
const pressureStart = pursuitPoints.indexOf(cure.regions[4].route.at(-1)!);
export const curePursuitRoute = {
  pressure: { from: `cure-route-${pressureStart}` },
  nodes: pursuitPoints.map(([x, z], i) => ({ id: `cure-route-${i}`, x, z })),
  links: pursuitPoints.slice(1).map((_, i) => [`cure-route-${i}`, `cure-route-${i + 1}`] as [string, string]),
};
