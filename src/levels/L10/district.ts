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
// The two sinkhole-rim waypoints route the courier around the crater. Keep
// them out of the saved Mega node table so existing route node IDs stay stable;
// pursuit still follows the same coordinates by nav around the solid bowl.
const sinkholeDetourNodes = new Set(['3370,95', '3374,95', '3370,74', '3382,74', '3406,74', '3406,95']);
const walkedPoints = cure.regions
  .flatMap((r, i) => (i ? r.route.slice(1) : r.route))
  .filter(([x, z]) => !sinkholeDetourNodes.has(`${x},${z}`));
const pursuitPoints: Point[] = [];
for (let i = 0; i < walkedPoints.length; i++) {
  const p = walkedPoints[i],
    previous = walkedPoints[i - 1];
  const gap = previous && cureEscapeGaps.find(g => previous[1] === g.z && p[1] === g.z && previous[0] < g.x && p[0] >= g.x);
  if (gap) pursuitPoints.push([gap.x - 5, gap.z], [gap.x - 5, gap.detourZ], [gap.x + 5, gap.detourZ], [gap.x + 5, gap.z]);
  if (!gap || p[0] !== gap.x) pursuitPoints.push(p);
}
const originalPursuitPoints = pursuitPoints.slice();
// Keep the saved node identities while moving the escape-gap legs clear of
// nearby houses and roadside obstacles at the Mega's larger footprint.
for (const [index, point] of Object.entries({
  8: [904, 80],
  9: [904, 118],
  10: [1042, 118],
  11: [1042, 80],
  25: [2157, -115],
  26: [2157, -75],
  37: [3310, 95],
  38: [3310, 135],
  39: [3332.2, 135],
  40: [3332.2, 95],
}))
  pursuitPoints[Number(index)] = point as Point;
const pursuitNodeId = ([x, z]: Point) => `cure-route-${originalPursuitPoints.findIndex(p => p[0] === x && p[1] === z)}`;
// Open ground beside the winding road: enter through the existing northern
// rubble breach, cross the clear eastern verge, then take the straight R7 apron.
// These links retain the road graph (including saved node IDs) and its obstacles.
const pursuitShortcuts: [Point, Point][] = [
  [cure.regions[5].route[1], [cureEscapeGaps[2].x - 5, cureEscapeGaps[2].z]],
  [cure.anchors['r6-r7-seam'], cure.regions[6].route[5]],
];
/** South round the sinkhole: the straight line from the last gap to the R7 seam would cross its bowl and rail. */
const sinkholeSouth = { id: 'cure-route-sinkhole-south', x: 3488, z: -24 };
export const curePursuitRoute = {
  // The final delivery approach closes the distant pursuit gap along these
  // reachable links; nearby pursuit uses the fast-stalker cruise speed.
  pressure: { from: pursuitNodeId(cure.regions[5].route[0]), trailM: 120 },
  nodes: [...pursuitPoints.map(([x, z], i) => ({ id: `cure-route-${i}`, x, z })), sinkholeSouth],
  links: [
    ...pursuitPoints.slice(1).map((_, i) => [`cure-route-${i}`, `cure-route-${i + 1}`] as [string, string]),
    ...pursuitShortcuts.map(([a, b]) => [pursuitNodeId(a), pursuitNodeId(b)] as [string, string]),
    [pursuitNodeId([cureEscapeGaps[2].x + 5, cureEscapeGaps[2].z]), sinkholeSouth.id] as [string, string],
    [sinkholeSouth.id, pursuitNodeId(cure.anchors['r6-r7-seam'])] as [string, string],
  ],
};
