import { l7DepartureLane } from './corridor';
/** L7-default starts with every previous PO pickup (one weapon per type: the axe replaced the bat); the rocket is collected
 *  at the exit. */
export const l7DefaultArsenal = {
  LEFT: ['weapon.fire-axe'],
  RIGHT: ['weapon.handgun', 'weapon.army-mg', 'weapon.shotgun'],
};

/** The rocket launcher L7 hands out at the exit (part of the L7 arrival arsenal). */
export const l7ExitRocket = 'weapon.rocket-launcher';

/** L7-S2 hook: the district lane resolves its shared Northgate exit, then applies this offset. */
export const l7Rocket = {
  action: l7ExitRocket,
  asset: 'wpn.rocket-launcher',
  icon: 'icon.rocket-launcher',
  vehicle: 'veh.military-truck',
  decay: 'wrecked',
  vehicleExitOffset: [3, -4.3],
  exitOffset: [3, 0],
  interactTicks: 36,
} as const;

/** The metro mouth they came up through, at the end of the street behind them: its arch opens to the west, the way they
 * run, and the army's plate lies over the shaft again. Nobody passes under its roof. */
export const l7Mouth = { x: 283, z: 15.9, yaw: 0 } as const;

/** Encounter anchors on the retained Northgate, Harbor and Lakeshore roads; E2 owns the bus. */
export const l7Encounters = {
  finalGroup: 700,
  firstStreetGroup: 701,
  concurrentCap: 200,
  advanceThresholds: [225, 165, 140],
  advanceRegularCount: 65,
  advanceAlphaCounts: [2, 1, 2],
  finalReadyRegulars: 120,
  finalReadyAlphas: 2,
  horde: { x: -64, z: 46 },
  finalAlphaSpots: [
    { x: -64, z: 50 },
    { x: -43, z: 41.7 },
    { x: -59, z: 41.7 },
    { x: -49, z: 50 },
    { x: -54, z: 45 },
    { x: -47, z: 46 },
  ],
  passage: { x: -76, z: 46 },
  /** The checkpoint of the long run: taken from `x` on, at the latest at `lastX`. */
  townEdge: { x: 94, z: 15, lastX: 40 },
  /** From `fromX` on everybody between `nearM` and `reachM` of her is sent for her. The escort holds most of them in the
   * corridor; so some of the street packs she has run past, each at least `lostM` behind, come by the rear yards instead: a row
   * of `abreast` from behind the houses every `everyTicks`, as long as the group climbs in. */
  siege: {
    fromX: -38,
    everyTicks: 60,
    nearM: 8,
    reachM: 90,
    yards: { x: -71.5, z: 19, abreast: 4, gapM: 1.3, everyTicks: 200, count: 16, lostM: 45, roundM: 40 },
  },
  // The party forms east of the courier, behind the westbound escape heading.
  // Keep the opening pack close enough to engage at pickup; its east rank
  // still clears the nearest follower by 3 m including both body radii.
  streets: [
    { x: 259, z: 15 },
    { x: 173, z: 15 },
    { x: 113, z: 15 },
    { x: 35, z: 46 },
  ],
  /** So many of a pack stand about in the two streets after the opening from the start (streetResidents.ts); the others come. */
  residents: [56, 55],
  /** The pack that follows her from the opening: so many of its 70 stand on both verges from the start, so far from the middle. */
  rear: { x: 225, z: 15, count: 8, asideM: 19 },
  /** Roadside aid at the bend: a physical resupply stop between the long street fight and the final Alpha corridor. */
  medkits: {
    positions: [
      [0, 47],
      [65, 46],
      [-36, 41.7],
      // Beside the place where she waits for the group, not in it.
      [-67.8, 50.2],
    ],
  },
} as const;

/**
 * L7-E2: the survivors board the working evac bus at the corridor's dead end, then it drives out along Lakeshore Drive
 * (the corridor lane is kept clear of wrecks for it) while the camera looks back at the burning city. Orchestrator
 * defaults from epic 29 section 5.5: 6-10 s shot, bus moves >= 30 m.
 */
export const l7Departure = {
  /** Reach this radius to start boarding; followers keep loading while the courier covers the rear and boards last. */
  boardRadius: 6,
  /** With everyone aboard, the shot starts when she is this close (or already aboard); no need to walk back to the door. */
  departRadius: 24,
  /** Departure approach includes crowd separation in this movement bound. */
  followMs: 6.5,
  /** Where survivors queue (in front of the bus nose) and the door they step through; one new passenger at most every `gapTicks`. */
  // Keep the staging lane south of the courier's boarding anchor. A queue on
  // the bus road funnels the last followers through the stationary courier
  // and each other, where local navigation can deadlock before the door.
  queue: { x: -72.6, z: 45.1 },
  door: { x: -74.89, z: 45.7 },
  gapTicks: 15,
  /** Recover a living follower after 20 s without 0.5 m net approach progress; never leave anyone behind. */
  stallTicks: 20 * 60,
  /** Bus lane: straight east along Lakeshore Drive. */
  lane: l7DepartureLane,
  /** So long the bus still stands: she and the dog climb in, and its door shuts behind them (`doorS`: nobody holds it any more). */
  boardS: 3.2,
  doorS: 1.1,
  seconds: 6.7,
  fadeAtSeconds: 6.4,
  /** So far it drives while one watches, of the lane that is kept clear. */
  toX: 10,
  /** With infected still at her heels the mission lets the fight run on for some seconds (Mission.runOut): dark only for the last of them. */
  lastDarkSeconds: 0.6,
  /** Camera relative to the bus: ahead of it, high, looking back past the bus at the city behind. */
  camera: { position: [22, 12, 14], target: [-4, 2, -1] },
} as const;
