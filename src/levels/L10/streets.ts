import { crossingCrash } from '../../content/districts/crossingCrash';
import type { DistrictLayout, Point } from '../../content/districts/types';
import type { Lane } from '../../content/districts/laneClearance';
import { cure } from './district';

/** Streets the cure district paints beyond its walking route: the through streets that run on from the route's corners. */
export const throughStreets: [Point, Point][] = [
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
  // Ends 4 m short of the farmhouse (house-c:2226, x 3549.8..3559.2) that stands across its old line to the route at x = 3577.
  [
    [2977, -5],
    [3546, -5],
  ],
];
export const serviceWidthM = 6;
export const shoulderM = 1.65;
export const farmAccessWidthM = 8;
export type Section = { a: Point; b: Point; width: number };

/** Every straight run of road the cure district paints (the view) and keeps clear (the layout): through streets, the approach, the layout roads. */
export function sections({ roads }: Pick<DistrictLayout, 'roads'>): Section[] {
  // The approach starts on the crash site's far bank road piece (shared, CrossingSite), its dead-end run-out (half width plus the
  // shoulder) ending at the gully's lip: the river west of it is the crash site's.
  const approach: Point = [crossingCrash.gully.x + crossingCrash.gully.half + serviceWidthM / 2 + shoulderM, cure.start[1]];
  const spans: Section[] = throughStreets.map(([a, b]) => ({ a, b, width: serviceWidthM }));
  spans.push({ a: approach, b: roads.edges[0].points[0], width: serviceWidthM });
  for (const { points, laneWidth: width } of roads.edges)
    for (let i = 1; i < points.length; i++) spans.push({ a: points[i - 1], b: points[i], width });
  return spans;
}
/** The same runs as lanes (centre line and half width). */
export const cureLanes = (layout: Pick<DistrictLayout, 'roads'>): Lane[] =>
  sections(layout).map((s, i) => ({ a: s.a, b: s.b, half: s.width / 2, id: `l10-road-${i}` }));

/** Layout roads that are not on the walking route (layouts/D-CURE/layout.py): the industrial service loop and the motor-pool loop. */
const serviceLoops: Point[][] = [
  [
    [1297, 25],
    [1297, -55],
    [1517, -55],
    [1747, -55],
    [1747, 25],
  ],
  [
    [1897, 25],
    [1897, 110],
    [2137, 110],
    [2397, 110],
    [2397, -5],
  ],
  // R6 keeps the straight road it shipped with (layout.py UNDRESSED_ROUTE_POINTS); routes.json has the sinkhole rim points in it.
  [
    [3317, 95],
    [3577, 95],
  ],
];
/** Every centre line of drivable road in the cure district (route, detours, through streets, service loops), for decor fitting. */
export const cureRoadLines: Point[][] = [
  ...cure.regions.map(r => r.route),
  ...cure.detours.map(d => d.route),
  ...throughStreets,
  ...serviceLoops,
];
export const cureRoadLanes: Lane[] = cureRoadLines.flatMap((line, k) =>
  line.slice(1).map((b, i) => ({ a: line[i], b, half: serviceWidthM / 2, id: `l10-line-${k}-${i}` })),
);
