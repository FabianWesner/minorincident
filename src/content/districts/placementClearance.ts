import { staticCollision } from '../assets/staticCollision';
import { inside } from './validate';
import { placementColliders } from './placementColliders';
import type { DistrictLayout, Placement, Tier } from './types';
import { dCos, dSin } from '../../core/deterministicMath';
import { findClear } from '../../core/findClear';

/**
 * Footprint test shared by the level layout rules (dressing, additions) and the layout overlap gate. A footprint is the
 * set of the asset's baked static-collision boxes, oriented by the placement transform, so a rotated barricade is tested as
 * a rotated rectangle and not as its fat axis-aligned hull. Low paving (top below 45 cm: steps, kerbs, slabs) is walkable
 * and never counts as an obstacle.
 */
type Pt = readonly [number, number];
export interface Footprint {
  id: string;
  poly: Pt[];
  y0: number;
  y1: number;
}
const WALKABLE_TOP = 0.45;

/** Placements whose collision boxes are ground-level or purely cosmetic never block anything. */
const cosmeticAssets: ReadonlySet<string> = new Set(['prop.flower']);
const exempt = (assetId: string) => assetId.startsWith('decal.') || assetId.startsWith('npc.') || cosmeticAssets.has(assetId);

/** Bounding sizes (manifest dimensions) of dressing assets that bake no collision box. */
const dimensions = new Map<string, { x: number; y: number; z: number }>([
  ['prop.pallet', { x: 1.011, y: 0.208, z: 1.2 }],
  ['prop.flower-box', { x: 0.562, y: 0.44, z: 1.264 }],
]);
/**
 * Footprints of one placement; `margin` grows every box sideways (clearance for the candidate being placed). `low` keeps the
 * ground-level boxes too, as a piece being placed must not lie on a fence foot or a kerb-side planter either; assets without
 * baked boxes (pallet) fall back to their manifest dimensions.
 */
export function footprints(p: Placement, margin = 0, low = false): Footprint[] {
  const shape = exempt(p.assetId) ? undefined : staticCollision[p.collisionId ?? p.assetId];
  if (!shape) return [];
  const d = dimensions.get(p.assetId),
    boxes =
      !shape.boxes.length && low && d
        ? [{ min: [-d.x / 2, 0.18, -d.z / 2] as [number, number, number], max: [d.x / 2, 0.18 + d.y, d.z / 2] as [number, number, number] }]
        : shape.boxes;
  const c = dCos(p.yaw),
    s = dSin(p.yaw);
  // Steps, plinths and forecourt islands of a building (top above 25 cm) are not paving: nothing may stand through them.
  const solidLow = (b: { max: readonly number[] }) => p.assetId.startsWith('bld.') && b.max[1] >= 0.25;
  return boxes
    .filter(b => low || b.max[1] >= WALKABLE_TOP || solidLow(b))
    .map((b, i) => {
      const xs = [b.min[0] * p.scale[0] - margin, b.max[0] * p.scale[0] + margin],
        zs = [b.min[2] * p.scale[2] - margin, b.max[2] * p.scale[2] + margin];
      const poly = [
        [xs[0], zs[0]],
        [xs[1], zs[0]],
        [xs[1], zs[1]],
        [xs[0], zs[1]],
      ].map(([x, z]): Pt => [x * c + z * s + p.position[0], -x * s + z * c + p.position[2]]);
      return { id: `${p.id}#${i}`, poly, y0: b.min[1] * p.scale[1] + p.position[1], y1: b.max[1] * p.scale[1] + p.position[1] };
    });
}

/** Separating-axis test of two convex polygons; touching edges do not count. */
function polysOverlap(a: readonly Pt[], b: readonly Pt[]): boolean {
  for (const poly of [a, b])
    for (let i = 0; i < poly.length; i++) {
      const [x0, z0] = poly[i],
        [x1, z1] = poly[(i + 1) % poly.length],
        nx = z0 - z1,
        nz = x1 - x0;
      let aMin = Infinity,
        aMax = -Infinity,
        bMin = Infinity,
        bMax = -Infinity;
      for (const [x, z] of a) {
        const d = x * nx + z * nz;
        aMin = Math.min(aMin, d);
        aMax = Math.max(aMax, d);
      }
      for (const [x, z] of b) {
        const d = x * nx + z * nz;
        bMin = Math.min(bMin, d);
        bMax = Math.max(bMax, d);
      }
      if (aMax <= bMin + 1e-6 || bMax <= aMin + 1e-6) return false;
    }
  return true;
}
type Bounds = { x0: number; x1: number; z0: number; z1: number };
// Footprints are immutable snapshots of placements; reuse their broad-phase bounds.
const footprintBounds = new WeakMap<readonly Pt[], Bounds>();
const bounds = (poly: readonly Pt[]): Bounds => {
  let box = footprintBounds.get(poly);
  if (!box) {
    box = { x0: Infinity, x1: -Infinity, z0: Infinity, z1: -Infinity };
    for (const [x, z] of poly) {
      box.x0 = Math.min(box.x0, x);
      box.x1 = Math.max(box.x1, x);
      box.z0 = Math.min(box.z0, z);
      box.z1 = Math.max(box.z1, z);
    }
    footprintBounds.set(poly, box);
  }
  return box;
};
export const footprintsOverlap = (a: Footprint, b: Footprint): boolean => {
  if (a.y1 <= b.y0 || b.y1 <= a.y0) return false;
  const p = bounds(a.poly),
    q = bounds(b.poly);
  if (p.x1 <= q.x0 || q.x1 <= p.x0 || p.z1 <= q.z0 || q.z1 <= p.z0) return false;
  return polysOverlap(a.poly, b.poly);
};

const overlapIndexes = new WeakMap<readonly Footprint[], FootprintIndex>();
/** Placement id of the first obstacle the candidate (grown by `margin`) cuts into, or undefined when it is clear. */
export function firstOverlap(candidate: Placement, obstacles: readonly Footprint[], margin = 0): string | undefined {
  const mine = footprints(candidate, margin, true);
  if (obstacles.length <= 32) {
    for (const o of obstacles) for (const m of mine) if (footprintsOverlap(m, o)) return o.id.split('#')[0];
    return undefined;
  }
  // Large obstacle sets (level dressing/fence rules) are reused for hundreds of candidates: bucket once by 4 m cells.
  let index = overlapIndexes.get(obstacles);
  if (!index) {
    index = new FootprintIndex(obstacles);
    overlapIndexes.set(obstacles, index);
  }
  const seen = new Set<Footprint>();
  for (const m of mine) {
    const b = bounds(m.poly);
    for (let x = Math.floor(b.x0 / 4); x <= Math.floor(b.x1 / 4); x++) {
      const column = index.buckets.get(x);
      if (!column) continue;
      for (let z = Math.floor(b.z0 / 4); z <= Math.floor(b.z1 / 4); z++) {
        const bucket = column.get(z);
        if (!bucket) continue;
        for (const o of bucket) {
          if (seen.has(o)) continue;
          seen.add(o);
          if (footprintsOverlap(m, o)) return o.id.split('#')[0];
        }
      }
    }
  }
  return undefined;
}

/**
 * Placements chosen by `pick` that cut into a solid collider of ANOTHER placement or of the level (jersey rails of a ramp, bridge
 * walls, authored blockers) in the horizontal plane and in height. Colliders carrying the placement's own id are skipped.
 * Complements `addedOverlaps`, which only sees placement footprints (PO 10-12: a wreck stuck in the bridge barrier).
 */
export function solidOverlaps(
  layout: DistrictLayout,
  tier: Tier,
  pick: (p: Placement) => boolean,
): { placement: string; assetId: string; collider: string }[] {
  const out: { placement: string; assetId: string; collider: string }[] = [];
  const solids = placementColliders(layout.placements, layout.colliders).filter(
    c => !c.walkable && !c.aabb.navOnly && c.minTier <= tier && c.maxTier >= tier,
  );
  // Flexible colliders are tested against every picked placement: precompute their owner and plane bounds once so the
  // broad phase is a handful of comparisons instead of building a polygon per placement/collider pair.
  const boxes = solids.map(c => ({
    c,
    owner: c.id.split('/')[0],
    minX: c.aabb.min[0],
    maxX: c.aabb.max[0],
    minY: c.aabb.min[1],
    maxY: c.aabb.max[1],
    minZ: c.aabb.min[2],
    maxZ: c.aabb.max[2],
  }));
  for (const p of layout.placements) {
    if (!pick(p) || p.minTier > tier || p.maxTier < tier) continue;
    const mine = footprints(p, 0, true);
    if (!mine.length) continue;
    const mineBoxes = mine.map(m => ({ ...bounds(m.poly), y0: m.y0, y1: m.y1 }));
    for (const s of boxes) {
      if (s.owner === p.id) continue;
      if (!mineBoxes.some(b => b.x1 > s.minX && b.x0 < s.maxX && b.z1 > s.minZ && b.z0 < s.maxZ && b.y1 > s.minY && b.y0 < s.maxY))
        continue;
      const { min, max } = s.c.aabb,
        other: Footprint = {
          id: s.c.id,
          poly: [
            [min[0], min[2]],
            [max[0], min[2]],
            [max[0], max[2]],
            [min[0], max[2]],
          ],
          y0: min[1],
          y1: max[1],
        };
      if (mine.some(m => footprintsOverlap(m, other))) out.push({ placement: p.id, assetId: p.assetId, collider: s.c.id });
    }
  }
  return out;
}

/** Placements nudged off solids by every level layout: vehicles and free-standing equipment that is never part of an authored
 * composition (e.g. a light tower through a privacy fence corner). */
export const freestanding = (p: Placement): boolean =>
  p.assetId.startsWith('veh.') || /^prop\.(light-tower|generator|porta-potty|vending-machine)/.test(p.assetId);

/**
 * Moves every placement chosen by `pick` that cuts into a solid (see `solidOverlaps`, every tier) or another placement to the
 * nearest clear spot (vehicles slide along their own axis first). Returns the ids it moved.
 */
/** Walkable seating: a low seat collider counts as floor, not as a solid. */
const walkableSeat = /^prop\.(bench|garden-seat|slatted-seat|splintered-seat)$/;

export function moveOffSolids(layout: DistrictLayout, pick: (p: Placement) => boolean): string[] {
  const moved: string[] = [],
    tiers = [0, 2, 5] as const;
  const bad = new Set(tiers.flatMap(t => solidOverlaps(layout, t, pick).map(o => o.placement)));
  for (const p of layout.placements) {
    if (!bad.has(p.id)) continue;
    const solids: Footprint[] = placementColliders(layout.placements, layout.colliders)
      .filter(c => !c.walkable && !c.aabb.navOnly && c.id.split('/')[0] !== p.id)
      .map(c => ({
        id: c.id,
        poly: [
          [c.aabb.min[0], c.aabb.min[2]],
          [c.aabb.max[0], c.aabb.min[2]],
          [c.aabb.max[0], c.aabb.max[2]],
          [c.aabb.min[0], c.aabb.max[2]],
        ] as Pt[],
        y0: c.aabb.min[1],
        y1: c.aabb.max[1],
      }));
    // Benches and seats are walkable (no solid) but the move must not land on one either. Grown by 0.25 m: a turned
    // vehicle's collider is the axis-aligned box of its footprint, which reaches past the oriented footprint.
    const seats = layout.placements.filter(q => q.id !== p.id && walkableSeat.test(q.assetId)).flatMap(q => footprints(q, 0.25, true));
    const spot = findClearSpot(layout, p, solids.concat(seats), {
      slide: p.assetId.startsWith('veh.'),
      margin: 0.15,
      maxRadius: 12,
      lawnOk: true,
    });
    if (!spot) continue;
    const [dx, dz] = [spot[0] - p.position[0], spot[1] - p.position[2]];
    p.position = [spot[0], p.position[1], spot[1]];
    p.visualAabb = {
      min: [p.visualAabb.min[0] + dx, p.visualAabb.min[1], p.visualAabb.min[2] + dz],
      max: [p.visualAabb.max[0] + dx, p.visualAabb.max[1], p.visualAabb.max[2] + dz],
    };
    moved.push(p.id);
  }
  return moved;
}

/** Everything in the layout that is solid enough to cut into: placement footprints plus authored colliders (merged planters). */
export function obstaclesOf(layout: DistrictLayout, tier: Tier, skip: ReadonlySet<string> = new Set()): Footprint[] {
  const placed = new Set(layout.placements.map(p => p.id)),
    live = (o: { minTier: Tier; maxTier: Tier }) => o.minTier <= tier && o.maxTier >= tier;
  const out = layout.placements.filter(p => !skip.has(p.id) && live(p)).flatMap(p => footprints(p));
  for (const c of layout.colliders)
    if (live(c) && !placed.has(c.id.split('/')[0]) && !skip.has(c.id) && !c.walkable && c.aabb.max[1] >= WALKABLE_TOP) {
      const { min, max } = c.aabb;
      out.push({
        id: `${c.id}#0`,
        poly: [
          [min[0], min[2]],
          [max[0], min[2]],
          [max[0], max[2]],
          [min[0], max[2]],
        ],
        y0: min[1],
        y1: max[1],
      });
    }
  return out;
}

/** Front gardens: the loose-prop and vehicle rules keep dressing out of them. */
export const inLawn = (layout: DistrictLayout, x: number, z: number): boolean =>
  layout.lawns.some(l => x >= l.min[0] && x <= l.max[0] && z >= l.min[1] && z <= l.max[1]);

/** Append-only obstacle index for one dressing pass. Footprints are immutable. */
export class FootprintIndex {
  readonly buckets = new Map<number, Map<number, Footprint[]>>();
  constructor(obstacles: readonly Footprint[]) {
    this.add(obstacles);
  }
  add(obstacles: readonly Footprint[]): void {
    const buckets = this.buckets;
    for (const obstacle of obstacles) {
      const box = bounds(obstacle.poly);
      for (let x = Math.floor(box.x0 / 4); x <= Math.floor(box.x1 / 4); x++) {
        let column = buckets.get(x);
        if (!column) buckets.set(x, (column = new Map()));
        for (let z = Math.floor(box.z0 / 4); z <= Math.floor(box.z1 / 4); z++) {
          let bucket = column.get(z);
          if (!bucket) column.set(z, (bucket = []));
          bucket.push(obstacle);
        }
      }
    }
  }
}

/**
 * Nearest clear spot for `p`, same yaw. Vehicles first slide along their own axis (a car pulled back until its bumper just
 * touches the post reads as parked against it, never driven through it), then everything spirals outwards. A spot must be
 * inside the district, outside every garden and clear of all `obstacles` by `margin`; `accept` adds level-specific rules.
 */
export function findClearSpot(
  layout: DistrictLayout,
  p: Placement,
  obstacles: readonly Footprint[],
  opts: {
    margin?: number;
    slide?: boolean;
    lawnOk?: boolean;
    accept?: (x: number, z: number) => boolean;
    maxRadius?: number;
    index?: FootprintIndex;
  } = {},
): [number, number] | undefined {
  const margin = opts.margin ?? 0.1,
    [x0, , z0] = p.position;
  const buckets = (opts.index ?? new FootprintIndex(obstacles)).buckets;
  const at = (x: number, z: number): boolean => {
    if (!inside([x, z], layout.bounds) || (!opts.lawnOk && inLawn(layout, x, z)) || opts.accept?.(x, z) === false) return false;
    for (const mine of footprints({ ...p, position: [x, p.position[1], z] }, margin, true)) {
      const box = bounds(mine.poly);
      for (let bx = Math.floor(box.x0 / 4); bx <= Math.floor(box.x1 / 4); bx++)
        for (let bz = Math.floor(box.z0 / 4); bz <= Math.floor(box.z1 / 4); bz++) {
          for (const obstacle of buckets.get(bx)?.get(bz) ?? []) if (footprintsOverlap(mine, obstacle)) return false;
        }
    }
    return true;
  };
  if (at(x0, z0)) return [x0, z0];
  if (opts.slide)
    for (let d = 0.1; d <= 4; d += 0.1)
      for (const k of [d, -d]) {
        const x = x0 + dCos(p.yaw) * k,
          z = z0 - dSin(p.yaw) * k;
        if (at(x, z)) return [x, z];
      }
  const spot = findClear({ x: x0, z: z0 }, { from: 0.25, to: opts.maxRadius ?? 12, step: 0.25 }, q => at(q.x, q.z));
  return spot && [spot.x, spot.z];
}

/** Overlapping pairs between `added` placements and the rest of the layout (the layout overlap gate). */
export function addedOverlaps(
  layout: DistrictLayout,
  tier: Tier,
  added: (p: Placement) => boolean,
): { a: string; b: string; assetA: string; assetB: string }[] {
  const all = layout.placements.filter(p => p.minTier <= tier && p.maxTier >= tier),
    byId = new Map(all.map(p => [p.id, p] as const)),
    out: { a: string; b: string; assetA: string; assetB: string }[] = [];
  const foot = new Map(all.map(p => [p.id, footprints(p, 0, added(p))] as const));
  const mine = all.filter(p => added(p));
  for (const p of mine)
    for (const q of all) {
      if (q.id === p.id || (added(q) && q.id < p.id)) continue;
      if (foot.get(p.id)!.some(a => foot.get(q.id)!.some(b => footprintsOverlap(a, b))))
        out.push({ a: p.id, b: q.id, assetA: p.assetId, assetB: byId.get(q.id)!.assetId });
    }
  return out;
}

/**
 * Nudges movable placements (vehicles and loose street furniture) that cut into another live placement to the nearest clear
 * spot; fixed geometry (buildings, fences, hedges, beds) never moves. Returns the ids it moved so callers can drop stale colliders.
 */
