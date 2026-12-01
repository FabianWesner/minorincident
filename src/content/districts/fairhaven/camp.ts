/**
 * Fairhaven as the army camp of L4 left it: the convoy column and its route through the city, the sandbag line, the gun nests, the
 * parked cars, the fuel truck, the tank lane and the static camp dressing. L4 builds its war on these facts; L5 (the same streets hours
 * later, the W5 twin) and L7 (built on the L5 aftermath) place their wrecks and remains from the same numbers, so no level package
 * reads another. World metres on D-FAIR (origin at the map centre, X east, Z south).
 */
import { dAtan2, dAngleDelta, dSin, dCos, dHypot } from '../../../core/deterministicMath';

type P = readonly [number, number];

/** Beat 1: the five-vehicle convoy (head first), kinematic along the Lakeshore - Church Road - Harbor - Plaza Way route. */
export const l4ConvoyColumn = {
  speedMs: 13.5,
  accelMs2: 3.6,
  brakeMs2: 4.5,
  lateralMs2: 13,
  gapM: 3,
  leftRadiusM: 7,
  rightRadiusM: 3.6,
  laneM: 1.75,
  laneNsM: 1.25,
  /**
   * `len` is the hull length (manifest), `player` the bus the courier rides in: the first bus of the column (PO 10-13: "Let the user exit
   * the 1st bus which is ON the military area"), which parks along the perimeter beside the quartermaster; the second parks beyond the south line.
   */
  vehicles: [
    { id: 'apc', asset: 'veh.military-apc', len: 5.69, wid: 2.95 },
    { id: 'truck-1', asset: 'veh.military-truck', len: 6.93, wid: 2.9 },
    { id: 'bus-2', asset: 'veh.evac-bus', len: 9.36, wid: 2.96, player: true },
    { id: 'truck-2', asset: 'veh.military-truck', len: 6.93, wid: 2.9 },
    { id: 'bus-1', asset: 'veh.evac-bus', len: 9.36, wid: 2.96 },
  ] as readonly { id: string; asset: string; len: number; wid: number; player?: boolean }[],
  /** The ride must take 20-35 s for the courier's bus (E22-AC04). */
  rideS: [20, 35] as P,
  /** Control returns this long after the bus stops (<= 0.5 s, AC04). */
  controlS: 0.3,
} as const;

/** Where the convoy route ends (the head of the parked column). */
export const l4Convoy = { endX: -11, endZ: -20.85 } as const;

/** The tank's lane from the army gate to its stop outside the military wall. */
export const l4TankPath = [
  [-70, 47],
  [-26, 47],
  [-20, 41],
  [-20, 27.5],
] as readonly P[];

/** Fuel truck north of the plaza: the tank shell sets it off at the line break (mega chain). */
export const l4FuelTruck = { x: 15.3, z: -40, yaw: Math.PI / 2, blast: 'explosion.fuel-truck' } as const;

/** Kessler's cellar door faces outward along this yaw. */
export const l4CellarOutwardYaw = -Math.PI / 2;

/** The wider blast wreck turns and settles west of the intact truck, clear of the frontage. */
export const l4FuelCrater = { x: l4FuelTruck.x - 0.8, z: l4FuelTruck.z, yaw: -Math.PI / 2 };

/** Named world points authored into the L4 layout copy (resolved through the ordinary mission anchor lookup). */
export const l4Anchors: Record<string, P> = {
  'l4-start': [-84, 47.9],
  'l4-quartermaster': [-23.2, 0.6],
  'l4-qm-npc': [-26.6, 0.6],
  'l4-registration': [-26, -8],
  'l4-plaza': [-17, 3],
  'l4-cellar-door': [0, 0], // replaced by the layout's kessler-cellar-door at load (see levelFourLayouts)
  'l4-brace': [0, 0], // replaced from the cellar placement
  'l4-fuel': [l4FuelTruck.x, l4FuelTruck.z],
  'l4-hmg-1': [-33.5, -6],
  'l4-hmg-2': [-14.6, 17.3],
  'l4-tank-stop': [-20, 27.5],
  'photo-l4-convoy-arrival': [-6, 3],
  'photo-l4-plaza-safe': [-20, 4],
  'photo-l4-harbor-street-safe': [-12, -38],
  'photo-l4-metro-entrance-safe': [57, -42],
  'photo-l4-first-turn': [-26, -4],
  'photo-l4-war-line': [-22, 4],
  'photo-l4-tank': [-18, 22],
  'photo-l4-collapse': [4, -6],
  'photo-l4-basement': [75, -4],
  'pair-plaza': [-17, 3],
  'pair-harbor-street': [-10, -39],
  'pair-metro-entrance': [57, -41],
  'pair-kessler-lane': [68, 28.6],
};

/** Sandbag runs of the line (centre, yaw degrees, count along the run): north, west and south, each with a 3 m gap in the middle. */
export const l4Line: readonly { x: number; z: number; yaw: number }[] = (() => {
  const out: { x: number; z: number; yaw: number }[] = [];
  const run = (x0: number, z0: number, x1: number, z1: number, yaw: number, gap: [number, number]) => {
    const len = dHypot(x1 - x0, z1 - z0),
      n = Math.round(len / 1.45);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n,
        d = t * len;
      if (d > gap[0] && d < gap[1]) continue;
      out.push({ x: x0 + (x1 - x0) * t, z: z0 + (z1 - z0) * t, yaw });
    }
  };
  run(-31, -14.4, -15, -14.4, 0, [7, 10]); // north run (long axis along x)
  run(-33.4, -12, -33.4, -9.2, 90, [99, 99]); // west run north of the church steps (long axis along z)
  run(-33.4, 3.4, -33.4, 15, 90, [4.5, 7.5]); // ...and south of them, with a 3 m gap
  run(-31, 17.8, -15, 17.8, 0, [7, 10]); // south run
  return out;
})();

export const l4Cars: readonly { at: P; yaw: number; def: string }[] = [
  { at: [-30, 43.3], yaw: 0, def: 'vehicle.sedan' },
  { at: [-6, 43.3], yaw: 0, def: 'vehicle.suv' },
  { at: [-38, -42.6], yaw: Math.PI, def: 'vehicle.pickup' },
  { at: [30, -42.6], yaw: Math.PI, def: 'vehicle.sedan' },
  { at: [15.8, 14], yaw: -Math.PI / 2, def: 'vehicle.suv' },
  { at: [-59.7, 20], yaw: -Math.PI / 2, def: 'vehicle.pickup' },
];

// ------------------------------------------------------------------------------------------------ the convoy route
export interface RoutePoint {
  x: number;
  z: number;
  yaw: number;
  s: number;
  /** Speed limit of the corner this point is on (Infinity on straights). */ limit: number;
}
/**
 * The convoy centre line (right-hand lanes), arc-length parametrised: Lakeshore eastbound from the gate, Church Road north,
 * Harbor Street east, Plaza Way south, west through the plaza gap, then north along x = `l4Convoy.endX`. The first corner is a wide left
 * turn, the others tight right turns that stay inside the intersections (their inside corners are building corners). Corner speeds follow
 * the lateral acceleration limit. Pure data (no sim): the controller, the Scene Lab and the tests share it.
 */
export function l4Route(): { pts: RoutePoint[]; length: number } {
  const c = l4ConvoyColumn,
    RL = c.leftRadiusM,
    RR = c.rightRadiusM,
    ew = c.laneM,
    ns = c.laneNsM;
  const zL = 46 + ew,
    xC = -58 + ns,
    zH = -40 + ew,
    xP = 14 - ns,
    zG = 5.7,
    xE = l4Convoy.endX;
  const pts: RoutePoint[] = [];
  let s = 0;
  const push = (x: number, z: number, limit = Infinity) => {
    const last = pts[pts.length - 1];
    if (last) {
      const d = dHypot(x - last.x, z - last.z);
      if (d < 1e-6) return;
      s += d;
      last.yaw = -dAtan2(z - last.z, x - last.x);
    }
    pts.push({ x, z, yaw: last ? last.yaw : 0, s, limit });
  };
  const line = (x0: number, z0: number, x1: number, z1: number) => {
    const n = Math.max(1, Math.round(dHypot(x1 - x0, z1 - z0) / 2));
    for (let i = 0; i <= n; i++) push(x0 + ((x1 - x0) * i) / n, z0 + ((z1 - z0) * i) / n);
  };
  const arc = (cx: number, cz: number, R: number, a0: number, a1: number) => {
    const n = 12,
      limit = Math.sqrt(c.lateralMs2 * R);
    for (let i = 1; i <= n; i++) {
      const a = a0 + ((a1 - a0) * i) / n;
      push(cx + dCos(a) * R, cz + dSin(a) * R, limit);
    }
  };
  const H = Math.PI / 2;
  line(-84, zL, xC - RL, zL);
  arc(xC - RL, zL - RL, RL, H, 0); // left turn: east -> north
  line(xC, zL - RL, xC, zH + RR);
  arc(xC + RR, zH + RR, RR, Math.PI, 3 * H); // right turn: north -> east
  line(xC + RR, zH, xP - RR, zH);
  arc(xP - RR, zH + RR, RR, -H, 0); // right turn: east -> south
  line(xP, zH + RR, xP, zG - RR);
  arc(xP - RR, zG - RR, RR, 0, H); // right turn: south -> west
  line(xP - RR, zG, xE + RR, zG);
  arc(xE + RR, zG - RR, RR, H, Math.PI); // right turn: west -> north
  line(xE, zG - RR, xE, l4Convoy.endZ);
  // The last yaw repeats the previous segment's.
  if (pts.length > 1) pts[pts.length - 1].yaw = pts[pts.length - 2].yaw;
  return { pts, length: s };
}
/** Pose on the route at arc length `s` (clamped). */
export function l4RoutePose(route: ReturnType<typeof l4Route>, s: number): { x: number; z: number; yaw: number; limit: number } {
  const pts = route.pts,
    at = Math.max(0, Math.min(route.length, s));
  let lo = 0,
    hi = pts.length - 1;
  while (hi - lo > 1) {
    const k = (lo + hi) >>> 1;
    if (pts[k].s < at) lo = k;
    else hi = k;
  }
  const a = pts[lo],
    b = pts[hi],
    f = (at - a.s) / (b.s - a.s || 1);
  const delta = dAngleDelta(a.yaw, b.yaw);
  return { x: a.x + (b.x - a.x) * f, z: a.z + (b.z - a.z) * f, yaw: a.yaw + delta * f, limit: Math.min(a.limit, b.limit) };
}
/**
 * Arc length of each convoy vehicle at the start (the tail inside the army gate) and when parked (head at the route end, the others
 * behind it, `gapM` apart). Base stations preserve the column spacing; `l4ConvoyPose` adds the rear truck's parking approach.
 */
export function l4ConvoyStations(length: number): { start: number[]; end: number[]; travel: number } {
  const v = l4ConvoyColumn.vehicles,
    end: number[] = [];
  let at = length;
  for (let i = 0; i < v.length; i++) {
    if (i) at -= v[i - 1].len / 2 + v[i].len / 2 + l4ConvoyColumn.gapM;
    end.push(at);
  }
  const tailStart = v[v.length - 1].len / 2 + 1,
    travel = end[v.length - 1] - tailStart;
  return { start: end.map(e => e - travel), end, travel };
}

// ------------------------------------------------------------------------------------------------ the camp dressing
/** Kinds of the W0 "clean, intact, alive" dressing and the army's orderly reception (E22 section 5.2); counted by the static AC05 test. */
export type L4DressingKind = 'reception' | 'sandbag' | 'nest' | 'light' | 'barrier' | 'parked' | 'water';
export interface L4Dressing {
  kind: L4DressingKind;
  assetId: string;
  x: number;
  z: number;
  yaw?: number;
  scale?: number;
  lit?: boolean;
}
const H = Math.PI / 2,
  PI = Math.PI;
const d = (kind: L4DressingKind, assetId: string, x: number, z: number, more: Partial<L4Dressing> = {}): L4Dressing => ({
  kind,
  assetId,
  x,
  z,
  ...more,
});

/** Static L4 dressing manifest (clean, intact: no wrecks, damage decals or corpses before the first turn). */
export const l4Dressing: readonly L4Dressing[] = [
  // ---------------------------------------------------------------- the army reception (registration, triage, quartermaster, water)
  d('reception', 'kit.reception-plaza', -26.0, -8.8, { yaw: 0 }),
  d('reception', 'prop.armory-table', -25.2, 0.6, { yaw: H }),
  // PO #41: the first tent stands flush against the west pallet run (it was a 0.7 m gap, exactly a courier wide), so the dead-end alley down to the light tower is gone and nobody can wedge in it.
  d('reception', 'prop.tent', -30.65, 12.6, { yaw: H }),
  d('reception', 'prop.tent', -26.8, 12.6, { yaw: H }),
  d('reception', 'prop.tent', -22.8, 12.6, { yaw: H }),
  d('water', 'prop.crates', -30.6, 3.4, { yaw: 0.2 }),
  d('water', 'prop.crates', -30.6, 4.7, { yaw: -0.1 }),
  d('water', 'prop.crates', -29.2, 3.6, { yaw: 0.1 }),
  d('water', 'prop.crates', -20.8, 3.4, { yaw: 0 }),
  // Leave a full navigation lane between the northern sandbags and the
  // reception tower's deployed feet, including its live physical hull.
  d('light', 'prop.light-tower', -31.2, 15.4, { yaw: 0 }),
  d('light', 'prop.light-tower', -18, -10.7, { yaw: PI }),
  // ---------------------------------------------------------------- the sandbag line (north, west and south runs; the east side is the convoy)
  ...l4Line.map(p => d('sandbag', 'prop.sandbag-pallet', p.x, p.z, { yaw: p.yaw === 0 ? 0 : H })),
  d('nest', 'prop.hmg-nest', l4Anchors['l4-hmg-1'][0], l4Anchors['l4-hmg-1'][1], { yaw: PI + 0.8 }),
  d('nest', 'prop.hmg-nest', l4Anchors['l4-hmg-2'][0], l4Anchors['l4-hmg-2'][1], { yaw: -0.6 }),
  // ---------------------------------------------------------------- the army gate (Lakeshore, west end): shoulder barriers, nests and light towers around an open 6 m lane
  ...([-78.5, -75.5, -72.5, -69.5] as const).flatMap(x => [
    d('barrier', 'prop.jersey-barrier', x, 42.1, { yaw: 0 }),
    d('barrier', 'prop.jersey-barrier', x, 50.9, { yaw: 0 }),
  ]),
  d('sandbag', 'prop.sandbag-pallet', -67.2, 40.8, { yaw: 0 }),
  d('sandbag', 'prop.sandbag-pallet', -65.8, 40.8, { yaw: 0 }),
  d('sandbag', 'prop.sandbag-pallet', -67.2, 52.3, { yaw: 0 }),
  d('sandbag', 'prop.sandbag-pallet', -65.8, 52.3, { yaw: 0 }),
  d('light', 'prop.light-tower', -73.2, 40.6, { yaw: 0 }),
  d('light', 'prop.light-tower', -73.2, 52.4, { yaw: PI }),
  // ---------------------------------------------------------------- army barriers at the street ends (a gap stays open): traffic is held by soldiers
  ...(
    [
      [-81.2, -43.4, H],
      [-81.2, -42.1, H],
      [-81.2, -36.6, H],
      [-81.2, -35.2, H],
    ] as const
  ).map(([x, z, yaw]) => d('barrier', 'prop.jersey-barrier', x, z, { yaw })),
  ...(
    [
      [81.2, -43.4, H],
      [81.2, -42.1, H],
      [81.2, -36.6, H],
      [81.2, -35.2, H],
      [81.2, 42.2, H],
      [81.2, 43.5, H],
      [81.2, 49.0, H],
      [81.2, 50.3, H],
    ] as const
  ).map(([x, z, yaw]) => d('barrier', 'prop.jersey-barrier', x, z, { yaw })),
  // Keep the relocated Harbor Street cellar doorway clear of the street-end pallet.
  d('sandbag', 'prop.sandbag-pallet', 79.4, -44.4, { yaw: H }),
  d('sandbag', 'prop.sandbag-pallet', -79.4, -36.8, { yaw: H }),
  // ---------------------------------------------------------------- Fairhaven's own cars, parked in the lanes the convoy does not use (traffic held by soldiers)
  // (the six that the war sets alight are real vehicles spawned by the controller: l4Cars)
  ...(
    [
      [-40, 43.3, 'veh.sedan-blue', 0],
      [24, 43.3, 'veh.sedan-white', 0.02],
      [44, 43.3, 'veh.sedan-green', 0],
      [-46, -42.6, 'veh.sedan-red', PI],
      [-8, -42.6, 'veh.suv-green', PI],
      [40, -42.6, 'veh.sedan-white', PI],
      [-59.7, -8, 'veh.sedan-green', H],
      [15.8, 30, 'veh.suv-dark', H],
      [51.8, -22, 'veh.sedan-white', H],
      [51.8, 5, 'veh.sedan-blue', -H],
    ] as const
  ).map(([x, z, assetId, yaw]) => d('parked', assetId, x, z, { yaw })),
  // Q-282: the church shades the west defense line. A reception floodlight
  // faces along the sacks so the covered run still reads as army cover.
  d('light', 'prop.light-tower', -22, 6.1, { yaw: PI }),
];
