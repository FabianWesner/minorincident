import { metroIngressColliders } from './metroIngress';
import { highwayColliders } from './highwayRamp';
import { staticCollision } from '../assets/staticCollision';
import { worldAssets } from '../assets/worldDefinitions';
import physicsAssets from '../../data/physicsAssets';
import { pushableProps } from '../../data/pushableProps';
import { objectDimensions, solidObject, walkThroughObjects } from '../../data/objectCollision';
import type { Placement, StaticCollider, Aabb } from './types';
import { dCos, dSin } from '../../core/deterministicMath';

/** Same compound GLB boxes serve physics, navigation and the debug overlay.
 * Transform every component by the placement, rather than filling a building's
 * manifest footprint (which includes roofs/canopies and open forecourts). */
/** Walkable surfaces the compound GLB boxes miss: the Fire Station 3 bay floor (model 'Interior floor', top 0.53 m, x -4.8..1.5, z -5.125..3.325)
 * lies above the 0.3 m apron slab, so without it the courier and firefighters stand 23 cm inside the visible floor. */
const extraSupports: Record<string, { min: [number, number, number]; max: [number, number, number] }[]> = {
  'bld.fire-station': [{ min: [-4.8, 0.37, -5.125], max: [1.5, 0.53, 3.325] }],
  // Motor shelter concrete pad and rendered service-bay floor (top = motorPad.height): the static bake only lists posts and walls.
  // The scaled research hangar shell reuses the same pad box (top = 0.176 * 1.6 - 0.256).
  'bld.cure-motor-shelter': [{ min: [-4.3, 0, -5.87], max: [4.3, 0.176, 5.87] }],
  // The café terrace mosaic covers its full visual slab; the baked base box is inset from the beveled footprint.
  'bld.cafe-corner': [{ min: [-3.699, 0, -9.36], max: [3.699, 0.192, 9.36] }],
};
/** Finale platform (`kit.dispersal-platform`, tools/blender/sslib/minigun_cure.py): the baked boxes stop at 1.65 m and miss the 3 m deck,
 * so nobody could climb the stair or stand on the deck. Authored in the asset frame instead: the deck top (3.08 m) and the 15 stair
 * treads (top 2.9 m down to 0.1 m, 0.28 m run, 1.3 m wide, +X end) are walkable supports, the four columns and the deck rails are solid. */
const platformDeck: Aabb = { min: [-4, 2.92, -2], max: [4, 3.08, 2] };
const platformTreads: Aabb[] = Array.from(
  { length: 15 },
  (_, i) => ({ min: [4 + 0.28 * i, 0, -0.65], max: [4 + 0.28 * (i + 1) + 0.02, 2.9 - 0.2 * i, 0.65] }) as Aabb,
);
/** The round step of boards on which the gunner walks round the mounted gun (`minigun.stepM` above its foot at 3 m). */
const gunStep: Aabb[] = [
  [1.42, 0.5],
  [1.08, 1.08],
  [0.5, 1.42],
].map(([x, z]): Aabb => ({ min: [-2 - x, 3.08, -z], max: [-2 + x, 3.38, z] }));
const platformSolids: Aabb[] = [
  ...[-3.6, 3.6].flatMap(x => [-1.8, 1.8].map(z => ({ min: [x - 0.15, 0, z - 0.15], max: [x + 0.15, 2.92, z + 0.15] }) as Aabb)),
  { min: [-4.05, 3.08, -2.05], max: [4.05, 4.1, -1.95] },
  { min: [-4.05, 3.08, 1.95], max: [4.05, 4.1, 2.05] },
  { min: [-4.05, 3.08, -2.05], max: [-3.95, 4.1, 2.05] },
];
const dispersalPlatform = {
  boxes: platformSolids.concat(platformDeck, platformTreads, gunStep),
  walkable: new Set<Aabb>([platformDeck, ...platformTreads, ...gunStep]),
};
// Northgate is an enterable stairway with a separately animated exit gate.
// Retain its two baked side walls while leaving the stairs and gate passage open.
const metroExitWalls = {
  boxes: [
    { min: [-3.4, 0.2001, -2.88], max: [2.6493, 1.65, -2.52] },
    { min: [-3.4, 0.2001, 2.52], max: [2.6493, 1.65, 2.88] },
  ] as Aabb[],
};
const metroExitPillars: Aabb[] = [
  { min: [-4.375, 3.5, -2.725], max: [-3.825, 5.6, -2.175] },
  { min: [-4.375, 3.5, 2.175], max: [-3.825, 5.6, 2.725] },
];
/** On the street (Northgate from above) its shaft is covered: what stands on the deck are the railings along both sides with the
 * kerbs outside them, the handrails as far as they rise out of it, the gate, which rests open against the railing, and at the
 * back the roof over the stairs, at the height of a head. */
const metroMouth: Aabb[] = metroExitPillars.concat(
  [
    [-6, 6, -2.9, -2.75],
    [-6, 6, 2.75, 2.9],
    [-5.6, 6, -3.78, -2.6],
    [-5.6, 6, 2.6, 3.78],
    [2.8, 6, -2.6, 2.6],
    [-3.65, -1.7, -0.65, -0.45],
    [-3.65, -1.7, 0.05, 0.25],
    [-3.65, -1.7, 1.55, 1.75],
    [-3.8, -2, -2.75, -2.15],
    [-2, 0.2, -2.75, -2.45],
  ].map(([x0, x1, z0, z1]): Aabb => ({ min: [x0, 3.5, z0], max: [x1, 4.7, z1] })),
);
interface Shape {
  boxes: Aabb[];
  supports?: Aabb[];
}

function placementShape(
  p: Placement,
  sources: typeof staticCollision,
  authored: StaticCollider[],
  fallback: StaticCollider[],
): { shape?: Shape; colliders?: StaticCollider[] } {
  const platform = p.assetId === 'kit.dispersal-platform' && !p.collisionId;
  const physical = solidObject(p.assetId);
  let shape: Shape | undefined = platform
    ? dispersalPlatform
    : p.assetId === 'int.metro-exit'
      ? { boxes: p.maxTier === 6 ? metroMouth : metroExitWalls.boxes.concat(metroExitPillars) }
      : p.l10Solid
        ? (sources[p.collisionId ?? ''] ?? sources[p.assetId])
        : sources[p.collisionId ?? p.assetId];
  // Assets whose baked slab is empty (low planters) still carry an authored physics box.
  if (shape && shape.boxes.length === 0 && physical && !pushableProps[p.assetId] && physicsAssets[p.assetId]?.boxes.length)
    shape = { ...shape, boxes: physicsAssets[p.assetId].boxes as Aabb[] };
  if (!shape) {
    const own = fallback.filter(c => c.id === p.id);
    if (own.length) return { colliders: own };
    // Authored shells (for example the metro station's closeStationShell colliders) already own this placement.
    if (authored.some(c => c.id.startsWith(`${p.id}/`) || (p.decorSolid && c.id.startsWith(`${p.id}-`)))) return { colliders: [] };
    if (physical && !pushableProps[p.assetId] && physicsAssets[p.assetId]?.boxes.length)
      shape = {
        source: physicsAssets[p.assetId].source,
        hash: physicsAssets[p.assetId].hash,
        boxes: physicsAssets[p.assetId].boxes as Aabb[],
      } as Shape;
  }
  if (!shape && (p.l10Solid || physical)) {
    const d = worldAssets[p.assetId]?.dimensions ?? objectDimensions(p.assetId);
    if (d) {
      const hx = (Math.abs(dCos(p.yaw)) * d.x * Math.abs(p.scale[0]) + Math.abs(dSin(p.yaw)) * d.z * Math.abs(p.scale[2])) / 2,
        hz = (Math.abs(dSin(p.yaw)) * d.x * Math.abs(p.scale[0]) + Math.abs(dCos(p.yaw)) * d.z * Math.abs(p.scale[2])) / 2;
      const aabb: Aabb = {
        min: [p.position[0] - hx, p.position[1] + (p.l10Solid ? 0.18 * p.scale[1] : 0), p.position[2] - hz],
        max: [p.position[0] + hx, p.position[1] + d.y * p.scale[1], p.position[2] + hz],
      };
      const collider: StaticCollider = { id: `${p.id}/geometry-0`, aabb, minTier: p.minTier, maxTier: p.maxTier };
      if (p.decor && !p.l10Solid) collider.aabb.physicsOnly = true;
      return { colliders: [collider] };
    }
  }
  if (!shape) return { colliders: fallback.filter(c => c.id === p.id) };
  return { shape };
}

function placementGeometry(p: Placement, shape: Shape): StaticCollider[] {
  const platform = p.assetId === 'kit.dispersal-platform' && !p.collisionId;
  // The body-height bake retains the bullet tank's saddles but misses its
  // raised vessels. Keep the GLB's authored solid barrel hulls as well, so
  // dodging cannot put the courier inside the tank during the Mega fight.
  const tankHulls = p.assetId === 'kit.dispersal-tank-bullet' && !p.collisionId ? (physicsAssets[p.assetId].boxes as Aabb[]) : [];
  // Shell-baked buildings (tools/assets/building-collision.ts) carry their broad raised floors as explicit supports.
  const raised = shape.supports ?? [];
  const boxes = shape.boxes.concat(extraSupports[p.assetId] ?? [], tankHulls, raised);
  return boxes.flatMap((box, index) => {
    if (
      p.assetId === 'kit.army-checkpoint' &&
      p.boomOpen &&
      box.min[1] > 1 &&
      box.min[0] < -5.9 &&
      box.max[0] > -6.1 &&
      box.min[2] < -1 &&
      box.max[2] > 1
    )
      return [];
    const aabb: Aabb = { min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] };
    for (const x of [box.min[0], box.max[0]])
      for (const y of [box.min[1], box.max[1]])
        for (const z of [box.min[2], box.max[2]]) {
          const sx = x * p.scale[0],
            sz = z * p.scale[2];
          const point = [
            sx * dCos(p.yaw) + sz * dSin(p.yaw) + p.position[0],
            y * p.scale[1] + p.position[1],
            -sx * dSin(p.yaw) + sz * dCos(p.yaw) + p.position[2],
          ];
          for (let axis = 0; axis < 3; axis++) {
            aabb.min[axis] = Math.min(aabb.min[axis], point[axis]);
            aabb.max[axis] = Math.max(aabb.max[axis], point[axis]);
          }
        }
    if (p.orientedFootprint && Math.abs(dSin(2 * p.yaw)) > 1e-6)
      aabb.navFootprint = {
        x:
          p.position[0] +
          (((box.min[0] + box.max[0]) * p.scale[0]) / 2) * dCos(p.yaw) +
          (((box.min[2] + box.max[2]) * p.scale[2]) / 2) * dSin(p.yaw),
        z:
          p.position[2] -
          (((box.min[0] + box.max[0]) * p.scale[0]) / 2) * dSin(p.yaw) +
          (((box.min[2] + box.max[2]) * p.scale[2]) / 2) * dCos(p.yaw),
        halfX: (Math.abs(box.max[0] - box.min[0]) * Math.abs(p.scale[0])) / 2,
        halfZ: (Math.abs(box.max[2] - box.min[2]) * Math.abs(p.scale[2])) / 2,
        yaw: p.yaw,
      };
    if (p.navBlocker) aabb.navBlocker = true;
    if (p.decor && !p.l10Solid) aabb.physicsOnly = true;
    return [
      {
        id: `${p.id}/geometry-${index}`,
        aabb,
        walkable: platform
          ? dispersalPlatform.walkable.has(box)
          : box.max[1] < 0.45 || extraSupports[p.assetId]?.includes(box) || raised.includes(box),
        minTier: p.minTier,
        maxTier: p.maxTier,
      },
    ];
  });
}

export function placementColliders(placements: Placement[], fallback: StaticCollider[]): StaticCollider[] {
  const placementIds = new Set(placements.map(p => p.id));
  // District-authored solids (such as merged planters) have no asset placement.
  // Keep them while replacing only placement footprints with GLB geometry.
  const authored = fallback.filter(c => !placementIds.has(c.id));
  return authored.concat(
    placements.flatMap(p => {
      // Low flower strips reuse the hedge mesh, but never its walking obstacle
      // or a stale district footprint from an earlier export.
      if (p.assetId === 'kit.highway-onramp' && p.lightGroup === 'l3-highway') return highwayColliders(p);
      if (p.collisionId === 'l5.metro-ingress') return metroIngressColliders(p);
      // Flat clutter and litter the courier walks over never gets a static collider, even if its
      // GLB bake carries one or the layout once listed it.
      if (walkThroughObjects.has(p.assetId)) return [];
      const physical = solidObject(p.assetId);
      // Render-only decor has no collider; `decorSolid` decor (crossing scenes) blocks the courier as a physics static only,
      // and a prop whose manifest kind is solid stays solid even when a level authored it through the decor path.
      if (p.decor && !p.decorSolid && !p.l10Solid && (!physical || pushableProps[p.assetId])) return [];
      const { shape, colliders } = placementShape(p, staticCollision, authored, fallback);
      return colliders ?? placementGeometry(p, shape!);
    }),
  );
}
