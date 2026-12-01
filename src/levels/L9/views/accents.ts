/** The L9 crossing's night accents (district art of D-CROSSING, drawn by src/render/NightAccents.ts). */
import { accentDims as dims, lineDistance, type Accent, type AccentFire, type AccentSet, type P2 } from '../../../render/NightAccents';
import type { DistrictArt } from '../../../render/districtArt';
import { Rng } from '../../../core/Rng';
import type { Placement } from '../../../content/districts/types';
import { crossing } from '../../../content/districts/crossing';
import { l9Course } from '../data';

/** Distance from a point to the nearest lane edge (negative inside a lane). */
const laneDistance = (p: P2) => Math.min(...crossing.routes.map(r => lineDistance(p, r.points) - r.width / 2));

/** Shared state of the accent passes: keyed streams, the output lists and the placement/fork tests. */
function accentContext(placements: readonly Placement[], origin: P2) {
  // Keyed streams: a candidate's draws never depend on how many others were accepted, so a Scene Lab crop (fewer
  // placements) keeps the same accents in its window as the full game layout.
  const keyed = (key: string) => new Rng(931, `l9-night:${key}`),
    points: Accent[] = [],
    fires: AccentFire[] = [];
  const boxes = placements.map(p => [p.visualAabb.min[0], p.visualAabb.min[2], p.visualAabb.max[0], p.visualAabb.max[2]] as const);
  /** Clear of every placement footprint (visual AABB) by `margin` metres. */
  const free = (x: number, z: number, margin: number) =>
    boxes.every(b => x < b[0] - margin || x > b[2] + margin || z < b[1] - margin || z > b[3] + margin);
  const forks: P2[] = [
    [-450, 0],
    [450, 0],
  ];
  const nearFork = (x: number, z: number, r: number) => forks.some(f => Math.hypot(x - f[0], z - f[1]) < r);
  const put = (a: Omit<Accent, 'seed'> & { seed?: number }) =>
    points.push({ ...a, x: a.x + origin[0], z: a.z + origin[1], seed: a.seed ?? Math.abs(a.x * 12.9898 + a.z * 78.233) % 6.283 });
  const fire = (x: number, z: number, radius: number, car = false) => fires.push({ x: x + origin[0], z: z + origin[1], radius, car });
  const road = crossing.routes.find(r => r.id === 'road')!;
  return { keyed, points, fires, free, nearFork, put, fire, road, origin, placements };
}
type Ctx = ReturnType<typeof accentContext>;

/** E31 addendum light points: edge studs on the asphalt, refugee lanterns/flares along the gravel tracks, accident flares and
 * hazard blinkers at the verge wrecks, farm fires, burning wrecks, the burning city edge and red warning lamps at the crash. */
export function crossingAccents(placements: readonly Placement[], origin: P2 = [0, 0]): AccentSet {
  const c = accentContext(placements, origin);
  laneLights(c);
  edgeStuds(c);
  trackLights(c);
  vergeWrecks(c);
  farmFires(c);
  brushFires(c);
  vergeDebris(c);
  safeSpaceLights(c);
  eastStretch(c);
  crashDeck(c);
  burningCity(c);
  barricadeLamps(c);
  radioMasts(c);
  return { points: c.points, fires: c.fires };
}
// Following the city objective cuts between the three authored lanes. Its
// z=0 sightline used to miss all their lights, leaving a featureless drive.
// Flat flares mark the same open ground; small alternating brush fires give
// passing landmarks. No solid props/colliders or changes to the routes.
function laneLights(c: Ctx): void {
  const { put, fires, free, origin } = c;
  for (let x = -430, n = 0; x < 435; x += 17, n++) {
    const side = n % 2 ? -1 : 1,
      z = side * 4.2;
    if (free(x, z, 0.8))
      put({
        kind: 'flare',
        x,
        y: 0.03,
        z,
        yaw: n * 0.7,
        color: '#ff7c38',
        glow: 9,
        flicker: 1,
        strobe: false,
        pool: { color: '#ff8c48', intensity: 4.4, range: 5 },
      });
    if (n % 4 === 2 && free(x + 4, -side * 6.2, 1.2))
      fires.push({ x: x + 4 + origin[0], z: -side * 6.2 + origin[1], radius: 0.75, car: false, life: true });
  }
}
// 1) Raised edge studs on the asphalt edge lines (dress.py: ±5.55 m): faint by themselves, they glint in the headlights.
function edgeStuds(c: Ctx): void {
  const { put, nearFork, road } = c;
  for (const [i, b] of road.points.slice(1).entries()) {
    const a = road.points[i],
      d = Math.hypot(b[0] - a[0], b[1] - a[1]),
      ux = (b[0] - a[0]) / d,
      uz = (b[1] - a[1]) / d,
      yaw = -Math.atan2(uz, ux);
    for (let s = 5; s < d - 3; s += 9)
      for (const side of [-1, 1]) {
        const x = a[0] + ux * s - uz * side * 5.55,
          z = a[1] + uz * s + ux * side * 5.55;
        if (nearFork(x, z, 22) || x > 438) continue;
        put({ kind: 'stud', x, y: 0.02, z, yaw, color: side > 0 ? '#ffb24a' : '#dfe8ff', glow: 1, flicker: 0, strobe: false });
      }
  }
}
// 2) The refugees marked the gravel tracks: warm storm lanterns on the countryside lane, red road flares on the dry shortcut.
function trackLights(c: Ctx): void {
  const { keyed, put, free, nearFork, road } = c;
  for (const route of crossing.routes) {
    // The asphalt road: a sparser line of road flares just inside the edge line (an evacuation route, one every ~45 m);
    // on the carriageway, so their pools lift the route band and never the verge it is read against (E31-AC16).
    const lantern = route.id === 'countryside',
      asphalt = route.id === 'road',
      hw = route.width / 2;
    for (const [i, b] of route.points.slice(1).entries()) {
      const a = route.points[i];
      if (!asphalt && road.points.some(q => q[0] === a[0] && q[1] === a[1]) && road.points.some(q => q[0] === b[0] && q[1] === b[1]))
        continue; // shared asphalt
      const d = Math.hypot(b[0] - a[0], b[1] - a[1]),
        ux = (b[0] - a[0]) / d,
        uz = (b[1] - a[1]) / d;
      let side = 1;
      const rng = keyed(`track:${route.id}:${i}`);
      // l9-night-look: the follow camera frames only the lane and a few metres of verge (~17 x 10 m at zoom 1, ~26 x 15 m at
      // 1.5), so the flare/lantern line is what fills a frame: one every ~16 m (was ~43 m on the asphalt, ~25 m on the tracks),
      // a ribbon of warm and red points leading through the dark towards the burning city.
      for (let s = 12 + rng.next() * 8; s < d - 12; s += 13 + rng.next() * 6) {
        side = -side;
        const o = asphalt ? hw - 1.2 - rng.next() * 0.5 : hw + 1.1 + rng.next() * 0.9,
          x = a[0] + ux * s - uz * side * o,
          z = a[1] + uz * s + ux * side * o,
          yaw = rng.next() * 6.28;
        if (nearFork(x, z, 20) || x > 440 || !free(x, z, 0.8)) continue;
        // l9-night-look: brighter emitters (bloom) and wider pools (3.4/3.6 -> 5/5.5 m) so a lantern or flare in frame lights a real patch of ground.
        if (lantern)
          put({
            kind: 'lantern',
            x,
            y: 0.14,
            z,
            yaw,
            color: '#ffb35c',
            glow: 9,
            flicker: 1,
            strobe: false,
            pool: { color: 'light_window_warm', intensity: 4.4, range: 5 },
          });
        else
          put({
            kind: 'flare',
            x,
            y: 0.03,
            z,
            yaw,
            color: '#ff4a2a',
            glow: 12,
            flicker: 1,
            strobe: false,
            pool: { color: '#ff5a32', intensity: 5, range: 5.5 },
          });
      }
    }
  }
}
// 3) Verge wrecks: half blink their hazard lights, a road flare marks most accident scenes, some burned ones still burn.
function vergeWrecks(c: Ctx): void {
  const { placements } = c;
  const { keyed, put, fire, free } = c;
  const wrecks = placements.filter(p => p.assetId.startsWith('veh.') && p.assetId !== 'veh.wreck' && p.position[1] > -1);
  for (const p of wrecks) {
    const [x, , z] = p.position,
      lane = laneDistance([x, z]);
    if (lane > 16 || x > 528) continue;
    const rng = keyed(`wreck:${p.id}`),
      roll = rng.next();
    if (p.decay === 'burned') {
      if (roll < 0.7) fire(x, z, 1.4, true);
      continue;
    }
    const size = dims.get(p.assetId);
    if (!size) continue;
    if (roll < 0.55 && x < 455) {
      // Four corner blinkers in one phase; the first carries the amber pool over the car.
      const c = Math.cos(p.yaw),
        s = Math.sin(p.yaw),
        hx = (size.x * p.scale[0]) / 2 + 0.03,
        hz = ((size.z * p.scale[2]) / 2) * 0.82,
        y = size.y * p.scale[1] * 0.36,
        phase = rng.next() * 2;
      for (const [k, [lx, lz]] of [
        [hx, hz],
        [hx, -hz],
        [-hx, hz],
        [-hx, -hz],
      ].entries())
        put({
          kind: 'hazard',
          x: x + lx * c + lz * s,
          y,
          z: z - lx * s + lz * c,
          yaw: p.yaw,
          color: '#ffa21f',
          glow: 10,
          flicker: 0,
          strobe: true,
          seed: phase,
          ...(k ? {} : { pool: { color: '#ffa21f', intensity: 3.6, range: 4.8 } }),
        });
    } else if (x > 455 && roll < 0.6) fire(x, z, 1.2, true);
    // A flare between the wreck and the lane (drive-over safe, flat on the verge).
    for (let k = 0; k < 6; k++) {
      const ang = rng.next() * Math.PI * 2,
        r = Math.max(size.x, size.z) / 2 + 1.2 + rng.next() * 1.5,
        fx = x + Math.cos(ang) * r,
        fz = z + Math.sin(ang) * r;
      if (laneDistance([fx, fz]) < lane && free(fx, fz, 0.6)) {
        put({
          kind: 'flare',
          x: fx,
          y: 0.03,
          z: fz,
          yaw: rng.next() * 6.28,
          color: '#ff3a2a',
          glow: 7,
          flicker: 1,
          strobe: false,
          pool: { color: '#ff4a32', intensity: 3.4, range: 3.4 },
        });
        break;
      }
    }
  }
}
// 4) Farm fires (burning brush/bonfires) beside the farmsteads, well off the lanes.
function farmFires(c: Ctx): void {
  const { placements } = c;
  const { keyed, fire, free } = c;
  const houses = placements.filter(p => p.assetId.startsWith('bld.house-'));
  for (const h of houses) {
    const rng = keyed(`farm:${h.id}`);
    if (rng.next() > 0.6) continue;
    for (let k = 0; k < 12; k++) {
      const ang = rng.next() * Math.PI * 2,
        r = 11 + rng.next() * 8,
        x = h.position[0] + Math.cos(ang) * r,
        z = h.position[2] + Math.sin(ang) * r;
      if (laneDistance([x, z]) > 9 && free(x, z, 2.4)) {
        fire(x, z, 1.3 + rng.next() * 0.8);
        break;
      }
    }
  }
}
// 4b) Brush and debris fires along every route, 8-14 m off the lane: the countryside burns too, and their smoke columns
// drift across the frame (one every ~90 m of lane, alternating sides).
function brushFires(c: Ctx): void {
  const { keyed, fire, free, nearFork, road } = c;
  for (const route of crossing.routes) {
    const hw = route.width / 2;
    for (const [i, b] of route.points.slice(1).entries()) {
      const a = route.points[i],
        d = Math.hypot(b[0] - a[0], b[1] - a[1]),
        ux = (b[0] - a[0]) / d,
        uz = (b[1] - a[1]) / d;
      if (
        route.id !== 'road' &&
        road.points.some(q => q[0] === a[0] && q[1] === a[1]) &&
        road.points.some(q => q[0] === b[0] && q[1] === b[1])
      )
        continue;
      const stations = keyed(`brush:${route.id}:${i}`);
      for (let s = 30 + stations.next() * 40, n = 0; s < d - 20; s += 75 + stations.next() * 35, n++) {
        const rng = keyed(`brush:${route.id}:${i}:${n}`),
          side = rng.next() < 0.5 ? -1 : 1;
        for (let k = 0; k < 6; k++) {
          const o = hw + 8 + rng.next() * 6,
            t = s + (rng.next() - 0.5) * 10,
            x = a[0] + ux * t - uz * side * o,
            z = a[1] + uz * t + ux * side * o;
          if (!nearFork(x, z, 30) && x < 440 && laneDistance([x, z]) > 7.5 && free(x, z, 2.2)) {
            fire(x, z, 1.1 + rng.next() * 0.7);
            break;
          }
        }
      }
    }
  }
}
// 4b') l9-night-look (QA 13j: "an empty black void around the APC"): the follow camera frames only ~17 x 10 m at zoom 1 and
// ~26 x 15 m at 1.5 (radius 21.85 m, fov 25 deg), i.e. the lane and 3-6 m of verge, so the 4b fires are almost never in frame.
// Small burning debris on the near verge (1.4-2.6 m past the lane edge, one every ~19 m, alternating sides) puts a warm,
// flickering light with a smoke wisp in many frames. Small radius: the pool (radius x 4 <= 3.2 m) lights a patch of verge,
// the E31-AC16 route band stays the brightest ground (median over the frame). Render-only, drive-over safe (no collider).
function vergeDebris(c: Ctx): void {
  const { keyed, fires, free, nearFork, road, origin } = c;
  for (const route of crossing.routes) {
    const hw = route.width / 2;
    for (const [i, b] of route.points.slice(1).entries()) {
      const a = route.points[i],
        d = Math.hypot(b[0] - a[0], b[1] - a[1]),
        ux = (b[0] - a[0]) / d,
        uz = (b[1] - a[1]) / d;
      if (
        route.id !== 'road' &&
        road.points.some(q => q[0] === a[0] && q[1] === a[1]) &&
        road.points.some(q => q[0] === b[0] && q[1] === b[1])
      )
        continue;
      const stations = keyed(`verge:${route.id}:${i}`);
      for (let s = 6 + stations.next() * 12, n = 0; s < d - 6; s += 15 + stations.next() * 8, n++) {
        const rng = keyed(`verge:${route.id}:${i}:${n}`);
        for (let k = 0; k < 10; k++) {
          const side = (n + (k >= 5 ? 1 : 0)) % 2 ? -1 : 1,
            o = hw + 1.4 + rng.next() * 1.2,
            t = s + (rng.next() - 0.5) * 6,
            x = a[0] + ux * t - uz * side * o,
            z = a[1] + uz * t + ux * side * o;
          if (!nearFork(x, z, 14) && x < 500 && laneDistance([x, z]) > 1.2 && free(x, z, 1)) {
            fires.push({ x: x + origin[0], z: z + origin[1], radius: 0.55 + rng.next() * 0.25, car: false, life: true });
            break;
          }
        }
      }
    }
  }
}
// The active bridgehead and marked repair bay are readable safe-space
// fixtures, using the existing bounded field rather than extra shadow maps.
function safeSpaceLights(c: Ctx): void {
  const { put } = c;
  for (const x of [446, 466])
    for (const z of [-12, 12])
      put({
        kind: 'beacon',
        x,
        y: 6.8,
        z,
        yaw: 0,
        color: '#c9d6bd',
        glow: 4,
        flicker: 0,
        strobe: false,
        pool: { color: '#c9d6bd', intensity: 1.7, range: 16 },
      });
  put({
    kind: 'lantern',
    x: l9Course.repair.x,
    y: 2,
    z: l9Course.repair.z + 7,
    yaw: 0,
    color: '#ffd090',
    glow: 3,
    flicker: 0,
    strobe: false,
    pool: { color: '#ffd090', intensity: 1.8, range: 9 },
  });
}
// 4c) l9-night-look: the last stretch (barricades, crash deck, crawl to the city) had no light point at all. Road flares in the
// lane edge (as on the asphalt: they lift the route band, never the verge) mark the military stop line and the crawl, and
// burning debris on the near verge frames the deck; the kit's gully (x 506..526) stays dark for the crash cinematic.
function eastStretch(c: Ctx): void {
  const { keyed, put, fires, free, road, origin } = c;
  for (let x = 444, n = 0; x < 556; x += 9, n++) {
    if (x > 504 && x < 528) continue;
    const rng = keyed(`east:${n}`),
      side = n % 2 ? -1 : 1,
      fx = x + rng.next() * 4,
      fz = side * (road.width / 2 - 1.2 - rng.next() * 0.5);
    if (free(fx, fz, 0.8))
      put({
        kind: 'flare',
        x: fx,
        y: 0.03,
        z: fz,
        yaw: rng.next() * 6.28,
        color: '#ff3a2a',
        glow: 7,
        flicker: 1,
        strobe: false,
        pool: { color: '#ff4a32', intensity: 3.6, range: 3.6 },
      });
    if (n % 2 === 0)
      for (let k = 0; k < 6; k++) {
        const bx = x + (rng.next() - 0.5) * 8,
          bz = -side * (road.width / 2 + 1.4 + rng.next() * 1.2);
        if (laneDistance([bx, bz]) > 1.2 && free(bx, bz, 1)) {
          fires.push({ x: bx + origin[0], z: bz + origin[1], radius: 0.55 + rng.next() * 0.25, car: false, life: true });
          break;
        }
      }
  }
}
// 4d) The crash itself scatters burning wreckage over the far deck (x 531..553), beside the crawl line (crawl-start/fallback
// z +-3, crawl-end z 0) and never on it: |z| 4.2..5.4 m, a small flame every ~7 m, alternating sides.
function crashDeck(c: Ctx): void {
  const { keyed, fires, free, origin } = c;
  for (let x = 531, n = 0; x < 553; x += 7, n++) {
    const rng = keyed(`deck:${n}`),
      fx = x + rng.next() * 3,
      fz = (n % 2 ? -1 : 1) * (4.2 + rng.next() * 1.2);
    if (free(fx, fz, 0.6)) fires.push({ x: fx + origin[0], z: fz + origin[1], radius: 0.45 + rng.next() * 0.2, car: false, life: true });
  }
}
// 5) The next city burns: ground fires between the east-edge blocks, behind the gully.
function burningCity(c: Ctx): void {
  const { keyed, fire, free } = c;
  for (let k = 0; k < 40; k++) {
    const rng = keyed(`city:${k}`),
      x = 556 + rng.next() * 38,
      z = (rng.next() - 0.5) * 360,
      radius = 2.4 + rng.next() * 1.4;
    if (Math.abs(z) >= 14 && free(x, z, 1.8)) fire(x, z, radius);
  }
}
// 6) Red warning lamps on the crash approach barricades (the road ends ahead).
function barricadeLamps(c: Ctx): void {
  const { placements } = c;
  const { put } = c;
  for (const p of placements.filter(q => q.assetId === 'prop.barricade' && q.position[0] > 380))
    put({
      kind: 'beacon',
      x: p.position[0],
      y: 1.86,
      z: p.position[2],
      yaw: p.yaw,
      color: '#ff2a1a',
      glow: 8,
      flicker: 0,
      strobe: true,
      pool: { color: 'light_siren_red', intensity: 3, range: 3 },
    });
}
// 7) Radio masts (dress.py: stretched utility poles, scale y > 2): an aviation blinker on top and one at mid height.
function radioMasts(c: Ctx): void {
  const { placements } = c;
  const { put } = c;
  for (const p of placements.filter(q => q.assetId === 'prop.utility-pole' && q.scale[1] > 2)) {
    const h = (dims.get(p.assetId)?.y ?? 7) * p.scale[1];
    put({ kind: 'beacon', x: p.position[0], y: h + 0.2, z: p.position[2], yaw: 0, color: '#ff1e12', glow: 12, flicker: 0, strobe: true });
    put({
      kind: 'beacon',
      x: p.position[0],
      y: h * 0.52,
      z: p.position[2],
      yaw: 0,
      color: '#ff1e12',
      glow: 9,
      flicker: 0,
      strobe: true,
      pool: { color: 'light_siren_red', intensity: 2.6, range: 5 },
    });
  }
}

/** D-CROSSING: the crossing's lamps, flares and fires from its live placements. */
export const crossingArt: DistrictArt = {
  accents: (_world, d) =>
    crossingAccents(
      d.decay.placements.filter(p => !d.decay.removed.includes(p.id)),
      d.origin as P2,
    ),
  // The collapsed-road gully (floor 5.5 m down) stays open in the backdrop.
  backdropHole: [508, 524, -90, 90],
};
