import { canonicalScale } from '../../content/districts/canonicalScale';
import type { AftermathLayout } from '../../sim/district/layoutGeometryStrategy';
import subway from '../../../public/assets/layouts/D-SUBWAY.layout.json' with { type: 'json' };
import { l5Fires } from '../../content/districts/fairhaven/aftermath';
import { l7Mouth, l7Rocket } from './data';
import manifest from '../../assets/manifest.json' with { type: 'json' };
import type { DistrictLayout, Placement, PlacementTransform, Point } from '../../content/districts/types';
import { l7CorridorAnchors, l7CorridorItems } from './corridor';
import northgateGround from '../../../public/assets/layouts/D-FAIR.w6.ground.json' with { type: 'json' };
import physicsAssets from '../../data/physicsAssets';
import { l7DepartureLane } from './corridor';
import { dCos, dSin } from '../../core/deterministicMath';
import { subwayExitViewAnchorId } from '../../content/districts/types';

/** The authored city and Northgate strip; fast mask matches the stepped bounds exactly. */
export const l7Areas = [
  { min: [-85, -65], max: [94, 65] },
  { min: [94, -15], max: [290, 45] },
] as const;
/** Exact L6 world-space handover; neither the exit nor Fairhaven's landmarks move. */
export const l7Exit = structuredClone(subway.anchors['night-exit']) as PlacementTransform;
export const l7Fires = [
  ...l5Fires,
  ...(
    [
      [271, 23],
      [247, 4],
      [211, 27],
      [173, 3],
      [135, 27],
      [95, 5],
      [-34, -19],
      [5, 14],
      [57, -26],
    ] as Point[]
  ).map(at => ({ at, r: 1.8, deep: true })),
];
/** Four destroyed segments retain broad kerb detours, not invisible gates. */
export const l7StreetDamage: readonly Point[] = [
  [232, 15],
  [194, 15],
  [156, 15],
  [118, 15],
];

/** Rear-yard fences that closed the west alley: its inner row and the two end rows (the outer edge fence stays). */
const westYardFence = ({ position: [x, , z] }: Placement) =>
  x > -84 && x < -64 && z > -36 && z < 42 && (Math.abs(x + 73.2) < 0.1 || Math.abs(z + 34.6) < 0.1 || Math.abs(z - 40.6) < 0.1);
/** L7-05: the same z 40.6 rear-yard row along the Lakeshore corridor's south verge (x -52..-26) is down too. It
 * sealed the yard lot behind it from the corridor: a final-horde runner 4 m from the courier walked 18 m round its
 * west end, and an Alpha's charge left it wedged in the strip between the fence and a parked sedan. */
const corridorYardFence = ({ position: [x, , z] }: Placement) => Math.abs(z - 40.6) < 0.1 && x > -53 && x < -25;

export function levelSevenLayouts(layouts: DistrictLayout[], aftermath: AftermathLayout): DistrictLayout[] {
  return aftermath.prepare(layouts).map(layout => {
    if (layout.district !== 'D-FAIR') return layout;
    l7Retire(layout, aftermath);
    const add = l7Adder(layout);
    l7Northgate(layout);
    l7Dress(layout, add);
    l7BusClearance(layout);
    // The working bus is a set piece spawned by LevelSevenDeparture (it has to drive away), not a static placement.
    return layout;
  });
}

/** W6 retention: city shells, road furniture, rubble and wrecks stay; the concourse, rescue signs, lake wall, cellar and east backyards go. */
function l7Retire(layout: DistrictLayout, aftermath: AftermathLayout): void {
  // Explicit W5 retention: keep city shells, road furniture, rubble, wrecks and
  // their colliders. The underground concourse and signs of rescue expire.
  const remove = new Set(
    layout.placements
      .filter(
        p =>
          aftermath.retires(p) ||
          p.assetId === 'prop.hmg-nest' ||
          p.assetId === 'int.basement-cellar' ||
          (p.assetId === 'prop.privacy-fence' && (p.position[0] > 80 || westYardFence(p) || corridorYardFence(p))),
      )
      .map(p => p.id),
  );
  // Q-291: the lake-side strip remains playable in W6. Remove its inherited
  // continuous wall from both the baked scene and collision, opening it onto
  // the corridor instead of sending the objective arrow across a long detour.
  for (const c of layout.colliders) if (c.id.startsWith('dressing:lake-wall:')) remove.add(c.id);
  // The sealed east backyards of the L4/L5 cellar (layouts/D-FAIR, x > 85) lie where W6 opens the Northgate branches: they do not exist in L7.
  for (const p of layout.placements)
    if (p.position[0] > 85 && p.position[2] > -34.4 && p.position[2] < 41.2 && p.maxTier === 5) remove.add(p.id);
  // The Kessler cellar's walls would close the west corridor: W6 buries it with the rest of the yard.
  for (const c of layout.colliders) if (c.id.startsWith('dressing:cellar-')) remove.add(c.id);
  for (const p of layout.placements) if (p.maxTier === 5 && !remove.has(p.id)) p.maxTier = 6;
  for (const c of layout.colliders) if (c.maxTier === 5 && ![...remove].some(id => c.id === id || c.id.startsWith(id + '/'))) c.maxTier = 6;
  for (const p of layout.placements) if (aftermath.shellAssets.includes(p.assetId)) p.decay = 'w6';
  layout.layers.push({ tier: 6, remove: [...remove], disableLights: [...layout.lightGroups.map(g => g.id), 'l7-dead'] });
}

/** The placement helper of the W6 dressing (manifest dimensions, W6-only tier, the dead light group). */
function l7Adder(layout: DistrictLayout) {
  return (id: string, assetId: string, x: number, z: number, yaw = 0, authored = 1, decay?: string, y = 0) => {
    const scale = canonicalScale(assetId, authored);
    const dim = manifest.find(a => a.id === assetId)!.dimensions,
      c = Math.abs(dCos(yaw)),
      s = Math.abs(dSin(yaw));
    const hx = ((c * dim.x + s * dim.z) * scale) / 2,
      hz = ((s * dim.x + c * dim.z) * scale) / 2;
    const p: Placement = {
      id,
      assetId,
      position: [x, y, z],
      yaw,
      scale: [scale, scale, scale],
      minTier: 6,
      maxTier: 6,
      allowRoad: true,
      lightGroup: 'l7-dead',
      visualAabb: { min: [x - hx, y, z - hz], max: [x + hx, y + dim.y * scale, z + hz] },
    };
    if (decay) p.decay = decay;
    layout.placements.push(p);
  };
}

/** The night exit anchors, the 26 m east extension bounds, the Northgate road branches and their exact support rectangles. */
function l7Northgate(layout: DistrictLayout): void {
  layout.lightGroups.push({ id: 'l7-dead', offAt: 6 });
  layout.anchors['l7-night-exit'] = structuredClone(l7Exit);
  layout.anchors['pair-northgate-exit'] = structuredClone(subway.anchors[subwayExitViewAnchorId]) as PlacementTransform;
  layout.anchors['player-start'] = structuredClone(l7Exit);
  layout.anchors['l7-rocket'] = {
    position: [l7Exit.position[0] + l7Rocket.exitOffset[0], l7Exit.position[1], l7Exit.position[2] + l7Rocket.exitOffset[1]],
    yaw: 0,
  };
  layout.anchors['l7-route-junction'] = { position: [78, 0, 28.6], yaw: 0 };
  // The east extension is only 26 m wide. Two branches enter the retained
  // Harbor/Lakeshore network; D2 owns their far-end corridor and bus dressing.
  layout.bounds = [
    [-85, -65],
    [94, -65],
    [94, -15],
    [290, -15],
    [290, 45],
    [94, 45],
    [94, 65],
    [-85, 65],
    [-85, -65],
  ];
  for (const [id, point] of [
    ['l7-exit', [273, 15]],
    ['l7-east', [88, 15]],
  ] as [string, Point][])
    layout.roads.nodes.push({ id, point });
  layout.roads.edges.push(
    {
      id: 'l7-northgate',
      start: 'l7-exit',
      end: 'l7-east',
      points: [
        [273, 15],
        [88, 15],
      ],
      laneWidth: 10,
    },
    {
      id: 'l7-harbor-link',
      start: 'l7-east',
      end: 'n9',
      points: [
        [88, 15],
        [88, -40],
        [78, -40],
      ],
      laneWidth: 6,
    },
    {
      id: 'l7-lakeshore-link',
      start: 'l7-east',
      end: 'n4',
      points: [
        [88, 15],
        [88, 46],
        [76, 46],
      ],
      laneWidth: 6,
    },
  );
  // The bake exports the exact support rectangles too: its low terraced
  // embankments can be climbed from either verge by the courier and escorts.
  for (const s of northgateGround) layout.surfaces.push({ surface: 'tile', height: s.height, polygon: s.polygon as Point[] });
  // Two low asphalt fills inside the extended bounds (tools/l7/build-ground.py slabs at y 0.05): they are drawn walkable ground.
  for (const [x0, x1, z0, z1] of [[85, 94, -44, 2], [85, 94, 30, 50]] as const)
    layout.surfaces.push({ surface: 'tile', height: 0.05, polygon: [[x0, z0], [x1, z0], [x1, z1], [x0, z1], [x0, z0]] });
  // The cellar's collection paving is drawn 10 m square (RuinedCity floor at height + 0.063).
  layout.surfaces.push({ surface: 'tile', height: 0.063, polygon: [[70, -9], [80, -9], [80, 1], [70, 1], [70, -9]] });
  // D-FAIR's baked east lane walk (layout.py east-lane-walk, top 0.04) is drawn in L7 but its layout surface was left to L7.
  layout.surfaces.push({ surface: 'tile', height: 0.04, polygon: [[85.1, -34.4], [88.5, -34.4], [88.5, 41.2], [85.1, 41.2], [85.1, -34.4]] });
  // The baked asphalt path from the plaza to Plaza Way (layout.py g.path 1.9..14, 2.5..9, top 0.05) is visible ground in L7.
  layout.surfaces.push({ surface: 'tile', height: 0.05, polygon: [[1.9, 2.5], [14, 2.5], [14, 9], [1.9, 9], [1.9, 2.5]] });
}

/** The Northgate metro mouth, street damage, extra collapses and the D2 west evacuation corridor dressing. */
function l7Dress(layout: DistrictLayout, add: ReturnType<typeof l7Adder>): void {
  const mouth = structuredClone(subway.placements.find(p => p.assetId === 'int.metro-exit')) as Placement;
  mouth.id = 'l7-northgate-mouth';
  const moved = l7Mouth.x - mouth.position[0];
  mouth.position = [l7Mouth.x, mouth.position[1], l7Mouth.z];
  mouth.yaw = l7Mouth.yaw;
  for (const corner of [mouth.visualAabb.min, mouth.visualAabb.max]) corner[0] += moved;
  mouth.minTier = 6;
  mouth.maxTier = 6;
  mouth.lightGroup = 'l7-dead';
  layout.placements.push(mouth);
  add(
    'l7-rocket-wreck',
    l7Rocket.vehicle,
    l7Exit.position[0] + l7Rocket.vehicleExitOffset[0],
    l7Exit.position[2] + l7Rocket.vehicleExitOffset[1],
    0,
    1,
    l7Rocket.decay,
    3.9,
  );
  for (const [i, x] of [252, 214, 176, 138, 100].entries()) {
    const asset = i % 2 ? 'veh.military-truck' : 'veh.military-apc',
      z = i % 2 ? 25 : 6,
      yaw = 0.18 * ((i % 3) - 1);
    const dim = manifest.find(a => a.id === asset)!.dimensions,
      c = Math.abs(dCos(yaw)),
      s = Math.abs(dSin(yaw));
    const hx = (c * dim.x + s * dim.z) / 2,
      hz = (s * dim.x + c * dim.z) / 2;
    // A rigid wreck can span adjacent 15 cm terraces: its footprint rests on the higher support.
    const support = northgateGround.filter(
      surface =>
        Math.max(...surface.polygon.map(p => p[0])) > x - hx &&
        Math.min(...surface.polygon.map(p => p[0])) < x + hx &&
        Math.max(...surface.polygon.map(p => p[1])) > z - hz &&
        Math.min(...surface.polygon.map(p => p[1])) < z + hz,
    );
    const y = Math.max(0, ...support.map(surface => surface.height));
    add(`l7-military-${i}`, asset, x, z, yaw, 1, 'wrecked', y);
    add(`l7-edge-shell-${i}`, i % 2 ? 'bld.storefront-row' : 'bld.apartment-block-a', x, i % 2 ? 36 : -5, Math.PI / 2, 1, 'w6');
  }
  for (const [i, [x, z]] of l7StreetDamage.entries()) {
    const y = Math.min(3.9, ((Math.floor((x - 85) / 5) * 5) / 130) * 3.9);
    add(`l7-crater-${i}`, 'decay.crater', x, z, i * 0.7, 1, undefined, y + 0.01);
    add(`l7-road-rubble-${i}`, 'decay.rubble-pile', x, z + (i % 2 ? 4 : -4), i * 0.8, 0.8, undefined, y);
  }
  // Extra collapses at existing frontages; recognizable footprints stay exact.
  for (const [i, [x, z, yaw]] of [
    [18.4, 8.6, Math.PI],
    [54.8, 8.6, 0],
    [-38.4, -15.5, 0],
    [-13.7, -23.7, -Math.PI / 2],
  ].entries())
    add(`l7-collapse-${i}`, 'decay.collapsed-facade', x, z, yaw);
  // D2: west evacuation corridor, working bus and two-sided approach.
  for (const [id, anchor] of Object.entries(l7CorridorAnchors)) layout.anchors[id] = structuredClone(anchor);
  for (const [id, assetId, x, z, yaw, scale, decay] of l7CorridorItems) add(`l7-corridor-${id}`, assetId, x, z, yaw, scale, decay);
}

/** Excludes every authored static whose baked collision hull intersects the working bus's full swept rectangle. */
function l7BusClearance(layout: DistrictLayout): void {
  // Exclude every authored static whose baked collision hull intersects the
  // bus's full swept rectangle. L5 keeps its aftermath dressing unchanged.
  const busHalfLength = 4.6,
    busHalfWidth = 1.525;
  const swept = {
    minX: l7DepartureLane.fromX - busHalfLength,
    maxX: l7DepartureLane.toX + busHalfLength,
    minZ: l7DepartureLane.z - busHalfWidth,
    maxZ: l7DepartureLane.z + busHalfWidth,
  };
  const exclusions = new Set(
    layout.placements
      .filter(p => {
        const boxes = physicsAssets[(p.collisionId ?? p.assetId) as keyof typeof physicsAssets]?.boxes;
        if (boxes?.length)
          return boxes.some(box => {
            const points = [
              [box.min[0], box.min[2]],
              [box.min[0], box.max[2]],
              [box.max[0], box.min[2]],
              [box.max[0], box.max[2]],
            ].map(([x, z]) => [
              p.position[0] + (dCos(p.yaw) * x + dSin(p.yaw) * z) * p.scale[0],
              p.position[2] + (-dSin(p.yaw) * x + dCos(p.yaw) * z) * p.scale[2],
            ]);
            const xs = points.map(point => point[0]),
              zs = points.map(point => point[1]);
            return (
              Math.min(...xs) <= swept.maxX &&
              Math.max(...xs) >= swept.minX &&
              Math.min(...zs) <= swept.maxZ &&
              Math.max(...zs) >= swept.minZ
            );
          });
        const aabb = p.visualAabb;
        return aabb.min[0] <= swept.maxX && aabb.max[0] >= swept.minX && aabb.min[2] <= swept.maxZ && aabb.max[2] >= swept.minZ;
      })
      .map(p => p.id),
  );
  if (exclusions.size) {
    for (const id of exclusions) layout.placements = layout.placements.filter(p => p.id !== id);
    layout.colliders = layout.colliders.filter(c => ![...exclusions].some(id => c.id === id || c.id.startsWith(`${id}/`)));
  }
}
