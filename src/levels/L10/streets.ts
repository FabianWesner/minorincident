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
  [
    [2977, -5],
    [3577, -5],
  ],
];
export const serviceWidthM = 6;
export type Section = { a: Point; b: Point; width: number };

/** Every straight run of road the cure district paints (the view) and keeps clear (the layout): through streets, the approach, the layout roads. */
export function sections({ roads }: Pick<DistrictLayout, 'roads'>): Section[] {
  const approach: Point = [cure.bounds[0][0], cure.start[1]];
  const spans: Section[] = throughStreets.map(([a, b]) => ({ a, b, width: serviceWidthM }));
  spans.push({ a: approach, b: roads.edges[0].points[0], width: serviceWidthM });
  for (const { points, laneWidth: width } of roads.edges)
    for (let i = 1; i < points.length; i++) spans.push({ a: points[i - 1], b: points[i], width });
  return spans;
}
/** The same runs as lanes (centre line and half width). */
export const cureLanes = (layout: Pick<DistrictLayout, 'roads'>): Lane[] =>
  sections(layout).map((s, i) => ({ a: s.a, b: s.b, half: s.width / 2, id: `l10-road-${i}` }));
