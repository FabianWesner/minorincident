import { crossingCrash } from '../../content/districts/crossingCrash';
import type { DistrictLayout, Point } from '../../content/districts/types';
import type { Lane } from '../../content/districts/laneClearance';
import { cure } from './district';

/** Streets the cure district paints beyond its walking route: the through streets that run on from the route's corners. */
export const throughStreets: [Point, Point][] = [
  [
    [787, 25],
    [857, 25],
  ],
  [
    [937, 25],
    [1027, 25],
  ],
  [
    [1097, 25],
    [1207, 25],
  ],
  [
    [1457, 45],
    [1677, 45],
  ],
];
export const serviceWidthM = 6;
export const shoulderM = 1.65;
export const farmAccessWidthM = 8;
export const apronWidthM = 14;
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

/** Every centre line of drivable road in the cure district (route, detours, through streets, service loops), for decor fitting. */
export const cureRoadLines: Point[][] = [
  ...cure.regions.map(r => r.route),
  ...cure.detours.map(d => d.route),
  ...throughStreets,
  [[1580, 95], [1677, 95]],
];
export const cureRoadLanes: Lane[] = cureRoadLines.flatMap((line, k) =>
  line.slice(1).map((b, i) => ({ a: line[i], b, half: serviceWidthM / 2, id: `l10-line-${k}-${i}` })),
);
