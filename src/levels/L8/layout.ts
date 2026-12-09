import { worldAssets } from '../../content/assets/worldDefinitions';
import { l8BossArenas, l8EnclosureFootprints, primateClimbTree } from './data/bosses';
import type { DistrictLayout, Placement } from '../../content/districts/types';
import { dCos, dSin } from '../../core/deterministicMath';
/** Encounter cover is installed before physics/destruction assembly, with the same stable IDs on both tiers. */
export function levelEightLayouts(layouts: DistrictLayout[]): DistrictLayout[] {
  return structuredClone(layouts).map(layout => {
    if (layout.district !== 'D-ZOO' || layout.placements.some(p => p.id === 'l8-gorilla-pillar-0')) return layout;
    l8ClearCages(layout);
    const add = l8Adder(layout);
    l8Habitats(layout, add);
    l8Yards(layout, add);
    return layout;
  });
}

/** Generic plaza fittings leave the cages (with their fallback colliders), yard bushes move, arena anchors and the Primate House label. */
function l8ClearCages(layout: DistrictLayout): void {
  const cages = l8EnclosureFootprints;
  const insideCage = (p: Placement) =>
    cages.some(c => p.position[0] >= c.x0 && p.position[0] <= c.x1 && p.position[2] >= c.z0 && p.position[2] <= c.z1);
  // Generic plaza dressing in a cage makes the habitats read as public parks.
  // Remove those fittings before adding the authored enclosure dressing below.
  const removed = new Set(
    layout.placements
      .filter(
        p =>
          insideCage(p) &&
          (['prop.bench', 'prop.folding-chair', 'prop.lawn-chair-a', 'prop.lawn-chair-b', 'prop.street-lamp'].includes(p.assetId) ||
            p.id.startsWith('l8-gorilla-throw-') ||
            p.id.startsWith('l8-gorilla-light-')),
      )
      .map(p => p.id),
  );
  layout.placements = layout.placements.filter(p => !removed.has(p.id));
  // Authored fallback colliders otherwise survive after their placement is
  // removed and leave invisible obstacles in the animal pens.
  layout.colliders = layout.colliders.filter(c => !removed.has(c.id) && ![...removed].some(id => c.id.startsWith(`${id}/`)));
  // Keep planted bushes beside the yard, rather than creating elephant-sized charge stops in its wall-bait lanes.
  for (const [id, x, z] of [
    ['prop.garden-bush:220', -85, 20],
    ['prop.garden-bush:222', -35, 44],
    ['prop.wheelbarrow:426', 112, 38],
    ['prop.crates:427', 112, 42],
    ['prop.hose-reel:425', 112, 34],
  ] as const) {
    const bush = layout.placements.find(p => p.id === id);
    if (!bush) continue;
    const dx = x - bush.position[0],
      dz = z - bush.position[2];
    bush.position[0] = x;
    bush.position[2] = z;
    bush.visualAabb.min[0] += dx;
    bush.visualAabb.max[0] += dx;
    bush.visualAabb.min[2] += dz;
    bush.visualAabb.max[2] += dz;
  }
  for (const a of l8BossArenas) layout.anchors[`arena-${a.id}`] = { position: [a.entry.x, 0, a.entry.z], yaw: 0 };
  layout.anchors['animal-monkey'] = { position: [-15.2, 0, 26], yaw: 0 };
  const house = layout.buildings.find(b => b.assetId === 'bld.reptile-house');
  if (house) house.label = 'Primate House';
}

/** The placement helper of the enclosure dressing (asset dimensions, optional destruction and height). */
function l8Adder(layout: DistrictLayout) {
  return (
    id: string,
    assetId: string,
    x: number,
    z: number,
    scale: [number, number, number] = [1, 1, 1],
    yaw = 0,
    destruction?: Placement['destruction'],
    y = 0,
  ) => {
    const dim = worldAssets[assetId].dimensions;
    const hx = (Math.abs(dCos(yaw)) * dim.x * scale[0] + Math.abs(dSin(yaw)) * dim.z * scale[2]) / 2;
    const hz = (Math.abs(dSin(yaw)) * dim.x * scale[0] + Math.abs(dCos(yaw)) * dim.z * scale[2]) / 2;
    const placement: Placement = {
      id,
      assetId,
      position: [x, y, z],
      yaw,
      scale,
      minTier: 0,
      maxTier: 6,
      lightGroup: layout.lightGroups[0]?.id ?? 'zoo',
      allowRoad: true,
      visualAabb: { min: [x - hx, y, z - hz], max: [x + hx, y + dim.y * scale[1], z + hz] },
      ...(destruction ? { destruction } : {}),
    };
    layout.placements.push(placement);
    return placement;
  };
}

/** Exterior floodlights and the habitat fittings of the lion, zebra, gorilla, primate and elephant encounters. */
function l8Habitats(layout: DistrictLayout, add: ReturnType<typeof l8Adder>): void {
  // Floodlights outside the west fences illuminate the night enclosures
  // without putting plaza lamps or obstacles inside the animal arenas.
  add('l8-zebra-exterior-flood', 'prop.light-tower', 35, 39).lightAnchor = { intensity: 4, range: 32 };
  add('l8-gorilla-exterior-flood', 'prop.light-tower', 35, -32).lightAnchor = { intensity: 4, range: 32 };
  // Habitat fittings are existing solid props, kept around the outside of
  // each encounter's movement lanes and away from both gate thresholds.
  add('l8-lion-dead-tree', 'prop.tree.dead', -69, -25, [0.8, 0.85, 0.8], -0.35);
  for (const [i, [x, z]] of [
    [-71, -40],
    [-50, -24],
    [-51, -42],
  ].entries())
    add(`l8-lion-scrub-${i}`, 'prop.garden-bush-small', x, z, [1.4, 0.8, 1.2]);
  for (const [i, [x, z]] of [
    [-10, -43],
    [10, -43],
    [-10, -21],
    [10, -21],
  ].entries())
    add(`l8-flamingo-reed-bank-${i}`, 'prop.garden-bush-small', x, z, [1.3, 0.6, 0.8]);
  // Set reed clumps outside the 11 m landing ring and away from both gates.
  for (const [i, [x, z]] of [
    [-9.5, -40.5],
    [9.5, -40.5],
    [-9.5, -23.5],
    [9.5, -23.5],
  ].entries())
    add(`l8-flamingo-reeds-${i}`, 'prop.zoo-reeds', x, z);
  for (const [i, [x, z]] of [
    [49, 25],
    [71, 25],
    [49, 39],
    [71, 39],
  ].entries())
    add(`l8-zebra-feeding-rack-${i}`, 'prop.zoo-feeder', x, z, [0.9, 1, 0.85], i % 2 ? Math.PI / 2 : 0);
  add('l8-zebra-trough', 'prop.zoo-trough', 68, 43);
  add('l8-zebra-shelter', 'prop.zoo-shelter', 51, 21.2);
  layout.placements.at(-1)!.fixed = true;
  // Keep the four stable tactical-cover IDs used by the gorilla behavior,
  // while changing their silhouette from red plaza pillars to dead trunks.
  for (const [i, [x, z]] of [
    [55, -28],
    [65, -28],
    [55, -38],
    [65, -38],
  ].entries())
    add(`l8-gorilla-pillar-${i}`, 'prop.tree.dead', x, z, [0.8, 1.1, 0.8], 0, { class: 'pillar' });
  for (const [i, [x, z]] of [
    [59, -29],
    [64, -35],
    [55, -34],
    [61, -40],
  ].entries())
    add(`l8-gorilla-throw-${i}`, 'prop.crates', x, z, [0.85, 0.8, 0.85]);
  for (let i = 0; i < 2; i++) add(`l8-gorilla-log-${i}`, 'prop.tree.dead', 53 + i * 7, -24 - (i % 2) * 3, [0.55, 0.6, 0.55], 0.4);
  // Along the north-east side, clear of the south entry and east exit.
  add('l8-gorilla-climbing-frame', 'prop.zoo-climbing-frame', 69, -25);
  // Loose bags on the upper platform are reachable from the throwing perch.
  for (const [i, [x, z]] of [
    [68, -25],
    [69, -26],
    [70, -25],
  ].entries())
    add(`l8-gorilla-ledge-prop-${i}`, 'prop.trash-bags', x, z, [0.4, 0.4, 0.4], 0, undefined, 3);
  add('l8-primate-climbing-frame', 'prop.zoo-climbing-frame', -2, 28);
  for (let i = 0; i < 5; i++) add(`l8-monkey-debris-${i}`, 'prop.crates', -3 + i * 1.5, 20, [0.35, 0.35, 0.35]);
  for (const [i, [x, z]] of [
    [84, 48],
    [108, 64],
    [84, 67],
  ].entries())
    add(`l8-elephant-earth-mound-${i}`, 'prop.garden-bush', x, z, [1.5, 0.65, 1.5]);
  // Set the log barrier alongside the east edge, away from the truck and
  // the north and south gate lanes used by the charge encounter.
  add('l8-elephant-log-barrier', 'prop.zoo-log-barrier', 106.5, 60.5, [1, 1, 1], Math.PI / 2);
  layout.placements.at(-1)!.fixed = true;
  // The primate yard sits behind the house, away from the public tour path.
  // Its east service entrance stays available for the post-breach encounter.
}

/** The primate yard (zone, fence panels, climbing tree), the elephant yard wall and truck, the monkey choke and the offset cover. */
function l8Yards(layout: DistrictLayout, add: ReturnType<typeof l8Adder>): void {
  (layout.zones ??= {})['enclosure-monkey'] = [
    [-20, 20],
    [-10.48, 20],
    [-10.48, 31.9],
    [-20, 31.9],
  ];
  const fencePanels: [number, number, number][] = [];
  for (let x = -18.81; x <= -11.67; x += 2.38) fencePanels.push([x, 20, 0], [x, 31.9, 0]);
  for (let i = 0; i < 5; i++) {
    const z = 21.19 + i * 2.38;
    fencePanels.push([-20, z, Math.PI / 2]);
    if (i !== 2) fencePanels.push([-10.48, z, Math.PI / 2]);
  }
  for (const [i, [x, z, yaw]] of fencePanels.entries()) {
    // Leave a passage from the encounter entry through the resident pen.
    if (z === 20 && x > -17 && x < -13) continue;
    add(`l8-primate-fence-${i}`, 'prop.crowd-fence', x, z, [1, 2.4, 1], yaw);
    layout.placements.at(-1)!.fixed = true;
  }
  // The flamingo pen's side fences stop 1.1 m short of its south fence; without these corners she could walk into the shut pen.
  for (const x of [-14, 14]) {
    add(`l8-flamingo-corner-${x < 0 ? 'west' : 'east'}`, 'prop.crowd-fence', x, -45.43, [0.48, 2.4, 1], Math.PI / 2);
    layout.placements.at(-1)!.fixed = true;
  }
  add('l8-primate-climbing-tree', 'prop.tree.dead', primateClimbTree.x, primateClimbTree.z, [0.65, 0.7, 0.65]);
  const wall = worldAssets['prop.cure-garden-wall'].dimensions;
  add('l8-yard-north-wall', 'prop.cure-garden-wall', 88, 46, [8 / wall.x, 3 / wall.y, 0.5 / wall.z], 0, {
    class: 'concrete',
    indestructible: true,
    bossBreakable: true,
  });
  layout.placements.at(-1)!.fixed = true;
  add('l8-elephant-truck', 'veh.box-truck', 100, 54, [1, 1, 1], Math.PI / 2);
  for (const [i, [x, z]] of [
    [-64, -30],
    [-55, -36],
    [-66, -40],
  ].entries())
    add(`l8-lion-cover-${i}`, 'prop.zoo-rock-cover', x, z, [1, 1.4, 1.2], (i * Math.PI) / 3);
  for (let i = 0; i < 2; i++) {
    add(`l8-monkey-roof-debris-${i}`, 'prop.crates', -12, 12.5 + i * 3, [0.25, 0.25, 0.25], 0, undefined, 4.1);
  }
  // Door-side furniture makes a real, body-width choke without closing either public escape path.
  add('l8-monkey-choke-0', 'prop.cure-garden-wall', -6, 12, [0.6, 1, 1], Math.PI / 2);
  add('l8-monkey-choke-1', 'prop.cure-garden-wall', -6, 16, [0.6, 1, 1], Math.PI / 2);
  // Offset cover leaves the centre and both gates open. Pond pieces sit
  // inside the landing ring; paddock pieces leave distinct charge sidesteps.
  for (const [i, [x, z]] of [
    [-6, -28],
    [6, -28],
    [0, -38],
  ].entries())
    add(`l8-flamingo-cover-${i}`, 'prop.zoo-rock-cover', x, z, [0.75, 1.1, 0.7], i === 2 ? 0 : Math.PI / 2);
  for (const [i, [x, z]] of [
    [52, 28],
    [68, 28],
    [60, 39],
  ].entries())
    add(`l8-zebra-cover-${i}`, 'prop.zoo-rock-cover', x, z, [0.75, 1.1, 0.7], i === 2 ? 0 : Math.PI / 2);
}
