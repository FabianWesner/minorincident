import { dHypot } from '../../core/deterministicMath';
import { findClearSpot, footprints } from './placementClearance';
import { placementColliders } from './placementColliders';
import type { DistrictLayout, Placement } from './types';

/**
 * Lane clearance (PO L10 6cfd8e02: "A tree in the middle of the road?"): what may stand on a drivable lane and how a piece that
 * should not is slid sideways off it. Shared by the level layout preparation, the L10 decor and the placement sweep
 * (tools/qa/placement-sweep). Pure geometry, deterministic.
 */
export type Pt = readonly [number, number];
export interface Lane {
  a: Pt;
  b: Pt;
  half: number;
  id: string;
}

/** Things that belong on a road: vehicles, wrecks and debris, cones, barriers, cordons, checkpoints, road kill, abandoned goods. */
export const roadObject =
  /^(veh\.|decay\.|debris\.|decal\.|wpn\.|util\.|haz\.|npc\.|kit\.(army-checkpoint|highway|crossing|road|checkpoint|barrier)|int\.metro|prop\.(traffic-cone|barricade|jersey|sandbag|pallet|crates?$|mil-fence|cure-mil-fence|crowd-fence|shopping-cart|vending-cart|tear-gas|l10-(quarantine-tape|quarantine-gantry|corpse|cow-carcass|abandoned)|road|stop-sign|caution|wheel|tyre|tire|trash|barrel|spike|cone))/;
/** Never on a lane, whatever the layout flags: living scenery, grave and farm story pieces, street furniture, camp kit. */
export const sceneryNeverOnRoad =
  /^(veg\.|prop\.(tree|street-tree|bush|garden-bush|hedge|flower|grass|farm-scarecrow|l10-(grave|shovel)|bench|mailbox|picket-fence|privacy-fence|garden-seat|slatted-seat|fire-hydrant|street-lamp|utility-pole|tent|folding-chair|emergency-light|medical-cooler|cure-generator|cure-iso-tent|cure-drum))/;
/** Authored story set pieces that stand in or across the road on purpose (gates, gap visuals, billboards, effigies). */
export const authoredOnRoad = /^(l10-setpiece-|r3-gap-|l10-gap-|l10-hangar-|l10-dispersal-)/;

const sub = (a: Pt, b: Pt): [number, number] => [a[0] - b[0], a[1] - b[1]];
export function segDist(p: Pt, a: Pt, b: Pt): number {
  const d = sub(b, a),
    l = d[0] * d[0] + d[1] * d[1] || 1;
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1]) / l));
  return dHypot(p[0] - a[0] - t * d[0], p[1] - a[1] - t * d[1]);
}
const cross = (o: Pt, a: Pt, b: Pt) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
const segsCross = (a: Pt, b: Pt, c: Pt, d: Pt) => cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0;
export function insidePoly(p: Pt, poly: readonly Pt[]): boolean {
  let r = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [x, z] = poly[i],
      [xx, zz] = poly[j];
    if (z > p[1] !== zz > p[1] && p[0] < ((xx - x) * (p[1] - z)) / (zz - z) + x) r = !r;
  }
  return r;
}
/** Smallest distance between segment a-b and a polygon (0 when they touch or cross). */
export function polySegDist(poly: readonly Pt[], a: Pt, b: Pt): number {
  if (insidePoly(a, poly) || insidePoly(b, poly)) return 0;
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i],
      q = poly[(i + 1) % poly.length];
    if (segsCross(a, b, p, q)) return 0;
    best = Math.min(best, segDist(p, a, b), segDist(a, p, q), segDist(b, p, q));
  }
  return best;
}

/** Whether two convex polygons overlap (separating axes; touching edges do not count). */
export function polysCut(a: readonly Pt[], b: readonly Pt[]): boolean {
  for (const poly of [a, b])
    for (let i = 0; i < poly.length; i++) {
      const [x0, z0] = poly[i],
        [x1, z1] = poly[(i + 1) % poly.length],
        nx = z0 - z1,
        nz = x1 - x0;
      const range = (q: readonly Pt[]) => q.map(([x, z]) => x * nx + z * nz);
      const ra = range(a),
        rb = range(b);
      if (Math.max(...ra) <= Math.min(...rb) + 1e-6 || Math.max(...rb) <= Math.min(...ra) + 1e-6) return false;
    }
  return true;
}

/** The obstacle polygons of one placement: its tall collision boxes, else a trunk-sized box round the centre. */
export function obstaclePolys(p: Placement): Pt[][] {
  const boxes = footprints(p, 0, false);
  if (boxes.length) return boxes.map(f => f.poly as Pt[]);
  const c = Math.min(0.6, (p.visualAabb.max[0] - p.visualAabb.min[0]) / 2, (p.visualAabb.max[2] - p.visualAabb.min[2]) / 2);
  const [x, , z] = p.position;
  return [
    [
      [x - c, z - c],
      [x + c, z - c],
      [x + c, z + c],
      [x - c, z + c],
    ],
  ];
}

export function lanesOf(roads: DistrictLayout['roads']): Lane[] {
  return roads.edges.flatMap(e => e.points.slice(1).map((b, i) => ({ a: e.points[i], b, half: e.laneWidth / 2, id: e.id })));
}
/** The lane a placement's footprint cuts into (more than 5 cm inside the asphalt), if any. */
export function laneHit(polys: readonly (readonly Pt[])[], lanes: readonly Lane[]): Lane | undefined {
  return lanes.find(l => {
    // The lane is its flat-ended rectangle (a bend's outer corner is not road); an elevated piece (a deck) is not on the ground lane.
    const d = sub(l.b, l.a),
      len = dHypot(d[0], d[1]) || 1;
    const n: Pt = [(-d[1] / len) * (l.half - 0.05), (d[0] / len) * (l.half - 0.05)];
    const rect: Pt[] = [
      [l.a[0] + n[0], l.a[1] + n[1]],
      [l.b[0] + n[0], l.b[1] + n[1]],
      [l.b[0] - n[0], l.b[1] - n[1]],
      [l.a[0] - n[0], l.a[1] - n[1]],
    ];
    return polys.some(poly => polysCut(rect, poly));
  });
}
/** Decor vehicles that are not road blockers (jams, road wrecks, heroes) are scenery beside the road: wrecks and tanks belong on the verge or in the field. */
export const roadBlockerDecor = /(jam|-road-|block|hero)/;
export const offRoadVehicle = (p: Placement): boolean => !!p.decor && p.assetId.startsWith('veh.') && !roadBlockerDecor.test(p.id);
/** The lanes a placement must clear: an off-road vehicle also keeps off the kerb/verge strip beside each lane. */
export const lanesFor = (p: Placement, lanes: readonly Lane[]): Lane[] =>
  offRoadVehicle(p) ? lanes.map(l => ({ ...l, half: l.half + 1.65 })) : [...lanes];
/** Should this placement be off the lanes? (an authored `allowRoad` base piece only when it is scenery) */
export function belongsOffRoad(p: Placement): boolean {
  if (offRoadVehicle(p)) return true;
  if (authoredOnRoad.test(p.id) || roadObject.test(p.assetId)) return false;
  return sceneryNeverOnRoad.test(p.assetId) || !(p.allowRoad && !p.decor);
}

/**
 * The sideways shift (dx, dz) that takes `p` clear of every lane by `margin` metres, along the normal of the lane it stands on,
 * or undefined when it is clear already or no shift within 12 m clears all lanes.
 */
export function laneShift(
  p: Placement,
  lanes: readonly Lane[],
  margin = 0.5,
  /** Rejects a spot (its moved footprint polygons) that cuts into something else; the other side of the lane is tried then. */
  blocked: (moved: readonly (readonly Pt[])[]) => boolean = () => false,
): [number, number] | undefined {
  const first = slide(p, lanes, margin, 0);
  const ok = (s: [number, number] | undefined) =>
    s && !blocked(obstaclePolys(p).map(poly => poly.map(([x, z]) => [x + s[0], z + s[1]] as Pt)));
  if (ok(first)) return first;
  for (const side of [1, -1] as const) {
    const other = slide(p, lanes, margin, side);
    if (ok(other)) return other;
  }
  return undefined;
}
/** `force` 0 slides to the side the piece's centre is on; +-1 slides to the left/right of the lane's travel direction. */
function slide(p: Placement, lanes: readonly Lane[], margin: number, force: 0 | 1 | -1): [number, number] | undefined {
  const polys = obstaclePolys(p);
  let shift: [number, number] = [0, 0];
  for (let round = 0; round < 6; round++) {
    const moved = polys.map(poly => poly.map(([x, z]) => [x + shift[0], z + shift[1]] as Pt));
    const lane = laneHit(moved, lanes);
    if (!lane) return shift[0] || shift[1] ? shift : undefined;
    const d = sub(lane.b, lane.a),
      l = dHypot(d[0], d[1]) || 1;
    const n: [number, number] = [-d[1] / l, d[0] / l];
    const c: Pt = [p.position[0] + shift[0], p.position[2] + shift[1]];
    const signed = (c[0] - lane.a[0]) * n[0] + (c[1] - lane.a[1]) * n[1];
    const side = force || (signed >= 0 ? 1 : -1);
    // How far the footprint reaches towards the lane from its centre.
    const reach = Math.max(...moved.flat().map(q => -side * ((q[0] - c[0]) * n[0] + (q[1] - c[1]) * n[1])), 0);
    const need = lane.half + margin + reach - side * signed;
    if (need <= 0 || need > 12 + lane.half) return undefined;
    shift = [shift[0] + side * n[0] * need, shift[1] + side * n[1] * need];
  }
  return undefined;
}

/** Applies a sideways shift to a placement (position and visual box). */
export function shiftPlacement(p: Placement, [dx, dz]: [number, number]): void {
  p.position[0] += dx;
  p.position[2] += dz;
  p.visualAabb.min[0] += dx;
  p.visualAabb.max[0] += dx;
  p.visualAabb.min[2] += dz;
  p.visualAabb.max[2] += dz;
}

/**
 * Slides every scenery/fixture/decor piece off the lanes in a layout (colliders move with their placement). Returns the ids it
 * could not clear (left where they were).
 */
export function clearLayoutLanes(layout: DistrictLayout, lanes: readonly Lane[], pick: (p: Placement) => boolean = () => true): string[] {
  const stuck: string[] = [];
  for (const p of layout.placements) {
    if (!pick(p) || !belongsOffRoad(p) || p.assetId.startsWith('bld.')) continue;
    const mine = lanesFor(p, lanes);
    if (!laneHit(obstaclePolys(p), mine)) continue;
    const shift = laneShift(p, mine);
    if (!shift) {
      stuck.push(p.id);
      continue;
    }
    moveWithColliders(layout, p, shift);
  }
  return stuck;
}

/** Shifts a placement together with its colliders. */
export function moveWithColliders(layout: DistrictLayout, p: Placement, shift: [number, number]): void {
  shiftPlacement(p, shift);
  for (const c of layout.colliders)
    if (c.id.split('/')[0] === p.id) {
      c.aabb.min[0] += shift[0];
      c.aabb.max[0] += shift[0];
      c.aabb.min[2] += shift[1];
      c.aabb.max[2] += shift[1];
    }
}

const pointPolyDist = (q: Pt, poly: readonly Pt[]) =>
  insidePoly(q, poly) ? 0 : Math.min(...poly.map((a, i) => segDist(q, a, poly[(i + 1) % poly.length])));

/**
 * Moves vehicles and props that stand on a door/pickup/objective anchor (matching `names`) to the nearest clear spot, at least
 * `gap` metres from it. Returns the ids that found no spot.
 */
export function clearAnchors(layout: DistrictLayout, names: RegExp, pick: (p: Placement) => boolean, gap = 1.2): string[] {
  const stuck: string[] = [];
  for (const [name, pose] of Object.entries(layout.anchors)) {
    if (!names.test(name)) continue;
    const at: Pt = [pose.position[0], pose.position[2]];
    for (const p of layout.placements) {
      if (!pick(p) || p.maxTier < 0 || p.assetId.startsWith('bld.')) continue;
      if (!obstaclePolys(p).some(poly => pointPolyDist(at, poly) < 0.01)) continue;
      const solids = placementColliders(layout.placements, layout.colliders)
        .filter(c => !c.walkable && !c.aabb.navOnly && c.id.split('/')[0] !== p.id)
        .map(c => ({
          id: c.id,
          poly: [
            [c.aabb.min[0], c.aabb.min[2]],
            [c.aabb.max[0], c.aabb.min[2]],
            [c.aabb.max[0], c.aabb.max[2]],
            [c.aabb.min[0], c.aabb.max[2]],
          ] as [number, number][],
          y0: c.aabb.min[1],
          y1: c.aabb.max[1],
        }));
      const spot = findClearSpot(layout, p, solids, {
        slide: p.assetId.startsWith('veh.'),
        margin: 0.15,
        maxRadius: 10,
        lawnOk: true,
        accept: (x, z) => !obstaclePolys({ ...p, position: [x, p.position[1], z] }).some(poly => pointPolyDist(at, poly) < gap),
      });
      if (!spot) {
        stuck.push(p.id);
        continue;
      }
      moveWithColliders(layout, p, [spot[0] - p.position[0], spot[1] - p.position[2]]);
    }
  }
  return stuck;
}
