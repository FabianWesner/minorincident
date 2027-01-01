import { finale } from './data/finale';
import { canonicalScales } from '../../content/districts/canonicalScale';
import { cureEscapeGaps, cureHangar } from './data/story';
import { cure } from './district';
import { staticCollision } from '../../content/assets/staticCollision';
import { worldAssets } from '../../content/assets/worldDefinitions';
import type { DistrictLayout, Placement } from '../../content/districts/types';
import { authoredOnRoad, clearLayoutLanes } from '../../content/districts/laneClearance';
import { placeSignalMill } from './signalMill';
import { cureLanes } from './streets';
import { crossingCrash, farBankRoad } from '../../content/districts/crossingCrash';

/** Gameplay structures and anchors, composed before collision/nav and the separate scenery passes. */
export function levelTenLayouts(layouts: DistrictLayout[]): DistrictLayout[] {
  return layouts.map(source => {
    if (source.district !== 'D-CURE') return source;
    const layout = structuredClone(source);
    if (layout.placements.some(p => p.id === 'l10-hangar-shell')) return layout;
    l10Clear(layout);
    l10CrashSite(layout);
    const kit = l10Kit(layout);
    l10Hangar(layout, kit);
    l10Finds(layout, kit);
    l10Roadside(layout, kit);
    l10SetPieces(layout, kit);
    l10BreachWall(layout, kit);
    placeSignalMill(layout);
    // PO L10 6cfd8e02 (a tree in the road): scenery and fixtures the roadside dressing left on a lane slide off it.
    clearLayoutLanes(layout, cureLanes(layout), p => !authoredOnRoad.test(p.id));
    // The R3 barricade is a single solid. Its embedded crates, fences and dumpsters
    // must stay in the wall when the chunk streams in or Rapier ejects them.
    const yard = layout.colliders.find(c => c.id === 'r3-blocked-yard-continuous')?.aabb;
    if (yard) {
      for (const p of layout.placements) {
        const [x, , z] = p.position;
        if (p.decor && x >= yard.min[0] && x <= yard.max[0] && z >= yard.min[2] && z <= yard.max[2]) p.fixed = true;
      }
    }
    return layout;
  });
}

/** Cure anchors, the cleared hangar floor and the terminal/canister poses. */
function l10Clear(layout: DistrictLayout): void {
  const h = cureHangar;
  for (const [name, [x, z]] of Object.entries(cure.anchors)) layout.anchors[name] = { position: [x, 0, z], yaw: 0 };
  const set = (name: string, p: { x: number; z: number }) => {
    layout.anchors[name] = { position: [p.x, 0, p.z], yaw: 0 };
  };
  set('cure-terminal', h.terminal);
  set('cure-canister', h.canister);
  set('cure-research-entry', { x: h.centre.x, z: 59 });
  set('river-exit', { x: 647, z: -12.5 });
  const terminal = layout.placements.find(p => p.assetId === 'kit.dispersal-console' && Math.abs(p.position[0] - 1057) < 5);
  const canister = layout.placements.find(p => p.assetId === 'prop.cure-canister-pedestal');
  const keep = new Set([terminal?.id, canister?.id]);
  const removed = new Set(
    layout.placements
      .filter(
        p =>
          !keep.has(p.id) &&
          p.visualAabb.min[0] < h.max.x + 2 &&
          p.visualAabb.max[0] > h.min.x - 2 &&
          p.visualAabb.min[2] < h.max.z + 2 &&
          p.visualAabb.max[2] > h.min.z - 2,
      )
      .map(p => p.id),
  );
  layout.placements = layout.placements.filter(p => !removed.has(p.id));
  layout.buildings = layout.buildings.filter(p => !removed.has(p.id));
  layout.colliders = layout.colliders.filter(p => !removed.has(p.id) && !keep.has(p.id));
  for (const [p, at, halfX, halfZ] of [
    [terminal, h.terminal, 0.8075, 1.65],
    [canister, h.canister, 0.7, 0.7],
  ] as const)
    if (p) {
      // Anchors are the courier's standing positions on +X, outside the solid desk/plinth.
      p.position[0] = at.x - 2;
      p.position[2] = at.z;
      p.yaw = 0;
      p.visualAabb.min[0] = p.position[0] - halfX;
      p.visualAabb.max[0] = p.position[0] + halfX;
      p.visualAabb.min[2] = at.z - halfZ;
      p.visualAabb.max[2] = at.z + halfZ;
    }
}

/**
 * PO 2026-12-17 ("The start of level 10 doesn't match the end of level 9 at all ... It isn't on the same side of the road"): L10 opens
 * on L9's crash site (the shared `crossingCrash`). The generated D-CURE dressing had its own version of it: the sheared kit 2.5 m off
 * L9's, an intact static APC across the road at (540, -5) and a burned sedan where L9's wreck lands. Put the kit where L9 has it, drop
 * that APC and every solid on L9's wreck shoulder (the burning wreck itself is staged from the hand-over: `crashWreck.ts`), box in only
 * the gully (the river; it was a box over the far lip too, where L9 leaves the courier), and start her where L9 left her.
 */
function l10CrashSite(layout: DistrictLayout): void {
  const { gully, kit, wreck, courier } = crossingCrash;
  const removed = new Set(
    layout.placements
      .filter(
        p =>
          p.assetId === 'veh.military-apc' ||
          // L9's far bank has its own flares (shared farBankAccents); L10's emergency-light props there doubled them.
          (p.assetId === 'prop.emergency-light' && p.position[0] < farBankRoad.toX) ||
          (p.assetId.startsWith('veh.') && Math.abs(p.position[0] - wreck.x) < 6 && Math.abs(p.position[2] - wreck.z) < 6),
      )
      .map(p => p.id),
  );
  layout.placements = layout.placements.filter(p => !removed.has(p.id));
  layout.colliders = layout.colliders.filter(c => !removed.has(c.id));
  const site = layout.placements.find(p => p.assetId === kit.assetId);
  if (site) {
    const dx = kit.x - site.position[0],
      dz = kit.z - site.position[2];
    site.position[0] += dx;
    site.position[2] += dz;
    for (const end of ['min', 'max'] as const) {
      site.visualAabb[end][0] += dx;
      site.visualAabb[end][2] += dz;
    }
    for (const c of layout.colliders.filter(c => c.id === site.id)) {
      c.aabb.min[0] = gully.x - gully.half - 7.6;
      c.aabb.max[0] = gully.x + gully.half + 1.2; // + the broken deck lip drawn to x 525.14
    }
    // The kit's far-bank guardrails (x 525..533.4, z 6.3..7, kept clear of the wreck shoulder at z >= 7) are drawn walls on the road edge, outside the 12 m lane. The box above
    // stops at the gully lip so she can start on the far bank, which left the rails walk-through (walk-through audit 12-17).
    for (const side of [-1, 1])
      layout.colliders.push({
        id: `${site.id}/rail-${side < 0 ? 'south' : 'north'}`,
        minTier: 0,
        maxTier: 6,
        aabb: { min: [gully.x + gully.half + 1.2, 0, side < 0 ? -7 : 6.3], max: [site.visualAabb.max[0] + 0.1, 1.2, side < 0 ? -6.3 : 7] },
      });
  }
  for (const name of ['cure-crash', 'player-start']) layout.anchors[name] = { position: [courier.x, 0, courier.z], yaw: 0 };
}

/** Placement helpers of the cure layout: `place` (district placement), `beat` (fixed set piece), `beatSolid` (authored box), `roadside` (solid clue). */
function l10Kit(layout: DistrictLayout) {
  const place = (
    id: string,
    assetId: string,
    x: number,
    z: number,
    half: [number, number, number],
    yaw = 0,
    scale: [number, number, number] = [1, 1, 1],
    decor = false,
  ): Placement => {
    const k = canonicalScales[assetId];
    const p: Placement = {
      id,
      assetId,
      position: [x, 0, z],
      yaw,
      scale: k === undefined ? scale : [k, k, k],
      decor,
      minTier: 0,
      maxTier: 6,
      allowRoad: false,
      lightGroup: 'research',
      visualAabb: { min: [x - half[0], 0, z - half[2]], max: [x + half[0], half[1] * 2, z + half[2]] },
    };
    layout.placements.push(p);
    return p;
  };
  const beat = (
    id: string,
    asset: string,
    x: number,
    z: number,
    half: [number, number, number],
    yaw = 0,
    scale: [number, number, number] = [1, 1, 1],
  ) => {
    const p = place(`l10-setpiece-${id}`, asset, x, z, half, yaw, scale, true);
    p.fixed = true;
    p.decorSolid = true;
    return p;
  };
  const beatSolid = (id: string, x: number, z: number, halfX: number, halfZ: number, height: number) =>
    layout.colliders.push({
      id: `l10-setpiece-${id}/solid`,
      minTier: 0,
      maxTier: 6,
      aabb: { min: [x - halfX, 0, z - halfZ], max: [x + halfX, height, z + halfZ] },
    });
  const roadside = (
    id: string,
    asset: string,
    x: number,
    z: number,
    half: [number, number, number],
    yaw = 0,
    scale: [number, number, number] = [1, 1, 1],
  ) => {
    const p = beat(id, asset, x, z, half, yaw, scale);
    p.decorSolid = true;
    // Small clue props and the fallen cable have no baked GLB collision.
    // Give them authored solid boxes so the visual clue is also a world prop.
    if (['util.radio', 'decal.papers', 'decay.downed-power-line'].includes(asset))
      layout.colliders.push({
        id: p.id,
        minTier: 0,
        maxTier: 6,
        aabb: { min: [x - half[0], 0, z - half[2]], max: [x + half[0], half[1] * 2, z + half[2]] },
      });
    return p;
  };
  const wall = (id: string, x0: number, z0: number, x1: number, z1: number) => {
    const sealed = id.startsWith('l10-hangar'),
      height = sealed ? 6.9 : 2.48;
    layout.colliders.push({ id, minTier: 0, maxTier: 6, aabb: { min: [x0, 0, z0], max: [x1, height, z1] } });
    const alongZ = z1 - z0 > x1 - x0,
      length = alongZ ? z1 - z0 : x1 - x0;
    const n = Math.ceil(length / 3.2);
    for (let i = 0; i < n; i++) {
      const x = alongZ ? (x0 + x1) / 2 : x0 + ((i + 0.5) * length) / n;
      const z = alongZ ? z0 + ((i + 0.5) * length) / n : (z0 + z1) / 2;
      // Both authored panels run along local X. Quarantine sheeting seals the research hall up to its roof.
      place(
        `${id}-${i}`,
        sealed ? 'prop.cure-quarantine-fence' : 'prop.cure-mil-fence',
        x,
        z,
        alongZ ? [0.21, height / 2, length / n / 2] : [length / n / 2, height / 2, 0.21],
        alongZ ? Math.PI / 2 : 0,
        [length / n / (sealed ? 3.18 : 3.34), sealed ? height / 2.1 : 1, sealed ? 0.4 / 0.9 : 1],
        true,
      );
    }
  };
  return { place, beat, beatSolid, roadside, wall };
}

/** The service door and the research hangar: the bay shell and the wall boxes that keep a 4 m door bay clear. */
function l10Hangar(layout: DistrictLayout, kit: ReturnType<typeof l10Kit>): void {
  const h = cureHangar,
    { place, wall } = kit;
  const service = finale.serviceEntry.at,
    console = cure.anchors['cure-console'];
  layout.lightGroups.push({ id: 'l10-service', offAt: 6 });
  const serviceDoor = place(
    'kit.zoo-tunnel-mouth:l10-service',
    'kit.zoo-tunnel-mouth',
    console[0] + service[0],
    console[1] + service[1],
    [4.5, 3, 3],
    Math.PI,
  );
  serviceDoor.lightGroup = 'l10-service';
  serviceDoor.decorLights = true;
  // Existing open vehicle-bay shell provides a roof and steel posts. Reviewed wall boxes leave the interior enterable.
  const shell = place(
    'l10-hangar-shell',
    'bld.cure-motor-shelter',
    h.centre.x,
    h.centre.z,
    [17.85, 3.65, 13.1],
    Math.PI / 2,
    [3, 1.6, 3],
    true,
  );
  shell.position[1] = -0.256; // The scaled shelter pad ends at the existing ground floor, under the cast's feet.
  wall('l10-hangar-west', h.min.x - 0.2, h.min.z, h.min.x + 0.2, h.max.z);
  wall('l10-hangar-east', h.max.x - 0.2, h.min.z, h.max.x + 0.2, h.max.z);
  wall('l10-hangar-back', h.min.x, h.max.z - 0.2, h.max.x, h.max.z + 0.2);
  // A narrow opening admits the courier but can pinch the corgi's long
  // capsule when it turns through the threshold. Keep a 4 m clear bay.
  wall('l10-hangar-door-west', h.min.x, h.min.z - 0.2, h.entrance.x - 2, h.min.z + 0.2);
  wall('l10-hangar-door-east', h.entrance.x + 2, h.min.z - 0.2, h.max.x, h.min.z + 0.2);
}

/** Staging props along the hangar perimeter and the finds in the open farm and checkpoint buildings beside the walking line. */
function l10Finds(layout: DistrictLayout, kit: ReturnType<typeof l10Kit>): void {
  const { place } = kit;
  // Keep the research floor legible and clear: the staging props sit along
  // the perimeter, away from the cast, terminal, canister and entrance lane.
  for (const [i, [x, z]] of (
    [
      [1042, 74],
      [1072, 74],
      [1042, 58],
    ] as const
  ).entries())
    place(`l10-hangar-generator-${i}`, 'prop.cure-generator', x, z, [1.2, 1.2, 1]);
  for (const [i, [x, z]] of (
    [
      [1043, 68],
      [1071, 68],
      [1071, 57],
    ] as const
  ).entries())
    place(`l10-hangar-tent-${i}`, 'prop.cure-iso-tent', x, z, [1.6, 1, 2], 0, [0.5, 0.7, 0.5]);
  for (const [i, [x, z]] of (
    [
      [1041, 66],
      [1072, 64],
      [1050, 77],
      [1064, 77],
    ] as const
  ).entries())
    place(`l10-hangar-light-${i}`, 'prop.emergency-light', x, z, [0.4, 1.5, 0.4]);
  for (const [i, [x, z]] of (
    [
      [1042, 62],
      [1072, 72],
      [1068, 61],
    ] as const
  ).entries())
    place(`l10-hangar-containers-${i}`, 'prop.cure-container-stack', x, z, [1.5, 1, 1.3], 0, [0.45, 0.6, 0.45]);
  // Finds belong to visible, open buildings beside the walking line. The farm
  // shells receive their post/sill collision in applyFarmLandscape.
  place('l10-find-farm-house', 'bld.farm-house-ruin', 687, 38, [4, 1.4, 3.5], 0, [1, 1, 1], true);
  place('l10-find-farm-barn', 'bld.farm-barn-ruin', 761, -26, [5, 2.1, 4], 0, [1, 1, 1], true);
  place('l10-find-farm-shed', 'bld.farm-barn-ruin', 787, -26, [5, 2.1, 4], 0, [0.7, 0.7, 0.7], true);
  place('l10-find-farm-workshop', 'bld.farm-house-ruin', 844, 32, [4, 1.4, 3.5], 0, [1, 1, 1], true);
  // The camera approaches from +X/+Z. Graves sit beyond the east eave and
  // beside the silo, visible even while the roof remains intact.
  for (let i = 0; i < 3; i++) place(`l10-barn-grave-${i}`, 'prop.l10-grave-cross', 766, -29 + i * 3, [0.4, 0.6, 0.5], 0, [1, 1, 1], true);
  const tower = place('l10-find-guard-tower', 'kit.guard-tower', 937, 16, [1.54, 2.45, 1.4], 0, [1, 1, 1], true);
  tower.decorSolid = true;
  place('l10-find-checkpoint-locker', 'prop.crates', 942, 3, [1, 1, 0.6], 0, [1, 1, 1], true);
  for (const [i, [x, z]] of [
    [1315, 64],
    [1368, 15],
  ].entries()) {
    for (const [j, asset] of ['prop.crates', 'prop.l10-corpse-side', 'prop.l10-shovel'].entries()) {
      const p = place(`l10-pace-vignette-corridor-${i}-${j}`, asset, x + j * 1.4, z - j, [1, 0.5, 0.5], 0, [1, 1, 1], true);
      p.fixed = true;
    }
  }
  // The six dispersal beats sit beside the playable corridor. These use the
  // ordinary district placement/LOD pipeline so both tiers load them before
  // they enter view; encounter cohorts are authored separately in encounters.ts.
}

/** Roadside story props along the ride: the stalled evacuation, the split roadblock, convoy and overpass pieces, triage fencing and searchlights. */
function l10Roadside(layout: DistrictLayout, kit: ReturnType<typeof l10Kit>): void {
  const { place, roadside } = kit;
  // Evacuation stalled on the winding approach: leave the 6 m ride lane open.
  roadside('evac-bus-open', 'veh.evac-bus', 1089, 60, [5, 1.6, 1.5], Math.PI / 2);
  roadside('evac-car-east', 'prop.l10-abandoned-sedan-blue', 1099, 36, [2.5, 0.8, 1.1], Math.PI / 2);
  roadside('evac-car-west', 'prop.l10-abandoned-sedan-white', 1090, 0, [2.5, 0.8, 1.1], -Math.PI / 2);
  roadside('evac-suitcases', 'prop.crates', 1098, 29, [0.8, 0.5, 0.6], 0.4);
  roadside('evac-child-bike', 'veh.courier-bike', 1095, 37, [1.1, 0.7, 0.5], Math.PI / 2);
  roadside('evac-wait-sign', 'prop.stop-here-sign-trailer', 1086, 56, [0.8, 1.7, 0.7], -0.2);
  // A split military roadblock lets the player thread a bike through between the two trucks.
  // Keep the center approach lane clear after the encounter gate opens; the
  // wreck still anchors the west end of the checkpoint scene.
  roadside('gate-wreck-west', 'veh.military-truck', 1172, 132, [3.8, 1.5, 1.5], Math.PI / 2);
  roadside('gate-barricade-north', 'prop.barricade', 1180, 105, [2.2, 0.7, 0.35], Math.PI / 2);
  roadside('gate-barricade-south', 'prop.barricade', 1180, 82, [2.2, 0.7, 0.35], Math.PI / 2);
  roadside('reyes-handset', 'util.radio', 1176, 98, [0.3, 0.15, 0.2]);
  roadside('downed-power-line', 'decay.downed-power-line', 1208, 111, [5.5, 0.6, 1.4], 0.3);
  roadside('crashed-helicopter', 'prop.l10-crashed-helicopter', 1216, 131, [5, 1.8, 4], 0.5);
  roadside('convoy-oil-drums', 'prop.cure-drum-stack', 1252, 72, [0.7, 0.8, 0.6], 0.2);
  roadside('convoy-log', 'decal.papers', 1254, 89, [0.45, 0.08, 0.35], -0.1);
  roadside('overpass-rubble-west', 'prop.crates', 1300, 119, [1.4, 0.7, 1], -0.4);
  roadside('overpass-rubble-east', 'prop.sandbag-pallet', 1310, 119, [1.4, 0.7, 0.8], 0.2);
  // A normal pushable physics prop: the pursuit Alpha must be able to pick
  // this up for its existing overpass throw move.
  place('l10-setpiece-overpass-throwable', 'prop.crates', 1285, 93, [0.8, 0.5, 0.6], 0.1);
  place('l10-setpiece-overpass-throwable-north', 'prop.crates', 1285, 127, [0.8, 0.5, 0.6], 0.1);
  place('l10-setpiece-overpass-throwable-south', 'prop.crates', 1285, 55, [0.8, 0.5, 0.6], 0.1);
  // Triage fencing reads as a final roadblock while the central lane stays passable.
  roadside('hospital-fence-west', 'prop.cure-mil-fence', 1352, 86, [2.7, 1.2, 0.2], Math.PI / 2);
  roadside('hospital-fence-east', 'prop.cure-mil-fence', 1353, 104, [2.7, 1.2, 0.2], Math.PI / 2);
  roadside('medic-recorder', 'util.radio', 1349, 91, [0.3, 0.15, 0.2]);
  layout.lightGroups.push({ id: 'l10-complex-searchlight', offAt: 6 });
  const beacon = roadside('complex-searchlight', 'prop.light-tower', 1423, -60, [1.2, 9, 1.2], Math.PI, [1.2, 4, 1.2]);
  beacon.lightGroup = 'l10-complex-searchlight';
  beacon.decorLights = true;
  const approachBeacon = roadside('approach-searchlight', 'prop.light-tower', 1391, -30, [1.2, 9, 1.2], Math.PI, [1.2, 4, 1.2]);
  approachBeacon.lightGroup = 'l10-complex-searchlight';
  approachBeacon.decorLights = true;
  layout.lightGroups.push({ id: 'l10-final-siren', offAt: 6 });
  for (const [i, z] of [-30, -20].entries()) {
    const barricade = roadside(`final-barricade-${i}`, 'prop.barricade', 1402, z, [2, 0.7, 0.35], Math.PI / 2);
    barricade.fieldLight = 'wreckfire';
    const lamp = roadside(`final-siren-${i}`, 'prop.emergency-light', 1414, z, [0.4, 1.5, 0.4]);
    lamp.lightGroup = 'l10-final-siren';
    lamp.decorLights = true;
  }
  for (const z of [-34, -16])
    roadside(`final-burning-drums-${z}`, 'prop.cure-drum-stack', 1399, z, [0.7, 0.8, 0.6]).fieldLight = 'wreckfire';
}

/** The dispersal beats: gate warning, billboard, hazmat effigies, convoy cover, the sinkhole detour, field triage and the escape gaps. */
function l10SetPieces(layout: DistrictLayout, kit: ReturnType<typeof l10Kit>): void {
  const { place, beat, beatSolid, roadside } = kit;
  // Gate warning: wire, sandbag approach, empty tower and an abandoned bus.
  beat('gate-gantry', 'prop.l10-quarantine-gantry', 1180, 95, [0.4, 2.45, 4.48], 0, [1, 0.7, 0.7]);
  beatSolid('gate-gantry-left-post', 1180, 91, 0.23, 0.23, 4.9);
  beatSolid('gate-gantry-right-post', 1180, 99, 0.23, 0.23, 4.9);
  for (const z of [93.25, 96.75]) beat(`gate-effigy-${z}`, 'prop.l10-warning-effigy', 1180, z, [0.46, 1.86, 0.39], 0, [0.7, 0.7, 0.7]);
  for (const z of [93.25, 96.75]) beatSolid(`gate-effigy-${z}`, 1180, z, 0.24, 0.24, 1.2);
  for (const z of [86, 104]) beat(`gate-wire-${z}`, 'prop.cure-mil-fence', 1169, z, [3.3, 1.4, 0.22], Math.PI / 2);
  beat('gate-sandbags', 'prop.sandbag-pallet', 1153, 103, [1.4, 0.7, 0.8]);
  beat('gate-tower', 'kit.guard-tower', 1170, 107, [1.6, 2.5, 1.5]);
  beat('gate-bus', 'veh.evac-bus', 1144, 126, [5, 1.6, 1.5], Math.PI / 2);
  // An abandoned public information board beside the objective crossing.
  beat('billboard-frame', 'prop.l10-cure-billboard', 1210, 92, [0.4, 2.9, 3.8]);
  beatSolid('billboard-frame', 1210, 92, 0.3, 0.3, 5.8);
  beat('billboard-wreck', 'prop.l10-abandoned-sedan-blue', 1203, 124, [2.5, 0.8, 1.1], Math.PI / 2);
  // The hazmat effigies use the retained TRELLIS source; the nearby cohort is separately admitted.
  for (let i = 0; i < 7; i++) {
    const x = 1216 + i * 7,
      z = 110 + (i % 2) * 2;
    beat(`scarecrow-${i}`, 'prop.l10-hazmat-scarecrow', x, z, [0.7, 1.3, 0.6], i % 2 ? 0.16 : -0.12);
    beatSolid(`scarecrow-${i}`, x, z, 0.26, 0.26, 1.5);
  }
  // On the northern through street the main convoy is 50 m out of view.
  // Flank the radio call and the turn towards the crater with its two stragglers.
  for (const [id, x, z, yaw] of [
    ['a', 1226, 36, -0.35],
    ['b', 1263, 54, Math.PI + 0.28],
  ] as const) {
    const truck = beat(`convoy-truck-${id}`, 'veh.military-truck', x, z, [3.8, 1.5, 1.5], yaw);
    truck.decay = 'wrecked';
    truck.fieldLight = 'wreckfire';
  }
  for (const [i, z] of [88, 102].entries()) {
    const truck = roadside(`convoy-roadblock-${i}`, 'veh.military-truck', 1250, z, [3.8, 1.5, 1.5], Math.PI / 2);
    truck.decay = 'wrecked';
    truck.fieldLight = 'wreckfire';
  }
  beat('convoy-cover-a', 'prop.sandbag-pallet', 1228, 103, [1.4, 0.7, 0.8]);
  beat('convoy-cover-b', 'prop.sandbag-pallet', 1275, 69, [1.4, 0.7, 0.8], Math.PI / 2);
  // The Collapse: a large authored blast bowl reads as a road sinkhole at
  // follow-camera scale. The nav exclusion and solid footprint keep walkers
  // and the bike on the one-lane rim detour; the normal ground collider below
  // remains present, so the obstruction cannot become a falling-through gap.
  const sinkhole = beat('sinkhole-bowl', 'decay.crater', 1310, 82, [5.2, 1.1, 4.6], 0, [2.2, 1.8, 2.2]);
  sinkhole.position[1] = -0.08;
  layout.colliders.push({
    id: 'l10-setpiece-sinkhole-bowl/solid',
    minTier: 0,
    maxTier: 6,
    aabb: { min: [1304, 0, 77], max: [1316, 1.35, 87], navBlocker: true },
  });
  const detourRail = beat('sinkhole-detour-rail', 'prop.cure-mil-fence', 1310, 72, [12, 1.2, 0.2], 0, [7.2, 1, 1]);
  detourRail.fixed = true;
  beatSolid('sinkhole-detour-rail', 1310, 72, 12, 0.2, 2.4);
  // The burning car has slid nose-first into the eastern lip. Separate rim
  // rubble leaves a single narrow pass on the south side.
  const sinkholeCar = beat(
    'sinkhole-burning-car',
    'prop.l10-abandoned-sedan-blue',
    1314.3,
    83,
    [2.5, 0.8, 1.1],
    Math.PI + 0.25,
    [1, 0.8, 1],
  );
  sinkholeCar.position[1] = -0.35;
  sinkholeCar.fieldLight = 'wreckfire';
  layout.lightGroups.push({ id: 'l10-sinkhole', offAt: 6 });
  for (const [i, [x, z]] of [
    [1306, 78],
    [1314, 78],
  ].entries()) {
    const lamp = beat(`sinkhole-rim-light-${i}`, 'prop.emergency-light', x, z, [0.4, 1.5, 0.4]);
    lamp.lightGroup = 'l10-sinkhole';
    lamp.decorLights = true;
    lamp.lightAnchor = { flicker: 'damaged', powerGroup: 'self' };
  }
  // Field triage on the final approach: quarantine tents and a marked transport.
  for (const [i, x] of [1340, 1360, 1370].entries()) {
    const z = i === 0 ? 50 : i === 1 ? 80 : 78;
    beat(`hospital-tent-${i}`, 'prop.l10-field-tent', x, z, [2.2, 1.6, 3.4], i % 2 ? Math.PI : 0);
    beatSolid(`hospital-tent-${i}`, x, z, 1.6, 2.3, 2.8);
  }
  beat('hospital-truck', 'veh.ambulance', 1364, 67, [1.5, 1.7, 3.4], Math.PI / 2);
  beat('hospital-supplies', 'prop.medical-cooler', 1362, 55, [0.5, 0.5, 0.5]);
  beat('hospital-stretcher-a', 'prop.l10-field-stretcher', 1353, 58, [1.1, 0.85, 0.65], 0.2);
  beat('hospital-stretcher-b', 'prop.l10-field-stretcher', 1358, 59, [1.1, 0.85, 0.65], -0.15);
  beatSolid('hospital-stretcher-a', 1353, 58, 0.7, 0.45, 0.9);
  beatSolid('hospital-stretcher-b', 1358, 59, 0.7, 0.45, 0.9);
  // Keep the marked console approach reachable; the old gate panel occupied
  // the exact mission anchor and made the objective fail district validation.
  place('l10-dispersal-electric-gate', 'prop.cure-mil-fence', cure.anchors['cure-console'][0], cure.anchors['cure-console'][1] + finale.gateOffsetZ, [6.4, 1.24, 0.21], 0, [12.8 / 3.34, 1, 1], true);
  for (const [i, gap] of cureEscapeGaps.entries()) {
    for (const side of [-1, 1]) {
      for (let j = 0; j < 5; j++) {
        const z = gap.z + side * (1 + (j + 0.5) * 3.34);
        place(`l10-gap-${i}-${side}-${j}`, 'prop.cure-mil-fence', gap.x, z, [0.21, 1.24, 1.67], Math.PI / 2);
      }
    }
  }
}

/** The east perimeter wall piece the Mega bursts through at 80 % charge (destructible, replaceable by the finale beat). */
function l10BreachWall(layout: DistrictLayout, kit: ReturnType<typeof l10Kit>): void {
  const c = cure.anchors['cure-console'],
    [dx, dz] = finale.entrance.wall;
  const wall = kit.beat(
    'breach-wall',
    finale.entrance.wallAsset,
    c[0] + dx,
    c[1] + dz,
    [0.35, finale.entrance.wallHeightM / 2, finale.entrance.wallHalfM + 0.4],
    Math.PI / 2,
    [...finale.entrance.wallScale],
  );
  wall.fixed = true;
  wall.decorSolid = true;
}

/** Mark substantial L10 placements for collision recovery after all dressing is assembled. */
export function markL10Solids(placements: Placement[]): void {
  for (const p of placements) {
    const d = worldAssets[p.assetId]?.dimensions;
    if (!d || d.x * d.z * Math.abs(p.scale[0] * p.scale[2]) < 0.4 || d.y * Math.abs(p.scale[1]) < 0.5) continue;
    const shape = staticCollision[p.collisionId ?? ''] ?? staticCollision[p.assetId];
    const substantialBake = shape?.boxes.some(b => b.max[1] - b.min[1] >= 0.5 && b.max[1] >= 0.5);
    if (worldAssets[p.assetId]?.world?.solid || substantialBake) p.l10Solid = true;
  }
}
