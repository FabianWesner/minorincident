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
import { subwayDistrictId, type DistrictLayout, type Point, type StaticCollider } from '../../content/districts/types';

type Box = { min: [number, number, number]; max: [number, number, number] };
const top = 5;
const solid = (id: string, aabb: Box): StaticCollider => ({ id: `l6-shell/${id}`, aabb, walkable: false, minTier: 0, maxTier: 5 });

/** Station shell solids, world space. */
export function stationShell(): StaticCollider[] {
  const boxes: StaticCollider[] = [
    // Back wall incl. both service doorways (leaves drawn closed; nothing is built behind them). Dado face at z -17.6.
    solid('back-wall', { min: [-15, 0.6, -18.3], max: [15, top, -17.6] }),
    // The hall returns stop at z -9.2; from there to the platform the hall sides open onto undrawn space.
    ...[-1, 1].map(k =>
      solid(`hall-side-${k}`, { min: [k < 0 ? -15.3 : 14.6, 0.6, -9.6], max: [k < 0 ? -14.6 : 15.3, top, 2] }),
    ),
    // North edge of the platform beyond the hall (the hall floor ends at |x| 15, the island at z 2).
    ...[-1, 1].map(k => solid(`platform-north-${k}`, { min: [k < 0 ? -30 : 15, 0.6, 1.6], max: [k < 0 ? -15 : 30, top, 2] })),
  ];
  // Ten cast-iron columns on the island (Blender y -17/-11): base shoe 0.85 x 0.63 m, shaft under 0.5 m radius.
  for (const x of [-24, -12, 0, 12, 24])
    for (const z of [3, 9]) boxes.push(solid(`column-${x}-${z}`, { min: [x - 0.43, 0.6, z - 0.35], max: [x + 0.43, top, z + 0.35] }));
  // Ticket dispensers against the back wall (Blender (-5.8|-3.5, 8.7), 1.45 x 1.0 x 2.1 m).
  for (const x of [-5.8, -3.5]) boxes.push(solid(`dispenser-${x}`, { min: [x - 0.73, 0.6, -17.2], max: [x + 0.73, 2.7, -16.2] }));
  return boxes;
}

const rect = (a: number, b: number, c: number, d: number): Point[] => [
  [a, b],
  [c, b],
  [c, d],
  [a, d],
  [a, b],
];
/** Sealed pockets behind the shell: behind the back wall, and beside the hall north of the platform. No floor is drawn. */
export const sealedPockets: Point[][] = [rect(-30, -28, 30, -18.3), rect(-30, -28, -15.3, 1.6), rect(15.3, -28, 30, 1.6)];
/** The service-door anchors sat on the door line (z -18), now inside the wall: markers and steering use the hall side. */
export const serviceDoorAnchorZ = -16.6;
const doorAnchors = ['maintenance-a', 'maintenance-b', 'service-0', 'service-1'];

/** Geometry step for the subway district: shell solids, sealed pockets and hall-side door anchors on a layout copy. */
export function closeStationShell(layout: DistrictLayout): DistrictLayout {
  if (layout.district !== subwayDistrictId) return layout;
  const anchors = { ...layout.anchors };
  for (const name of doorAnchors) {
    const a = anchors[name];
    if (a) anchors[name] = { ...a, position: [a.position[0], a.position[1], serviceDoorAnchorZ] };
  }
  return {
    ...layout,
    anchors,
    colliders: layout.colliders.filter(c => !c.id.startsWith('l6-shell/')).concat(stationShell()),
    walkable: { ...layout.walkable, excluded: [...layout.walkable.excluded, ...sealedPockets] },
  };
}
