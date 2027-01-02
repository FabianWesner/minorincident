/**
 * Level 2 "The Failed Rescue" tuning table (specs/epic-20-level-2-the-failed-rescue.md, section 5). Data only.
 * Coordinates are world metres on D-GROVE (origin at the map centre, X east, Z south); L2 reuses L1's town at midday
 * (orchestrator default, see the E20 report: the 56 m district slabs cannot be joined to the 170 x 110 m D-GROVE).
 * Times in seconds, speeds in m/s. Starting tuning; every number is read by the L2 controller, bots and tests.
 */
import type { HidingPlaces } from '../../sim/outbreak/hiders';
import { seatSpecs } from '../../sim/district/seats';
import { canonicalScale } from '../../content/districts/canonicalScale';
import { civicAllies } from '../../data/allyRoster';
import { dCos, dSin, dHypot, dAtan2, dLog, dExp } from '../../core/deterministicMath';

type P = readonly [number, number];
/** L2's market shifts west to keep the rebuilt checkout's current collider clear of the east-side ambush approach. */
const l2MarketShiftX = -0.7;
/** Behaviour of a trapped person at the glass (see `l2.rescue.atGlass`). */
export type GlassRole = 'bang' | 'press' | 'plead' | 'look' | 'cower' | 'hug';
export const l2WeaponPickup = 'weapon.fire-axe' as const;
export const l2 = {
  marketShiftX: l2MarketShiftX,
  /** Beat 1-2: seeded calm, then the dispatch alarm independently of the optional fire axe. */
  calm: {
    alarmS: [20, 30] as P,
    crewRunMs: 4.2,
    civiliansOnBenches: 4,
    /** The neighbour resting on the first bench is Mrs. Alvarez. */
    benchLook: { bench: 1, asset: 'npc.mrs-alvarez' },
  },
  /** Beat 3: drive from the original station apron through Elm, Juniper west and Main Row. */
  ride: {
    cruiseMs: 9.2,
    cornerMs: 4.7,
    accelMs2: 2.6,
    brakeMs2: 4,
    yawRateDegS: 34,
    /** Planning deceleration for the authored speed envelope (below `brakeMs2`, so the jerk-limited driver follows it smoothly). */
    planBrakeMs2: 1.4,
    /** Longitudinal acceleration slew (m/s³), the final S-curve stop's jerk, and target tracking times (s: free road / obstacle braking). */
    jerkMs3: 2,
    stopJerkMs3: 1.8,
    speedResponseS: 1,
    obstacleResponseS: 0.2,
    dockResponseS: 0.05,
    /** Clothoid street connectors: 9 m centreline radius (10.7 m outer body sweep) and a 4 m curvature blend. */
    cornerRadiusM: 9,
    cornerBlendM: 4,
    boardInteractS: 0.6,
    /** The ride is a film scene of about 10 s (PO 2026-12-31): it opens on the engine at speed on Juniper, this far along the route. */
    filmedFromM: 58,
    /** People who run away from the market as the engine passes them: where they are when it opens, where they run to, and how fast. */
    runners: { from: [[-33.6, -18], [-32.7, -20.2], [-33.4, -24.5]] as readonly P[], toZ: 16, ms: 4.3 },
  },
  /** Beat 4-5: arrival, doors, release and the ambush reveal. */
  rescue: {
    /** Nobody comes into being nearer to her than this, metres: street population, its corners on her way, the ambush. */
    emergence: { exclusionM: 25, routeEdgeExclusionM: 18, ambushClearM: 12 },
    forceDoorsS: 4,
    /** The shout "Stand clear" (LevelTwoRescue SHOUTS): from then on nobody stands where the leaves swing. */
    standClearS: 3.1,
    trapped: 30,
    releaseOverS: 11,
    /** The two doorways: the door plane's centre, outward normal and half the clear width; the leaves stand 1.2 m out when open. */
    doorways: {
      front: { x: -51.35 + l2MarketShiftX, z: -42.2, nx: 1, nz: 0, half: 1.15 },
      loading: { x: -55.6 + l2MarketShiftX, z: -37.65, nx: 0, nz: 1, half: 1.15 },
    },
    /** Emergence points of the ambush (refuge doors 26-38 m from the front door, three directions >= 60 degrees apart). */
    // Numbers follow the D-GROVE door order (sorted by position); renumbered 2026-10-11 when the station returned (same three doors).
    ambushDoors: [
      ['refuge-door-1', 8],
      ['refuge-door-17', 8],
      ['refuge-door-9', 8],
    ] as readonly (readonly [string, number])[],
    /** Round which corner the people of each street are when the doors open: Cedar, Juniper, the lane between the houses opposite the market. */
    ambushCorner: { 'refuge-door-1': [-62, -18], 'refuge-door-17': [-33, -41], 'refuge-door-9': [-33, -18] } as Record<string, P>,
    /** So much longer (s) is the way from that corner than from the street's first house: they set out earlier by as much, at the soonest with the doors. */
    ambushLeadS: { 'refuge-door-1': 0, 'refuge-door-17': 2, 'refuge-door-9': 3 } as Record<string, number>,
    /** Where each ambush street runs: the loading door, the forecourt, Main Row in front of the market. */
    ambushRush: { 'refuge-door-1': [-46, -33], 'refuge-door-17': [-43, -35], 'refuge-door-9': [-46, -35] } as Record<string, P>,
    /** Fleeing people run for the north and east town edges (the nearby houses are locked); the south stays the courier's way out. */
    refuges: ['edge-in-3', 'edge-in-4'] as readonly string[],
    /**
     * Trapped people visible behind the glass before the release (x, z, yaw, behaviour): east glass (front doors at z -42.2) and
     * south glass (loading door at x -55.6). PO 10-08 "the humans are just standing there": every one panics on its own loop —
     * banging, pressing on the glass (stand-off from the glass >= the pose's hand reach + margin, so no hand passes the pane;
     * `tests/unit/data/l2-glass.test.ts`),  waving both arms, looking back into the shop, crouched crying, holding a child.
     */
    atGlass: (
      [
        [-52.4, -42.95, 0, 'bang'],
        [-52.4, -41.45, 0, 'bang'],
        [-52.4, -44.6, 0, 'press'],
        [-52.3, -39.9, 0, 'plead'],
        [-52.3, -46.0, 0, 'plead'],
        [-52.85, -42.2, 0, 'look'],
        [-53.05, -43.85, 0, 'hug'],
        [-52.5, -43.8, 0, 'cower'],
        [-52.95, -40.6, 0, 'cower'],
        [-55.05, -39.1, -Math.PI / 2, 'bang'],
        [-56.35, -39.1, -Math.PI / 2, 'press'],
        [-57.75, -38.95, -Math.PI / 2, 'plead'],
        [-53.65, -39.0, -Math.PI / 2, 'look'],
        [-56.0, -40.0, -Math.PI / 2, 'cower'],
        [-58.7, -39.7, -Math.PI / 2, 'hug'],
        [-58.7, -39.05, -Math.PI / 2, 'cower'],
        // The full trapped population is present in the glass scene, including
        // the rear rows; low uses the first20 identities, high all30.
        [-53.45, -45.2, 0, 'plead'],
        [-53.45, -42.8, 0, 'bang'],
        [-53.45, -41.3, 0, 'press'],
        [-53.45, -39.8, 0, 'plead'],
        [-54.2, -44.2, 0, 'cower'],
        [-54.2, -45.5, 0, 'plead'],
        [-54.35, -42.2, 0, 'press'],
        [-54.5, -40.6, -Math.PI / 2, 'plead'],
        [-55.4, -41.6, -Math.PI / 2, 'bang'],
        [-56.6, -41.25, -Math.PI / 2, 'press'],
        [-57.8, -41.2, -Math.PI / 2, 'plead'],
        [-59.0, -41.2, -Math.PI / 2, 'bang'],
        [-57.25, -42.6, -Math.PI / 2, 'cower'],
        [-58.7, -42.6, -Math.PI / 2, 'plead'],
      ] as const
    ).map(([x, z, yaw, role]) => [x + l2MarketShiftX, z, yaw, role] as const),
    /** The crew's places at the doors: three at the chained front doors, three at the loading door; one directs the people. */
    crewDoors: (
      [
        [-50.55, -43.05, 'pry'],
        [-48.6, -42.2, 'direct'],
        [-50.55, -41.35, 'pry'],
        [-57.0, -36.85, 'pry'],
        [-55.6, -36.6, 'pry'],
        [-54.2, -36.85, 'pry'],
      ] as const
    ).map(([x, z, action]) => [x + l2MarketShiftX, z, action] as const),
    crewRunMs: 4.2,
    /**
     * Doors open: the people burst out running (a fan away from each door), look back at the shop, then flee for the police
     * checkpoint at the bridge (the courier's destination) along one of three street routes (PO 10-08: they never vanish;
     * they meet the outbreak on the way). Late arrivals wait in front of the closed gate.
     */
    burstM: [6, 11] as P,
    burstSpreadDeg: 75,
    tripEvery: 7,
    lookBackS: [0.6, 1.4] as P,
    fleeRoutes: [
      [
        [-30.6, -31],
        [-30.6, 0],
        [-30.6, 30.2],
        [10, 30.2],
        [50, 30.4],
        [70, 30.2],
      ],
      [
        [-12, -31],
        [20, -31],
        [49.8, -30.5],
        [50, -2],
        [50.6, 12],
        [50.2, 30.2],
        [70, 30.2],
      ],
      [
        [-62, -31],
        [-64, -26],
        [-64, 2],
        [-64, 29.5],
        [-31, 30],
        [10, 30.2],
        [50, 30.4],
        [70, 30.2],
      ],
    ] as readonly (readonly P[])[],
    /** Safe spots behind the police line (x, z) and in front of the closed gate. */
    havenBehind: { x: [84.6, 88.4] as P, z: [26.4, 33.8] as P },
    havenGate: { x: 73.6, z: [26.2, 34.2] as P },
    /**
     * Danger before the ambush (no omniscience: sounds and far figures only, nothing targets the courier). Seconds after the
     * crew reaches the doors. Lurkers: pedestrians with the turned look who come round the corner at a far street end, the first of the
     * ambush once the doors open.
     */
    danger: {
      screams: [
        [0.5, -80, -14],
        [2.7, -20, -54],
      ] as readonly (readonly [number, number, number])[],
      carAlarm: { atS: 1.4, x: -61.6, z: -22, beeps: 5, everyS: 0.85 },
      snarl: { atS: 3.3, x: -72, z: -30 },
      lurkers: [
        [0.8, -62, -18, -70, -29],
        [1.3, -61, -16.5, -72, -27.5],
        [2.2, -30.6, -56, -24, -56],
      ] as readonly (readonly [number, number, number, number, number])[],
      smoke: [-66, -54] as P,
    },
    radioAfterS: 45,
    radioAwayM: 25,
  },
  /** Section 5.2: allied fighters v1. */
  allies: civicAllies,
  /** Section 5.5: the street escape. */
  escape: {
    /** PO 10-23 / Q-168: six solitary figures along the ordinary market → Juniper → Elm walk.
     * Split the former pairs between roadside corners: high retains six infected, low gains two singles.
     * Prepared on break-away, before the courier can see these street corners; the bridge cluster remains separate. */
    scattered: [
      [-34, -14, 1],
      [-34, 2, 1],
      [-27.2, 19, 1],
      [-13, 26.5, 1],
      [6, 26.5, 1],
      [25, 26.5, 1],
    ] as readonly (readonly [number, number, number])[],
    /**
     * Group homes of the wandering infected (x, z, size); spawned at emergence doors when the escape starts.
     * g-l2-bridge-margin (L2-12): the two Maple groups (-64, 8/25) stood in the 6 m street the courier breaks away
     * through, so the market pursuers caught up while she was pinned between them (attack rate 13–50/min from 0.2 m
     * nudges of the corgi). Maple now carries the pursuit alone; one group moves to the side path on the north edge
     * (20, 48), met later and on its own, the other to the cross street between Juniper and Larch (10, -17), seen from
     * Main Row. Still three groups of four plus the Elm cluster (L2-11).
     */
    groups: [
      [10, -17, 4],
      [20, 48, 4],
      [4, 48, 1],
      [48, 48, 1],
      [40, -31, 4],
    ] as readonly (readonly [number, number, number])[],
    /** The central junctions remain open for breaking away. */
    /** People still out on the streets (from the alarm on), kept away from the bridge cluster. */
    /** Residents who did not make it to the bridge: near the single figures of `scattered`, on both ways east. */
    hiding: {
      most: 3,
      places: [
        { at: [-34, 31], who: ['bold', 'sociable', 'timid'] },
        { at: [-7.5, 47.4], who: ['bold', 'sociable'] },
        { at: [-24, 47.4], who: ['sociable', 'timid'] },
        { at: [10, 48], who: ['bold', 'sociable'] },
        { at: [26, 48], who: ['bold', 'sociable'] },
        { at: [42, 48], who: ['bold', 'sociable'] },
      ],
    } as HidingPlaces,
    leashM: 6,
    streetLookS: 15,
    civilians: [
      [-30, 0],
      [-45, 30],
      [5, -31],
      [-80, -20],
      [-64, -22],
      [14, 15],
      [-20, -15],
      [40, -20],
      [0, 20],
      [20, -14],
    ] as readonly P[],
    cap: 60,
  },
  /** Section 5.5: the dense cluster on the Elm Street approach to the bridge and its two openings. */
  /** Home at the Elm/Larch junction: far enough (> 16 m) from the people behind the line that they never see them. */
  cluster: { home: [48, 30] as P, count: 13, triggerM: 30 },
  /** Section 5.6: the police bridge checkpoint at the east end of Elm Street. */
  /** Officers hold fire until the evacuee is this close to the gate (they do not clear the approach from the line). */
  checkpoint: {
    gateX: 76,
    gateZ: [24.6, 35.6] as P,
    /** From the shut gate to the end of the level: the time of the closing film (views/bridgeFilm.ts), watched or skipped. */
    holdS: 6,
    officers: 4,
    civilians: 8,
    shootM: 15,
    coverM: 20,
    /** PO 2026-10-08: the officers visibly fire (allied fighters v2 handguns: seeded hit chance, muzzle flash, tracer); hits knock
     * infected down per the recover rule, only the closed gate stops them. Shots are loud events (E21 gunfire rule). */
    gun: { damage: 20, shotS: 0.6, rangeM: 22, nearM: 12, hitNear: 0.7, hitFar: 0.3 },
    lineM: 10,
    gunfireM: 20,
    gunfireHoldS: 6,
    gunfireGapS: 0.5,
    /** Arrival draws the approach horde to the fixed police line, with the riverside bypass still open. */
    hordeTriggerM: 22,
    hordeRushS: 18,
  },
  /**
   * PO 10-09 (as l3.mercy): the escape and cluster checkpoints wait for a calm moment (nothing alive within `calmM`, health >= `calmHealth`).
   * From the `fromDeaths`-th respawn at the same checkpoint on, each respawn releases `stepFrac` (max `maxFrac`) of the infected within `nearM` of the courier.
   */
  mercy: { calmM: 10, calmHealth: 0.7, fromDeaths: 2, stepFrac: 0.25, maxFrac: 0.75, nearM: 45 },
  /** Section 4: checkpoints. */
  checkpoints: ['axe', 'doors', 'escape', 'cluster'] as const,
} as const;

/**
 * Fire Station 3, where L1 ends and L2 starts: the D-GROVE placement frame (position, yaw; a unit test keeps it equal to the
 * layout). Original south-west corner restored 2026-10-11 (PO). Station-local metres: x points out of the
 * bays, z along the facade (the right bay with the L1 trigger at z -1.23); the interior is x -4.5..1.5, the apron 1.5..5.85.
 */
export const l2Station = { x: -77.0, z: 42.5, yaw: 0 } as const;
/** Station-local (x out of the bays, z along the facade) to world, same rotation as the layout placements. */
export const stationPoint = (lx: number, lz: number): P => [
  l2Station.x + lx * dCos(l2Station.yaw) + lz * dSin(l2Station.yaw),
  l2Station.z - lx * dSin(l2Station.yaw) + lz * dCos(l2Station.yaw),
];
/** The engine waits east of the station apron, nose north toward Elm Street. */
const truck = { x: -68.8, z: 36.7, yaw: Math.PI / 2 } as const;
/** Truck-local (x forward, z to the right of the cab: east while the nose points north) to world. */
const truckPoint = (lx: number, lz: number): P => [
  truck.x + dCos(truck.yaw) * lx + dSin(truck.yaw) * lz,
  truck.z - dSin(truck.yaw) * lx + dCos(truck.yaw) * lz,
];
export const l2Truck = truck;

/** The courier stands 1.3 m out from the rack board (facade at x 1.5), clear of the apron bollard row (x ~2.15) that hid the ring from the game camera (PO 10-12). */
export const axeStandX = 2.85;
/** The axe ring stands on the station's raised apron (slab top at 0.4 m): mission anchor and view marker share it. */
export const stationApronY = 0.4;
/** Named world points authored into the L2 layout copy (resolved through the ordinary mission anchor lookup). */
/** Seat offsets on the apron benches at their canonical size (seats.ts hipX; seats a quarter bench length either side of centre). */
const benchScale = canonicalScale('prop.bench'),
  benchHipX = seatSpecs['prop.bench'].hipX * benchScale,
  benchSeatZ = 0.25 * 1.9 * benchScale;
export const l2Anchors: Record<string, P> = {
  ...Object.fromEntries(l2.escape.scattered.map(([x, z], i) => [`l2-route-edge-${i + 1}`, [x, z] as P])),
  ...Object.fromEntries(l2.escape.groups.map(([x, z], i) => [`l2-street-edge-${i + 1}`, [x, z] as P])),
  // On the apron in front of the left bay, clear of the centre pier and its bollards. x 4.6 (was 3.8): the parked engine in that bay is
  // full size since the one-size-per-type pass (PO 12-17) and its nose reaches x 3.25 out of the 6 m bay.
  'l2-start': stationPoint(4.6, 2.7),
  // Stand-to-interact point of the axe rack on the solid wall left of the left bay (z 5.0), 1.05 m out from the facade (see L2Props); the old spot hung on the centre pier in the bay opening.
  'l2-axe-rack': stationPoint(axeStandX, 5.0),
  'l2-truck': [truck.x, truck.z],
  // Clear approach just beyond the truck's rear flank. The station-side gap
  // between the cab and bay wall trapped the courier before she reached the old ring.
  'l2-board': truckPoint(-4.4, -1.8),
  // Two benches on the apron (never inside the bay, PO 10-12), two seats each: bench x + the seat anchor's hipX, bench z -/+ a
  // quarter of the bench (the canonical bench is 1.33 m long, PO 12-17; the old ±0.5 m put a sitter at its very end).
  'l2-bench-1': stationPoint(3.0 + benchHipX, -1.9 + benchSeatZ),
  'l2-bench-2': stationPoint(3.0 + benchHipX, -1.9 - benchSeatZ),
  'l2-bench-3': stationPoint(3.0 + benchHipX, -4.4 + benchSeatZ),
  'l2-bench-4': stationPoint(3.0 + benchHipX, -4.4 - benchSeatZ),
  'l2-crew-1': stationPoint(6.0, 3.1),
  'l2-crew-2': stationPoint(3.0, 0.9),
  'l2-crew-3': stationPoint(2.4, -0.1),
  'l2-crew-4': stationPoint(3.4, -0.5),
  'l2-crew-5': truckPoint(-4.5, 3.6),
  'l2-crew-6': stationPoint(5.4, -2.6),
  'l2-truck-stop': [-43.0, -32.0],
  'l2-market': [-56.3, -42.2],
  'l2-door-front': [-51.4, -42.2],
  'l2-door-loading': [-56.3, -37.3],
  'l2-forecourt': [-46.5, -38.0],
  /** Where the doors objective leads the courier: close enough that the game camera frames the people behind the glass. */
  'l2-watch': [-48.2, -40.0],
  'l2-gate': [76, 30],
  'l2-gate-inside': [79.5, 30],
  'l2-cluster': [48, 30],
  'l2-cluster-alarm': [48.6, 12.4],
  'l2-side-gate': [81.5, 35.8],
  'photo-l2-station-calm': stationPoint(4.5, 2.0),
  'photo-l2-alarm': stationPoint(4.5, 0.5),
  'photo-l2-truck-ride': [-30, 0],
  'photo-l2-doors-open': [-50, -40],
  'photo-l2-collapse': [-48, -36],
  'photo-l2-streets-w1': [-37.8, -35.0],
  'photo-l2-cluster': [49, 29],
  'photo-l2-bridge-checkpoint': [78, 30],
};
/** What the crew look at while they wait (gear, the truck), and the alarm beacons above the two bays (x, z). */
export const l2StationLooks: readonly P[] = [
  stationPoint(6.4, 5.1),
  stationPoint(4.6, 5.1),
  stationPoint(3.4, -0.5),
  stationPoint(2.4, -0.1),
  [truck.x, truck.z],
  [truck.x, truck.z],
];
export const l2Beacons: readonly P[] = [stationPoint(1.7, -3.1), stationPoint(1.7, 1.7)];
/** Right lane centres: east on Elm z=31.25, north on Juniper x=-28.75, west on Main Row z=-32.0.
 * Street corners are clothoid-blended 90° turns (9 m centreline / 10.7 m outer body radius, 4 m curvature ramps) and the station apron
 * eases out of its 6.2 m arc into Elm with a continuous-curvature correction, so curvature and steering never jump.
 * All headings follow the path tangent. */
export type TruckPathPoint = {
  x: number;
  z: number;
  yaw: number;
  curvature: number;
  s: number;
  limit: number;
  section: 'apron' | 'elm' | 'juniper' | 'row' | 'junction';
};
function truckPath(): TruckPathPoint[] {
  const path: TruckPathPoint[] = [];
  const add = (x: number, z: number, yaw: number, curvature: number, section: TruckPathPoint['section']) => {
    const prev = path.at(-1),
      s = prev ? prev.s + dHypot(x - prev.x, z - prev.z) : 0;
    path.push({ x, z, yaw, curvature, s, limit: 0, section });
  };
  /** Integrate a curvature profile from the current endpoint (midpoint rule, deterministic). */
  const curve = (length: number, curvatureAt: (s: number) => number, section: TruckPathPoint['section'], steps?: number) => {
    const prev = path.at(-1)!,
      n = steps ?? Math.max(1, Math.ceil(length / 0.05)),
      h = length / n;
    let { x, z, yaw } = prev;
    for (let i = 0; i < n; i++) {
      const s = i * h,
        k = curvatureAt(s + h / 2),
        mid = yaw + (k * h) / 2;
      x += dCos(mid) * h;
      z -= dSin(mid) * h;
      yaw += k * h;
      const t = (i + 1) * h;
      add(x, z, yaw, curvatureAt(Math.min(length, t)), section);
    }
  };
  /** Straight connector from the current endpoint to an authored lane target. */
  const lineTo = (x: number, z: number, section: TruckPathPoint['section']) => {
    const prev = path.at(-1)!,
      dx = x - prev.x,
      dz = z - prev.z,
      d = dHypot(dx, dz),
      n = Math.max(1, Math.ceil(d / 0.1)),
      yaw = -dAtan2(dz, dx);
    for (let i = 1; i <= n; i++) add(prev.x + (dx * i) / n, prev.z + (dz * i) / n, yaw, 0, section);
  };
  const cornerR = l2.ride.cornerRadiusM,
    cornerLc = l2.ride.cornerBlendM,
    cornerTotal = (cornerR * Math.PI) / 2 + cornerLc,
    cornerArc = cornerR * (Math.PI / 2) - cornerLc,
    cornerK = (s: number) =>
      s < cornerLc ? s / (cornerR * cornerLc) : s < cornerLc + cornerArc ? 1 / cornerR : Math.max(0, (cornerTotal - s) / (cornerR * cornerLc));
  // Dry-run a corner from the origin heading east to place its start on the approach lane.
  let cornerEnd = { x: 0, z: 0 };
  {
    const n = Math.max(1, Math.ceil(cornerTotal / 0.05)),
      h = cornerTotal / n;
    let x = 0,
      z = 0,
      yaw = 0;
    for (let i = 0; i < n; i++) {
      const k = cornerK(i * h + h / 2),
        mid = yaw + (k * h) / 2;
      x += dCos(mid) * h;
      z -= dSin(mid) * h;
      yaw += k * h;
    }
    cornerEnd = { x, z };
  }

  // Station apron: the engine's 6.2 m arc (starts at the authored truck pose) then a curvature-matched S correction
  // that settles into Elm's right lane with zero curvature (previous path jumped from -1/6.2 to 0 at this join).
  const apronR = 6.2,
    apronK = 1 / apronR;
  {
    const n = Math.ceil(((Math.PI / 2) * apronR) / 0.05),
      cx = -62.6,
      cz = 36.7;
    for (let i = 0; i <= n; i++) {
      const a = Math.PI + ((Math.PI / 2) * i) / n,
        x = +(cx + dCos(a) * apronR).toFixed(10),
        z = +(cz + dSin(a) * apronR).toFixed(10);
      add(x, z, -dAtan2(dCos(a), -dSin(a)), -apronK, 'apron');
    }
    // Curvature ramps from -1/6.2 to +0.0921 over 4 m, then back to 0 while shifting 0.75 m south to Elm's lane centre.
    const a = 4,
      b = 3.006962481551379,
      p = (apronK * a) / (a + b);
    curve(
      a + b,
      s => (s < a ? -apronK + ((p + apronK) * s) / a : p * (1 - (s - a) / b)),
      'apron',
      140,
    );
  }

  // First junction: Elm east -> Juniper north (left 90°, clothoid entry/circular/exit).
  lineTo(-28.75 - cornerEnd.x, 31.25, 'elm');
  curve(cornerTotal, cornerK, 'junction');
  // Second junction: Juniper north -> Main Row west (left 90°).
  lineTo(-28.75, -32.0 + cornerEnd.x, 'juniper');
  curve(cornerTotal, cornerK, 'junction');
  lineTo(-43, -32.0, 'row');

  // Smooth curvature-based speed cap, then a backward braking envelope at `planBrakeMs2` (below the driver's 4 m/s²
  // limit so the jerk-limited controller keeps margin) to the stop at the market.
  const lateralPlan = (l2.ride.cornerMs * l2.ride.cornerMs) / cornerR;
  for (const p of path) {
    const k = Math.abs(p.curvature);
    p.limit =
      k > 1e-6
        ? Math.min(
            l2.ride.cruiseMs,
            Math.sqrt(lateralPlan / k),
            ((l2.ride.yawRateDegS * Math.PI) / 180 / k) * 0.95,
          )
        : l2.ride.cruiseMs;
  }
  // Backward braking envelope for curvature caps (the terminal S-curve in L2TruckDrive owns the stop at the market).
  for (let i = path.length - 2; i >= 0; i--)
    path[i].limit = Math.min(path[i].limit, Math.sqrt(path[i + 1].limit ** 2 + 2 * l2.ride.planBrakeMs2 * (path[i + 1].s - path[i].s)));
  return path;
}
export const l2TruckPath: readonly TruckPathPoint[] = truckPath();
/** Sampled drivable polyline, used by layout clearance and spawn keep-out checks. */
export const l2TruckRoute: readonly P[] = l2TruckPath.map(p => [p.x, p.z]);

/** Frame the first ambush approach during forcing/reveal, retaining the player's zoom for the return.
 * Returns the eased View.zoomFloor: the rescue view is at least the default widest player view (zoom 1.5, 28.5 m) and
 * never wider (vqa-1: zoom 0.5 doubled to 57 m through the encounterScale zoom neutralization, then snapped 6x back in
 * ~2 s as the ambush arrived). The floor eases in log space with a speed cap, both out and back, so a 3x change at zoom
 * 0.5 takes ~1.6 s and never jumps; 0 means off. */
export const l2RescueZoom = 1.5;
export function l2RescueView(
  world: { tick: number; systems: { missions?: { state: { l2?: { phase: string; seated?: boolean; doorsOpenAt: number } | null } } | null } },
  zoom: number,
  floor: number,
  seconds: number,
): number {
  const state = world.systems.missions?.state.l2;
  // At close zoom the cab is above the frame by the time she reaches its step.
  // Begin opening out as soon as the player commits to boarding, before the ride film.
  const reveal = state && (
    (state.phase === 'alarm' && state.seated) ||
    state.phase === 'arrived' ||
    state.phase === 'doors' ||
    (state.doorsOpenAt > 0 && world.tick - state.doorsOpenAt <= 60)
  );
  const current = Math.max(zoom, floor),
    target = reveal ? Math.max(zoom, l2RescueZoom) : zoom;
  if (!reveal && current <= zoom * 1.001) return 0;
  const delta = dLog(target / current),
    step = Math.sign(delta) * Math.min(Math.abs(delta) * (1 - dExp(-3 * seconds)), 0.75 * seconds);
  return current * dExp(step);
}

/** The station apron, market doors, checkpoint and truck route stay clear of carried displacement. */
export const l2ScriptClearance = {
  marginM: 3,
  boxes: [
    [l2Station.x - 9, l2Station.z - 7, l2Station.x + 9, l2Station.z + 7],
    [-60, -47, -42, -33],
    [68, 20, 90, 40],
  ],
  routes: [l2TruckRoute],
} as const;
