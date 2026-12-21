/** The L10 cure route's night accents (district art of D-CURE, drawn by src/render/NightAccents.ts). */
import { crossingGullyHole } from '../../../content/districts/crossingCrash';
import { farBankAccents } from '../../../render/district/crossingSite/accents';
import { accentDims as dims, lineDistance, type Accent, type AccentFire, type AccentSet, type P2 } from '../../../render/NightAccents';
import type { DistrictArt } from '../../../render/districtArt';
import { palette } from '../../../data/palette';
import { Rng } from '../../../core/Rng';
import type { Placement } from '../../../content/districts/types';
import { cure } from '../district';
import { cureEncounters } from '../encounters';
import { cureBeltGroundLantern } from '../roadsideBelt';
import { cureEvacuationLane, cureMotorPads, cureVignetteDecals } from '../vignettes';

/** Shared state of the accent passes: keyed stream, output lists, lane/story clearances and the placement test. */
function accentContext(placements: readonly Placement[], origin: P2) {
  const fires: AccentFire[] = [],
    keyed = (key: string) => new Rng(1019, `l10-night:${key}`);
  const lines: P2[][] = [
    ...cure.regions.map(r => r.route as P2[]),
    ...cure.detours.map(d => d.route as P2[]),
    [
      cure.regions[5].route[1] as P2,
      cure.anchors['corridor-breach'] as P2,
      cure.anchors['r6-r7-seam'] as P2,
      cure.regions[6].route[5] as P2,
    ],
  ];
  // Distance past the lane edge: the carriageway is 6 m wide (l10-narrow-roads; was 8 m with the sidewalks).
  const lane = (x: number, z: number) => Math.min(...lines.map(l => lineDistance([x, z], l))) - 3;
  const spots = cureEncounters.map(e => e.at as P2),
    spot = (x: number, z: number) => Math.min(...spots.map(s => Math.hypot(x - s[0], z - s[1])));
  const consoleAt = cure.anchors['cure-console'] as P2;
  const boxes = placements.map(p => [p.visualAabb.min[0], p.visualAabb.min[2], p.visualAabb.max[0], p.visualAabb.max[2]] as const);
  const free = (x: number, z: number, margin: number) =>
    boxes.every(b => x < b[0] - margin || x > b[2] + margin || z < b[1] - margin || z > b[3] + margin);
  const ok = (x: number, z: number, margin: number) =>
    lane(x, z) > margin && spot(x, z) > 14 && Math.hypot(x - consoleAt[0], z - consoleAt[1]) > 70;
  const fire = (x: number, z: number, radius: number, car = false) => fires.push({ x: x + origin[0], z: z + origin[1], radius, car });
  const points: Accent[] = [],
    put = (a: Omit<Accent, 'seed'> & { seed?: number }) =>
      points.push({ ...a, x: a.x + origin[0], z: a.z + origin[1], seed: a.seed ?? Math.abs(a.x * 12.9898 + a.z * 78.233) % 6.283 });
  return { fires, keyed, lane, spot, consoleAt, free, ok, fire, points, put, origin, placements };
}
type Ctx = ReturnType<typeof accentContext>;
/** L10 (look-l9b recipe, E32 art addendum): render-only fires on the D-CURE route. Burned wrecks of the crash outskirts (R1) and the
 * destroyed corridor (R6) still burn, with brush fires on the crash scar and between the corridor fronts. No sim lamps, no
 * hazards (fires are gameplay damage elsewhere): Blasts draws them, the light field gets always-on pools. Their pools (radius x 4,
 * at most ~7 m) must not reach the E31-AC16 verge band (1.5..4.5 m past the lane edge): wreck fires only on cars >= 8.5 m past
 * the edge, brush fires >= 12 m (placed 17-24 m out); all keep 14 m from encounter spots and 70 m from the console. */
export function cureAccents(placements: readonly Placement[], origin: P2 = [0, 0]): AccentSet {
  const c = accentContext(placements, origin);
  burningWrecks(c);
  brushFires(c);
  workLamps(c);
  roadLife(c);
  porches(c);
  substationLantern(c);
  fieldCamps(c);
  // L10 opens on L9's crash site: the same far-bank beacons, burning scraps and flares (PO 2026-12-17).
  const site = farBankAccents(c.free, origin, false);
  return { points: [...c.points, ...site.points], fires: [...c.fires, ...site.fires] };
}
// 1) Burned wrecks keep burning: the crash outskirts and the destroyed corridor.
function burningWrecks(c: Ctx): void {
  const { keyed, fire, ok, placements } = c;
  for (const p of placements) {
    if (!p.assetId.startsWith('veh.') || p.decay !== 'burned') continue;
    const [x, , z] = p.position,
      inR1 = x < 714,
      inR6 = x > 1144 && x < 1394;
    if (!(inR1 || inR6) || !ok(x, z, 8.5)) continue;
    if (inR1 || keyed(`wreck:${p.id}`).next() < 0.55) fire(x, z, 1.4, true); // every clear R1 wreck burns (the crash just happened)
  }
}
// 2) Brush fires beside the crash scar and between the corridor fronts (one every ~70 m, alternating sides).
function brushFires(c: Ctx): void {
  const { keyed, fire, free, ok } = c;
  for (const [ri, region] of [
    [0, cure.regions[0]],
    [5, cure.regions[5]],
  ] as const) {
    const pts = region.route as P2[];
    for (const [i, b] of pts.slice(1).entries()) {
      const a = pts[i],
        d = Math.hypot(b[0] - a[0], b[1] - a[1]),
        ux = (b[0] - a[0]) / d,
        uz = (b[1] - a[1]) / d;
      const stations = keyed(`brush:${ri}:${i}`);
      for (let s = 20 + stations.next() * 30, n = 0; s < d - 15; s += 60 + stations.next() * 30, n++) {
        const rng = keyed(`brush:${ri}:${i}:${n}`),
          side = rng.next() < 0.5 ? -1 : 1;
        for (let k = 0; k < 14; k++) {
          const o = 17 + rng.next() * 7,
            t = s + (rng.next() - 0.5) * 10,
            x = a[0] + ux * t - uz * side * o,
            z = a[1] + uz * t + ux * side * o;
          if (ok(x, z, 12) && free(x, z, 1.5)) {
            fire(x, z, 1.1 + rng.next() * 0.7);
            break;
          }
        }
      }
    }
  }
}
// 3) Road life (road-life lane): roadside light points on the dressing pieces just outside the 6 m clearance. Burning barrels,
// a burning car per region, lit bus stops and police light bars; render-only, kept off the encounter spots and the console.
// A failing work lamp illuminates the public-health board at both quality tiers.
function workLamps(c: Ctx): void {
  const { put, placements } = c;
  for (const p of placements)
    if (p.id === 'l10-setpiece-billboard-frame') {
      const [x, , z] = p.position;
      put({
        kind: 'lantern',
        x: x + 1.2,
        y: 0.25,
        z,
        yaw: p.yaw,
        color: '#ffc070',
        glow: 8,
        flicker: 1,
        strobe: false,
        pool: { color: 'light_window_warm', intensity: 4, range: 6 },
      });
    }
  // Work lamps light the triage tents and the approach in both quality tiers.
  for (const p of placements)
    if (p.id.startsWith('l10-setpiece-hospital-tent-')) {
      const [x, , z] = p.position,
        side = Math.cos(p.yaw) >= 0 ? 1 : -1;
      put({
        kind: 'lantern',
        x: x + side * 2.4,
        y: 1.1,
        z,
        yaw: p.yaw,
        color: '#ffc070',
        glow: 7,
        flicker: 0,
        strobe: false,
        pool: { color: 'light_window_warm', intensity: 5, range: 7 },
      });
    }
}
function roadLife(c: Ctx): void {
  const { keyed, put, fires, lane, spot, consoleAt, origin, placements } = c;
  for (const p of placements) {
    if (p.decor && p.roadLife) {
      const [x, , z] = p.position;
      put({
        kind: 'storm-lantern',
        x,
        y: p.visualAabb.max[1] + 0.235,
        z,
        yaw: p.yaw,
        color: '#ffb35c',
        glow: 5,
        flicker: 1,
        strobe: false,
        pool: { color: '#ff9a48', intensity: 4.6, range: x >= 1116 ? 1.8 : Math.min(2.4, lane(x, z) - 1.6) },
      });
      continue;
    }
    if (!p.roadLife) continue;
    const [x, , z] = p.position,
      k = keyed(`life:${p.id}`),
      clearOfStory = spot(x, z) > 9 && Math.hypot(x - consoleAt[0], z - consoleAt[1]) > 70,
      l = lane(x, z);
    if (!clearOfStory || x > 1440) continue;
    const h = (dims.get(p.assetId)?.y ?? 1) * p.scale[1];
    if (p.assetId === 'prop.cure-drum-stack') {
      if (l > 1 && l < 6) fires.push({ x: x + origin[0], z: z + origin[1], radius: 0.85, car: false, life: true });
    } else if (p.decay === 'burned' && p.assetId.startsWith('veh.') && l > 3 && l < 8.5)
      fires.push({ x: x + origin[0], z: z + origin[1], radius: 1.2, car: true, life: true });
    // Keep the whole emitter below the curved canopy, including its low edge.
    else if (p.assetId === 'bld.bus-stop')
      put({
        kind: 'lantern',
        x,
        y: h * 0.72,
        z,
        yaw: 0,
        color: '#cfe4ff',
        glow: 9,
        flicker: 0,
        strobe: false,
        pool: { color: '#bcd8ff', intensity: 4.6, range: 6.5 },
      });
    else if (p.assetId === 'veh.police-sedan' && !p.decay) {
      const c = Math.cos(p.yaw),
        s = Math.sin(p.yaw),
        ph = k.next() * 2;
      // Two road flares on the verge side of the lane, a few metres ahead of and behind the car (flat, drive-over safe).
      const ax = Math.cos(p.yaw),
        az = -Math.sin(p.yaw),
        px = -az,
        pz = ax,
        toRoad = lane(x + px * 2, z + pz * 2) < lane(x - px * 2, z - pz * 2) ? 1 : -1;
      for (const dir of [-1, 1])
        put({
          kind: 'flare',
          x: x + ax * 3.8 * dir + px * 1.6 * toRoad,
          y: 0.03,
          z: z + az * 3.8 * dir + pz * 1.6 * toRoad,
          yaw: k.next() * 6.28,
          color: '#ff3a2a',
          glow: 7,
          flicker: 1,
          strobe: false,
          pool: { color: '#ff4a32', intensity: 3.2, range: 3.2 },
        });
      for (const [i, lz] of [-0.38, 0.38].entries())
        put({
          kind: 'beacon',
          x: x + lz * s,
          y: h * 0.98,
          z: z + lz * c,
          yaw: p.yaw,
          color: i ? '#2f6bff' : '#ff2a1a',
          glow: 9,
          flicker: 0,
          strobe: true,
          seed: ph + i * 0.5,
          pool: { color: i ? 'light_siren_blue' : 'light_siren_red', intensity: 2.8, range: 4.2 },
        });
    }
  }
}
const lampFinish: Record<string, 'warm' | 'cool'> = {
  'bld.cure-service-building': 'warm',
  'bld.cure-duplex': 'warm',
  'bld.cure-warehouse': 'warm',
  'bld.cure-guard-post': 'cool',
  'bld.cure-security-post': 'cool',
  'bld.cure-lab-main': 'cool',
  'bld.cure-lab-annex': 'cool',
};
function porches({ placements, put }: Ctx): void {
  for (const {
    assetId,
    position,
    yaw,
    visualAabb: { min, max },
  } of placements) {
    const finish = lampFinish[assetId];
    if (!finish) continue;
    // The guard post bounds include the entire apron. Mount its lights
    // under the observation deck on either side of the door.
    const booth = assetId === 'bld.cure-guard-post';
    const warm = finish === 'warm',
      sillM = booth ? 2.86 : 2.45,
      hoodM = 0.24;
    const corners = booth
      ? [-1.62, 1.62].map(offset => [
          position[0] + 1.17 * Math.cos(yaw) + offset * Math.sin(yaw),
          position[2] - 1.17 * Math.sin(yaw) + offset * Math.cos(yaw),
        ])
      : [
          [min[0] * 0.26 + max[0] * 0.74, max[2] + hoodM],
          [max[0] + hoodM, min[2] * 0.6 + max[2] * 0.4],
        ];
    for (const [x, z] of corners)
      put({
        kind: 'lantern',
        x,
        y: min[1] + sillM,
        z,
        yaw: 0,
        color: warm ? palette.windowGlow : palette.teeLavender,
        glow: booth ? 2 : 5,
        flicker: 1,
        strobe: false,
        pool: { color: warm ? 'light_window_warm' : 'light_led_white', intensity: 3.1, range: 7.5 },
      });
  }
}
// The substation's existing stacks leave room for a lantern, with no extra supply footprint.
function substationLantern(c: Ctx): void {
  const { put } = c;
  const [lx, ly, lz] = cureBeltGroundLantern;
  put({
    kind: 'storm-lantern',
    x: lx,
    y: ly,
    z: lz,
    yaw: 0,
    color: '#ffb35c',
    glow: 5,
    flicker: 1,
    strobe: false,
    pool: { color: '#ff9a48', intensity: 4.6, range: 2.4 },
  });
}
// 4) Night fields (look-l10-l8-2): abandoned field camps keep a campfire and a lantern, cars that left the road still burn. All
// >= 11.5 m from the route centre line (lane > 8.5), so no pool reaches the E31-AC16 verge sample; same story/console clearances.
function fieldCamps(c: Ctx): void {
  const { put, fires, ok, origin, placements } = c;
  for (const p of placements) {
    if (!p.fieldLight || p.fieldLight === 'flood') continue;
    const [x, , z] = p.position;
    if (p.fieldLight === 'wreckfire') {
      if (ok(x, z, 8.5)) fires.push({ x: x + origin[0], z: z + origin[1], radius: 1.3, car: true });
      continue;
    }
    const [fx, fz] = p.fireAt ?? [x, z];
    if (!ok(fx, fz, 8.5)) continue;
    fires.push({ x: fx + origin[0], z: fz + origin[1], radius: 0.6, car: false, life: true });
    const h = (dims.get(p.assetId)?.y ?? 1) * p.scale[1];
    if (ok(x, z, 9))
      put({
        kind: 'lantern',
        x,
        y: Math.min(1.6, h * 0.8),
        z,
        yaw: 0,
        color: '#ffc070',
        glow: 8,
        flicker: 1,
        strobe: false,
        pool: { color: 'light_window_warm', intensity: 3.8, range: 4.5 },
      });
  }
}

/** D-CURE: the route's fires and lamps, the evacuation lane and the vignette decals. */
export const cureArt: DistrictArt = {
  heightOnlyTerrain: true,
  // L10 opens on L9's crash site: the river's gully stays open under the backdrop as in L9 (PO 2026-12-17).
  backdropHole: crossingGullyHole,
  accents: (_world, d) =>
    cureAccents(
      d.decay.placements.filter(p => !d.decay.removed.includes(p.id)),
      d.origin as P2,
    ),
  surfaces: placements => [...cureEvacuationLane(placements), ...cureMotorPads(placements)],
  decals: cureVignetteDecals,
  decalAtlas: '/assets/decals/l10-stories.png',
  burningOnArrival: true,
  // The farm field's decor alternates on LOW.
  scatterIndex: id => (id.startsWith('decor-cure-farm-field-') ? Number(id.split('-').at(-1)) : undefined),
  // The farm barn's roof keeps its roof decals; the complex mast's beam is the landmark seen from the hangar exit.
  decalShelter: 'l10-find-farm-barn',
  searchlight: { placement: 'l10-setpiece-complex-searchlight', landmarkX: [1050, 1520] },
};
