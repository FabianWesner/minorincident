import { crossing } from '../../content/districts/crossing';
import type { Point } from '../../content/districts/types';

export const l9Population = {
  existingOutbreakCap: 200,
  authoredGroupCapMultiplier: 2,
} as const;

/**
 * L9 encounters. Mixed infected enter around the authored risk anchors and follow the APC's engine (`layouts/D-CROSSING/routes.json`),
 * so the road has 2 risk groups (plus roadside wanderers), the countryside 3 and the dry shortcut 6: the shortcut is shorter and has 3x the opportunities.
 * Every route also has an authored detour at least `avoidM` from each of its groups (infected sight is 14 m), so any
 * group can be driven around without contact. Groups are not a gate: ramming is optional and costs durability.
 */
export interface L9Group {
  id: string;
  route: string;
  at: Point;
  runners: number;
  alphas: number;
}
const perRoute: Record<string, { runners: number; alphaAt?: number[] }> = {
  road: { runners: 6 },
  countryside: { runners: 6 },
  'dry-shortcut': { runners: 8, alphaAt: [2, 5] },
};
// The authored risk anchors cover the middle/end of each drive, after the
// approach can already exceed the 60 s visibility target at ordinary speed.
// Move the first existing group along each route's opening leg; this keeps
// counts/detours intact and streams it well outside the starting camera.
const openingEncounters: Record<string, Point> = {
  road: [-300, -330],
  countryside: [-250, 240],
  'dry-shortcut': [-300, -22.5],
};
const riskGroups: readonly L9Group[] = crossing.routes.flatMap(r =>
  r.risks.map((at, i) => {
    const alphas = perRoute[r.id].alphaAt?.includes(i) ? 1 : 0;
    // The acceptance count includes Alphas. Preserve eight bodies in every
    // shortcut pack while replacing one runner in the two Alpha formations.
    const runners = r.id === 'dry-shortcut' ? 8 - alphas : perRoute[r.id].runners;
    return { id: `${r.id}-${i + 1}`, route: r.id, at: i === 0 ? (openingEncounters[r.id] ?? at) : at, runners, alphas };
  }),
);
// Fixed roadside wanderers fill the long asphalt interval between the two
// risk groups. They exist once, preserve their identities on revisits, and
// leave the authored detour open; driving contact remains optional.
// The gravel return leg slows at its bends; near-verge singles keep that
// final approach visible while remaining over 20 m from its detour trace.
export const l9Groups: readonly L9Group[] = [
  ...riskGroups,
  ...(
    [
      // Road singles cover the long diagonal entry and the straight asphalt
      // interval, keeping each moving camera window within the 60 s threat target.
      [-410, -132],
      [-170, -326],
      [10, -334],
      [125, -346],
      [410, -132],
      [-390, -198],
      [-370, -264],
    ] as Point[]
  ).map((at, i) => ({ id: `road-wanderer-${i}`, route: 'road', at, runners: 1, alphas: 0 })),
  // Following the city objective across the open sightline is a valid drive,
  // 30 m north of the shortcut packs. Those bodies only grazed its camera.
  // Singles on the near verge keep this real-input route visibly threatened;
  // the authored z10 detour still clears every one by more than 20 m.
  ...(
    [
      [380, 152],
      [410, 104],
    ] as Point[]
  ).map((at, i) => ({ id: `countryside-wanderer-${i}`, route: 'countryside', at, runners: 1, alphas: 0 })),
  ...(
    [
      [-380, -18],
      [-180, -12],
      [0, -12],
      [180, -12],
      [380, -18],
    ] as Point[]
  ).map((at, i) => ({ id: `shortcut-wanderer-${i}`, route: 'dry-shortcut', at, runners: 1, alphas: 0 })),
];

export const l9Encounters = {
  /** Required clearance between a group's centre and its route's detour trace (sight 14 m + hull). */
  avoidM: 20,
  /** Members stand in a blob of this spacing and spread around the anchor. */
  spacing: 1.3,
  columns: 4,
  /** Authored fixture progress for the zero-HP tests (share of the route length driven). */
  fixtures: { earlyZero: 0.15, lateZero: 0.85 },
};

/** z of a route's centre line at x (every route runs west to east). */
export function onRoute(id: string, x: number): number {
  const line = crossing.routes.find(r => r.id === id)!.points,
    i = line.findIndex((p, index) => index > 0 && line[index - 1][0] <= x && p[0] >= x),
    [ax, az] = line[i - 1],
    [bx, bz] = line[i];
  return Math.round((az + ((bz - az) * (x - ax)) / (bx - ax)) * 10) / 10;
}
/** Shared by the native mission, the presentation and the real-input driver. */
export const l9Course = {
  /** A minute into the drive: whoever dies later need not begin at the start line again. */
  roadX: -90,
  railX: 380,
  repair: { x: 423, z: 18, radius: 8, ticks: 1200, durability: 300 },
  gate: { x: 440, z: 0, halfZ: 7, seconds: 60, announceX: 240, sideZ: 11 },
  /**
   * r42-l9pin (r41-vqa P2-4: 0/4 saved twice): the chase pack that follows the APC into the bay turned every survivor 2-7 s after
   * stepping out. Survivors now stay seated while a live infected is within `doorClearM` of the passenger door (the guard soldiers
   * and the hatch gun thin the pack), after `waitMaxTicks` they go once at most `releaseThreats` remain, and at `capTicks` regardless (fail-forward, no soft-lock).
   */
  // Trucks sit on the north-side shoulder beside the survivor egress line.
  // The old south row made evacuees cross the horde massed behind the APC.
  /** l9-evac-redesign (PO 2026-11-30): `defendTicks` is the whole bridgehead hand-off (fixed HUD countdown, then the gate opens);
   * survivors wait inside for a clear door at most `doorWaitTicks`, and from `fallbackTicks` the last ones walk straight to the trucks. */
  evacuation: {
    x: 457,
    z: 0,
    radius: 11,
    /** l9-fun-drive (PO 2026-12-16 "no forced stop"): a 3 s drop-off, was a 25 s hold under the hatch. */
    defendTicks: 180,
    doorWaitTicks: 480,
    fallbackTicks: 900,
    runMs: 6,
    hugClearM: 15,
    truckX: 450,
    truckZ: 20,
    doorClearM: 8,
    waitMaxTicks: 2700,
    /** r42 follow-up (orchestrator): after the 45 s wait they go once <= 2 infected are at the door; at 90 s they go regardless. */
    releaseThreats: 2,
    capTicks: 5400,
    releaseCourierHp: 0.5,
    /** r42 follow-up: during the evacuation the guards fan out this far from the passenger door (posts 3 m apart). */
    guardOutM: 7,
  },
  /** r42 follow-up: the guard line takes its posts when the APC is this far west of the gate (earlier, the ambient pack killed it). */
  guardDeployM: 60,
  /** r42-l9pin: a driver holding the gas whose hull has not moved `moveM` for `ticks` is set free (any cause: pile, wedge, stall). */
  pin: { ticks: 660, moveM: 5, bayTicks: 150 },
  /** l9-polish (QA 12-18: 'APC stood at 0 km/h with the gas held among zebras and leapers on the hull, reversing freed it'): a stall of
   *  `ticks` (2 s; 1 s let the shove beat the fence-pack boarders in tests/engine/vehicles.test.ts) with the gas held shakes the hull's boarders off and shoves every body within `reachM` of it aside (`pushM` per pass,
   *  repeated every `repeatTicks`), then rolls the hull at `rollMs` so the push-through carries on. No stat of any infected changes. */
  shove: { ticks: 120, repeatTicks: 20, reachM: 2.4, pushM: 1.4, rollMs: 4, speedMs: 0.5 },
  bridge: { x: 482, z: 0, halfZ: 6, endX: 508 },
  /** r33-l9polish: the bridge-gate wall (was halfZ 13: an APC circling the bay drove round its open end). It now runs to +-34 m, and the evacuation also starts from anywhere in the bay box. */
  bridgeGate: { x: 472, halfZ: 34 },
  bay: { x0: 443, x1: 484, halfZ: 40 },
  /** r30-l9bridge: authored restart pose of the `bridge` checkpoint (clear lane east to the deck) and where the chasing bus is set back to. */
  bridgeStart: { x: 452, z: 0, yaw: 0, busBehindM: [60, 50, 42], busZ: [12, 0, -12] },
  /** Jumps on the route lines (r32-l9fun, PO 11-10 "driving fun, incl jumps"): road 2, countryside 2, shortcut 1. The detours skip them. */
  // PO 2026-11-22 "That place to jump is not on the road anymore": s227 curved the route lines; every ramp, boost strip and
  // route set piece sits on its route's centre line again (z read from layouts/D-CROSSING/routes.json at the same x).
  ramps: [
    { id: 'overpass', x: -65, z: -344.2 },
    { id: 'ditch', x: 80, z: -22.1 },
    { id: 'wreck-pile', x: 135, z: onRoute('road', 135) },
    { id: 'embankment', x: -80, z: onRoute('countryside', -80) },
    { id: 'creek-bank', x: 115, z: 230.8 },
    // l9-fun-drive (PO 2026-12-16: "more curves, obstacles, jumps"): one more jump per long straight (z on the route line at x).
    // l9-fun-drive-2 (PO "more curves"): the route source gained S-bends; ramps sit on the straight legs, z read from the line.
    { id: 'culvert', x: -320, z: onRoute('road', -320) },
    { id: 'hardstand', x: 290, z: onRoute('road', 290) },
    { id: 'hayrick', x: -230, z: onRoute('countryside', -230) },
    { id: 'cattle-grid', x: 260, z: 238 },
    { id: 'dry-wash', x: -100, z: -24.4 },
    { id: 'spoil-heap', x: 300, z: -12.9 },
  ],
  /**
   * l9-fun-drive: concrete chicanes on the long straights. Jersey barriers alternate across the lane (`offsetM` either side of the route
   * line) every `stepM`, so a clean line weaves between them; ramming one at speed throws it but costs durability like any heavy block.
   */
  chicanes: [
    { route: 'road', fromX: -160, count: 4 },
    { route: 'road', fromX: 306, count: 3 },
    { route: 'countryside', fromX: -10, count: 4 },
    { route: 'dry-shortcut', fromX: -60, count: 4 },
  ],
  chicane: { stepM: 16, offsetM: 1 },
  /** r32-l9fun: painted boost strips on the long straights (route lines); crossing one at speed gives the APC a 4 s engine boost. */
  boosts: [
    { x: -290, z: onRoute('road', -290) },
    { x: 265, z: onRoute('road', 265) },
    { x: -260, z: onRoute('countryside', -260) },
    { x: 225, z: 236.2 },
    { x: -160, z: -26.7 },
  ],
  boost: { ticks: 240, halfX: 4, halfZ: 6, minSpeed: 4 },
  tanker: { x: -25, z: -337.5 },
  /**
   * l9-fun-drive (PO 2026-12-16: "since it's a military vehicle, also give me a gatlin gun fixed to the car that I can shoot with"): the
   * roof minigun's pivot in the APC frame (on the rear deck behind the turret, centre line), fired by the driver (VehicleGun).
   */
  gatling: { forwardM: -1.6, leftM: 0, upM: 2.3 },
  fire: { x: -20, z: 255.7, closeTicks: 900 },
} as const;

/**
 * r32-l9fun (PO 2026-11-10: "make sure L9 has some driving fun ... and some real fight action not just dumb zombies").
 * Set pieces fire once when the APC passes `atX` on any route (every route runs west to east) and are staged ~110 m
 * ahead on the lane the APC is actually driving (route line or detour), outside the driving camera. Their encounter
 * point is roughly `atX + 100`; the Mega sightings (-260, -90, 100) stay quiet beats between them.
 * Kinds use the L9 Alpha types (leaper, thrower) and existing archetypes only; no infected stat changes.
 */
export type L9SetPieceKind = 'chase-pack' | 'leapers' | 'thrower' | 'roadblock' | 'smash' | 'roadside';
export interface L9SetPiece {
  id: string;
  kind: L9SetPieceKind;
  atX: number;
  atXByRoute?: Record<string, number>;
}
export const l9SetPieces: readonly L9SetPiece[] = [
  { id: 'pack-1', kind: 'chase-pack', atX: -500 },
  // l9-fun-drive: roadside clutter to plough through along every route (staged 112 m ahead, so each stretch starts ~atX + 110).
  { id: 'roadside-1', kind: 'roadside', atX: -540 },
  { id: 'roadside-2', kind: 'roadside', atX: -420 },
  { id: 'roadside-3', kind: 'roadside', atX: -230 },
  { id: 'roadside-4', kind: 'roadside', atX: -100 },
  { id: 'roadside-5', kind: 'roadside', atX: 70 },
  { id: 'roadside-6', kind: 'roadside', atX: 190 },
  { id: 'roadside-7', kind: 'roadside', atX: 280 },
  { id: 'smash-1', kind: 'smash', atX: -450 },
  { id: 'leapers-1', kind: 'leapers', atX: -300 },
  { id: 'thrower-1', kind: 'thrower', atX: -150 },
  { id: 'smash-2', kind: 'smash', atX: -60 },
  { id: 'roadblock-1', kind: 'roadblock', atX: 40 },
  { id: 'pack-2', kind: 'chase-pack', atX: 120 },
  { id: 'leapers-2', kind: 'leapers', atX: 160 },
  // Stage before the countryside bend: at x=200 the curved 112 m lane
  // puts this post only 97 m from the APC, inside the 105 m admission limit.
  { id: 'thrower-2', kind: 'thrower', atX: 200, atXByRoute: { countryside: 180 } },
  /** l9-fun-drive (PO 2026-12-16 "no forced stop"): the rail crossing is a drive-through; a horde waits on the tracks to plough through. */
  { id: 'roadblock-2', kind: 'roadblock', atX: 265 },
];
export const l9SetPieceTuning = {
  /** Staging distance ahead of the APC along its lane (spawn admission keeps >= 105 m, outside the zoomed-out frame). */
  aheadM: 112,
  /** Ambient patrol cadence once the set pieces carry the pacing (was 480 ticks: a dumb pack every 8 s). */
  patrolTicks: 840,
  pack: { types: ['infected.dog', 'infected.runner', 'infected.dog', 'infected.sprinter', 'infected.dog', 'infected.runner'], sideM: 16 },
  leaper: {
    count: 2,
    sideM: 7.5,
    /** crouch telegraph before the leap */ windupTicks: 30,
    flightTicks: 34,
    rangeM: 17,
    cooldownTicks: 240,
    uses: 3,
    /** durability the clinging Alpha tears off the hull, per strike (r36-l9l5: 30 -> 20, so the armour reaches the bay) */ hullDamage: 20,
    strikeTicks: 90,
  },
  thrower: {
    sideM: 13,
    windupTicks: 48,
    flightTicks: 54,
    throws: 4,
    intervalTicks: 80,
    startM: 60,
    stopM: 12,
    /** objects land this far ahead of the predicted hull */ leadM: 9,
    /** Light debris is smashed (10 durability); the concrete block (3rd throw) must be dodged and is only thrown at a fast APC (>= heavyMinSpeed). */
    items: ['barricade', 'trash-can', 'jersey-barrier', 'barricade'] as const,
    heavyMinSpeed: 7,
    hullDamage: 20,
    /** A stopped hull is bracketed: [along, lateral] metres from the hull centre. The near ones (along +-1.2) hit and are smashed; the far ones land 6 m to the side of the road axis, where an unsmashed barricade cannot wedge the APC when it restarts. r33-l9polish: was +-3.5/1.05 along the axis (all four hit, 120 of 1000). */
    stoppedOffsetsM: [
      [0, 6],
      [-1.2, 0],
      [0, -6],
      [1.2, 0],
    ],
  },
  /**
   * l9-fun-drive (PO 2026-12-16: "it would be very cool if I could run over all the objects standing around there, so that they go
   * flying and crash loudly"): a 36 m stretch of roadside clutter staged ahead on the lane, every `stepM` one prop on each verge
   * (`vergeM`, alternating near/far) and every third step one on the lane itself. Light props cost no durability.
   */
  roadside: {
    lengthM: 36,
    stepM: 4,
    vergeM: [4.6, 6.2],
    laneM: [-1.6, 1.4, 0],
    items: ['cone', 'crate', 'pallet', 'fence', 'cone', 'crate', 'barricade', 'fence', 'cart', 'pallet', 'cone', 'barricade'] as const,
  },
  /** What the farms and the army left on the lane, no street furniture: junk across it to plough through (light obstacles, free to smash since l9-fun-drive; debris). */
  smash: {
    items: ['crate', 'cone', 'pallet', 'barricade', 'cone', 'crate', 'cone'] as const,
    slots: [-4.5, -3, -1.5, 0, 1.5, 3, 4.5],
  },
  roadblock: {
    slots: [
      -6, -3.6, -1.2, 1.2, 3.6, 6,
    ] /** Light bodies only: ploughing through is the payoff, heavy stalls belong to the ambient groups. */,
    horde: [
      'infected.runner',
      'infected.sprinter',
      'infected.runner',
      'infected.screamer',
      'infected.runner',
      'infected.crawler',
      'infected.sprinter',
      'infected.dog',
      'infected.runner',
      'infected.runner',
    ],
  },
  /** A stopped hull (repair bay, bridgehead drop-off) takes one boarder at a time: the next may only climb aboard this many ticks after the previous one. */
  hold: { boardSpacingTicks: 300 },
} as const;
