/**
 * Solid shell of the drawn Lakeshore station (int.metro-station = int.vaulted-concourse, tools/blender/sslib/concourse.py,
 * placed at z = -8, so world z = -8 - Blender y).
 *
 * PO 12-15 (first person, L6): "I can walk through the wall." The frozen D-SUBWAY layout carries the station's old
 * exported helper boxes, whose back wall, platform columns and lintels came out as 0.3 m horizontal slabs at head
 * height (Y/Z size swap in the export), and nothing closed the open void behind the hall and north of the platform
 * ends. The courier walked through the drawn back wall and its service doors into the void (z < -18), through the ten
 * cast-iron columns, out of the hall's open sides (|x| > 15, z > -9.2) and off the platform's north edge (|x| > 15,
 * z < 2). These boxes follow the drawn mesh; generated layout data stays untouched.
 */
import { l6 } from './data';
import { subwayDistrictId, type DistrictLayout, type Point, type StaticCollider } from '../../content/districts/types';

type Box = { min: [number, number, number]; max: [number, number, number] };
const top = 5;
const solid = (id: string, aabb: Box): StaticCollider => ({ id: `l6-shell/${id}`, aabb, minTier: 0, maxTier: 5 });

/** Station shell solids, world space. */
export function stationShell(): StaticCollider[] {
  const boxes: StaticCollider[] = [
    // Back wall incl. both service doorways (leaves drawn closed; nothing is built behind them). Dado face at z -17.6.
    solid('back-wall', { min: [-15, 0.6, -18.3], max: [15, top, -17.6] }),
    // The hall returns stop at z -9.2; from there to the platform the hall sides open onto undrawn space.
    ...[-1, 1].map(k => solid(`hall-side-${k}`, { min: [k < 0 ? -15.3 : 14.6, 0.6, -9.6], max: [k < 0 ? -14.6 : 15.3, top, 2] })),
    // North edge of the platform beyond the hall (the hall floor ends at |x| 15, the island at z 2).
    ...[-1, 1].map(k => solid(`platform-north-${k}`, { min: [k < 0 ? -30 : 15, 0.6, 1.6], max: [k < 0 ? -15 : 30, top, 2] })),
  ];
  // Ten cast-iron columns on the island (Blender y -17/-11): base shoe 0.85 x 0.63 m, shaft under 0.5 m radius.
  for (const x of [-24, -12, 0, 12, 24])
    for (const z of [3, 9]) boxes.push(solid(`column-${x}-${z}`, { min: [x - 0.43, 0.6, z - 0.35], max: [x + 0.43, top, z + 0.35] }));
  // Ticket dispensers against the back wall (Blender (-5.8|-3.5, 8.7), 1.45 x 1.0 x 2.1 m).
  for (const x of [-5.8, -3.5]) boxes.push(solid(`dispenser-${x}`, { min: [x - 0.73, 0.6, -17.2], max: [x + 0.73, 2.7, -16.2] }));
  // Ticket-gate housings (concourse.py `gates`: skid 0.84 x 1.825 m, lid/punch top 1.66 m, Blender y -5 = world z -3). The
  // 0.96 m gaps between neighbours and the central aisle stay open; actors walked through the housings themselves.
  for (const x of ticketGateXs) boxes.push(solid(`ticket-gate-${x}`, { min: [x - 0.42, 0.6, -3.92], max: [x + 0.42, 1.66, -2.08] }));
  return boxes;
}
/** Ticket-gate centres (world x = Blender x): two banks on 1.8 m centres either side of the central aisle (art lane layout,
 * concourse.py `for i in (-7,-6,2,3,4,5,6)`). Keep in step with the drawn gates (tests/engine/l6-station-walls.test.ts). */
export const ticketGateXs = [-7, -6, 2, 3, 4, 5, 6].map(i => +(i * 1.8).toFixed(1));

const rect = (a: number, b: number, c: number, d: number): Point[] => [
  [a, b],
  [c, b],
  [c, d],
  [a, d],
  [a, b],
];
/** Sealed pockets behind the shell: behind the back wall, and beside the hall north of the platform. No floor is drawn. */
export const sealedPockets: Point[][] = [rect(-30, -28, 30, -18.3), rect(-30, -28, -15.3, 1.6), rect(15.3, -28, 30, 1.6)];
/** The service-door anchors sit on the door line (z -18), now inside the wall: mission markers and steering use the hall side. */
export const serviceDoorAnchorZ = -16.6;

/** Geometry step for the subway district: shell solids, gate bulkheads and sealed pockets on a layout copy. */
export function closeStationShell(layout: DistrictLayout): DistrictLayout {
  if (layout.district !== subwayDistrictId) return layout;
  return {
    ...layout,
    colliders: layout.colliders.filter(c => !c.id.startsWith('l6-shell/')).concat(stationShell(), gateBulkheads()),
    walkable: { ...layout.walkable, excluded: [...layout.walkable.excluded, ...sealedPockets] },
  };
}

/** PO 12-16 "there are gaps left and right of the gate ... there should be a solid wall": each service gate stands in a
 * wall-to-wall bulkhead (the drawn one is `bulkhead()` in views/ironwork.ts). Both jambs run from the tunnel walls to the
 * 2.2 m opening the gate entity closes, over the low jersey barriers the generated layout places there. */
export function gateBulkheads(): StaticCollider[] {
  const { half, base, top, opening, bore } = l6.gate.wall;
  return l6.gates.flatMap(x =>
    [-1, 1].map(k =>
      solid(`gate-bulkhead-${x}-${k}`, {
        min: [x - half, base, k < 0 ? l6.tunnel.z - bore : l6.tunnel.z + opening],
        max: [x + half, top, k < 0 ? l6.tunnel.z - opening : l6.tunnel.z + bore],
      }),
    ),
  );
}
