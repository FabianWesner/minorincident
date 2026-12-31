export { l4Anchors } from './anchors';
import { l4SirenAudio } from './sirenAudio';
import { l4SirenSquad, l4SirenThreat } from './sirenSquad';
/** L4's arriving evacuees, with a neutral provenance label for the shared civilian snapshot. */
export const convoyEvacueeSeed = { origin: 'retreat-bus', tier: 'average' as const, arrival: { x: -26, z: -8 } };
import { dAtan2, dSin, dCos, dHypot } from '../../core/deterministicMath';
import { pedestrianLooks } from '../../data/npcs';
import { armedCivilians, armyAllies } from '../../data/allyRoster';
import { l4CellarOutwardYaw, l4ConvoyColumn, l4FuelTruck, l4Route, l4RoutePose, l4TankPath } from '../../content/districts/fairhaven/camp';
export {
  l4Cars,
  l4Convoy,
  l4ConvoyStations,
  l4FuelCrater,
  l4Line,
  l4Route,
  l4RoutePose,
  type RoutePoint,
} from '../../content/districts/fairhaven/camp';

/** Exterior horde roster, shared with render preloading so every combat archetype keeps its silhouette. */
export const l4InfectedArchetypes = [
  'infected.runner',
  'infected.crawler',
  'infected.sprinter',
  'infected.riot',
  'infected.firefighter',
  'infected.hazmat',
  'infected.brute',
  'infected.armored',
  'infected.butcher',
] as const;
/** Already-infected arrivals: suit, fatigues and the five skinned civilian bodies with the infected material. */
/** PO 11-10 ("in the army level there are tons of them"): brute, armored and butcher were a third of every arrival draw. Thinned at the source:
 * an arrival draw offers the six ordinary types plus one rotating heavy (1 of 7 = 14 % of an even draw) and, every third arrival, a second
 * one (2 of 8), so a few set-piece pairs remain and all three heavies still appear. Least-represented-first, no gameplay RNG, no stat,
 * count or wave-size change. */
export const l4HeavyArchetypes = ['infected.brute', 'infected.armored', 'infected.butcher'] as const;
/** PO 2026-11-30 ("let's not have so many chefs (the white Zombies)"): the rotating heavy cycles brute/armored/brute/armored/butcher and the
 * every-third second heavy is never a butcher, so the butcher is offered in 3 of 20 heavy slots (was 1 of 3); it still appears. */
const l4HeavyCycle = ['infected.brute', 'infected.armored', 'infected.brute', 'infected.armored', 'infected.butcher'] as const;
const l4OrdinaryArchetypes = l4InfectedArchetypes.filter(a => !(l4HeavyArchetypes as readonly string[]).includes(a));
export function l4ArrivalRoster(index: number): readonly string[] {
  const h = Math.floor(Math.abs(index) / 3) % l4HeavyCycle.length,
    second = l4HeavyCycle[h] === 'infected.brute' ? 'infected.armored' : 'infected.brute';
  return index % 3 === 2 ? [...l4OrdinaryArchetypes, l4HeavyCycle[h], second] : [...l4OrdinaryArchetypes, l4HeavyCycle[h]];
}
/** Street-north encounter kinds (see `l4CollapseGroups`): a heavy-rich explicit roster, optionally led by an Alpha. */
export type L4EncounterKind = 'heavy' | 'alpha';
export const l4EncounterRoster: readonly string[] = [
  'infected.brute',
  'infected.armored',
  'infected.butcher',
  'infected.riot',
  'infected.firefighter',
  'infected.hazmat',
  'infected.runner',
];
/** PO 2026-11-30 (fewer butchers): an encounter draw offers the butcher only every third admission; otherwise the roster without it. */
export function l4EncounterDraw(index: number): readonly string[] {
  return Math.abs(index) % 3 === 0 ? l4EncounterRoster : l4EncounterRoster.filter(a => a !== 'infected.butcher');
}
export const l4InfectedLooks = ['inf.common-worker', 'npc.national-guard', ...pedestrianLooks.models] as const;
/** Two registered responder bodies share the same firefighter combat role. */
export const l4FirefighterLooks = ['infected.firefighter', 'npc.firefighter-alive'] as const;

/**
 * Level 4 "The Safe City Falls" tuning table (specs/epic-22-level-4-the-safe-city-falls.md, sections 4 and 5). Data only.
 * Coordinates are world metres on D-FAIR (layouts/D-FAIR/layout.py; origin at the map centre, X east, Z south). The convoy enters
 * from the army gate at the west end of Lakeshore Avenue, tours the clean city and parks in the Reception Plaza; the war is
 * fought on the plaza and the streets around it; the player takes Lakeshore, Metro Road and Harbor Street to Kessler's cellar. Times in seconds,
 * speeds in m/s. Every number is read by the L4 controller, bots and tests.
 */
type P = readonly [number, number];
export type L4Weapon = 'pistol' | 'hunting-rifle' | 'pipe' | 'bat' | 'crowbar';

export const l4 = {
  map: {
    /** The open plaza square, the ring inside the sandbag line (the "inside" of the line-break rule) and the street edges. */
    plaza: { x0: -36, x1: 2, z0: -22, z1: 35.5 },
    ring: { x0: -33, x1: -12, z0: -14, z1: 17 },
    /** Gameplay centre of the plaza (camera, helicopter orbit, "where the war is"). */
    centre: { x: -17, z: 3 },
  },
  convoy: l4ConvoyColumn,
  /**
   * PO 10-13: the courier gets off inside the military area and cannot walk away before the story lets her. Until the line breaks she is
   * kept inside this box (courier-only walls just outside the soldiers' posts; the parked convoy is the east side, its gaps closed by jersey
   * barriers when it stops: "the gate closes behind the convoy"). A soldier calls her back when she leans on it (every `barkEveryS` at most).
   */
  // The east rail leaves a full landing lane beside the parked convoy.
  perimeter: { x0: -35.6, x1: -6.7, z0: -17.4, z1: 22.5, barkM: 1.2, barkEveryS: 12, barrier: 'prop.jersey-barrier' },
  /** PO #119: where civilians inside the perimeter shelter during the war (away from the wall and the street mouths; spread around each by the refuge rule). */
  campShelters: [
    [-30, -12.5],
    [-30, 18.5],
    [-21, -12.5],
  ] as readonly P[],
  /** Beat 2: free walk, the quartermaster issues the machine gun. */
  calm: {
    /** Civilians already in the city before the convoy arrives, and the evacuees who step off the buses. */
    residents: 40,
    evacuees: 24,
    /** PO 2026-10-13: new infected at the alarm, preserving the previous pressure count without converting evacuees.
     * PO 2026-11-30 ("L4 initial fight, Reduce nr of Zombies by 33%"): 36 -> 32; the war counts below are scaled by ~0.67 and the living
     * caps decide the on-screen count. 24 left the opening too thin (first attack on a standing courier 18-26 s, L4-07 <= 10 s). */
    alarmInfected: 32,
    /** Where the evacuees beyond the eight queue slots wait: two rows between the armory table and the tents, facing the registration. */
    waiting: [5.8, 10].flatMap(z => [-31, -29.5, -28, -24.5, -23, -21.5, -18.5, -17, -15.5].map(x => [x, z] as P)) as readonly P[],
    soldiers: 20,
    /**
     * PO 10-13: "before the alarm let solidiers be relaxed. The take their position when the alarm is running." Off duty until the turn,
     * rifles lowered: chatting pairs, coffee (the cup hold), short patrols; the quartermaster, the HMG crews and the gate guards stay at
     * their posts, relaxed. Post names from `l4Posts`; points are world metres (snapped to clear ground).
     */
    offDuty: {
      chat: [
        // Between their posts: from the square n2 and n3 ran round to them on the same narrow way.
        ['n1', 'n2', [-24.5, -15.6]],
        ['s1', 's2', [-24.5, 15.6]],
        ['e3', 'e2', [-14.6, 6.6]],
        ['w2', 'w3', [-30.6, 7]],
      ] as readonly (readonly [string, string, P])[],
      coffee: [
        ['n3', [-17, -15.2], [-20, -4]],
        ['t1', [-14, 12.8], [-20, 8]],
        ['hmg-1', [-31.2, -12.6], [-24, -6]],
      ] as readonly (readonly [string, P, P])[],
      patrol: [
        ['w1', [-31.4, -11.8], [-31.4, -5.5]],
        ['s3', [-19.5, 16.2], [-13.8, 16.2]],
        // On the outer side of the parked column, where his post is: from the square he and e1 ran round it shoulder to shoulder.
        ['t2', [-7.4, -16], [-7.4, -6.5]],
        // Never at the door of the bus: she steps down there.
        ['e1', [-14.7, -10.8], [-14.7, -7]],
      ] as readonly (readonly [string, P, P])[],
      /** Seconds a patrol stops at each end, looking out. */
      patrolLookS: 5,
    },
    /** Radio line (loudspeaker) once the convoy has stopped, and the quartermaster's interact time. */
    welcomeAtS: 1.5,
    issueS: 0.6,
    /** Then he takes the gun from the counter and hands it to her: how long, and where she stands for it. */
    handOverS: 3.2,
    /** When he says his few words. */
    saysS: 0.4,
    counter: [-24.4, 0.42] as P,
    /** He stands on a step behind the counter, high enough to reach over it: middle, half sides, top. */
    step: { x: -26.02, z: 0.42, halfX: 0.34, halfZ: 0.6, topM: 0.46 },
  },
  /** E06 section 5.3 campaign gun the army issues (its stats: 'weapon.army-mg' in src/data/actions/catalog.ts). */
  machineGun: { id: 'weapon.army-mg' },
  /** Beat 4: the outbreak follows the convoy. From turn + `fromS` infected come from the street edges, escalating. */
  war: {
    fromS: 0,
    waveEveryS: 11,
    /** G-22: the first three arrivals through each later breach (south, north) are fast runners that press the courier across the camp;
     * allies engage them only within `spearheadSelfDefenceM` (src/data/allyCombat.ts, contact) until their first windup or `untilS` after admission. Their damage
     * resistance, counts and caps are unchanged. The first (west) breach opens beside the courier and keeps its ordinary cohort. */
    spearhead: { untilS: 20, archetypes: ['infected.runner', 'infected.sprinter'] as readonly string[] },
    /** Infected per wave per street edge, the first waves small; `waveScale` multiplies them (PO 2026-10-12 design: outside infected x3-5, peak alive capped by `caps`). */
    /** PO 2026-11-30 (-33 %): waveScale 2.5 -> 1.67. The opening wave keeps its 8 per edge (9 x 1.67): it is the cohort that reaches a
     * courier who stands still in the camp within 10 s (L4-07, G-22); at 6 per edge that took 18-26 s. */
    waveSize: [9, 9, 12, 14, 14, 14, 14, 14, 14, 14] as readonly number[],
    edgesPerWave: 3,
    waveScale: 1.67,
    /** Keep slots free for bites; downed infected retain their own slots until they recover. */
    headroom: 12,
    /** Seconds the streets keep emerging after the line break (collapse). */
    collapseWaveEveryS: 9,
    collapseWaveSize: 3,
    /** L4-04 (amended 2026-11-02 to retain ≥60 living at first breach): "downed/recoverable bodies excluded from low
     * living cap". Both tiers count living infected only (HIGH since PO 2026-11-30); a rising body waits for a free living slot and
     * character room like any admission (SpawnDirector.recoveryRoom), so living + reservations stay ≤ 64 / 56 and characters ≤ 156 / 96.
     * PO 2026-11-30 ("L4 initial fight, Reduce nr of Zombies by 33%"): living caps 64 / 56 (peak living was 82 / 80 on main; HIGH used
     * to count ~80 recoverable downed bodies inside 160). Measured: first breach 52 / 41 living, plaza floor 41 / 31 (L4-06 >= 40 / 27). */
    caps: { infected: 55, characters: 145, downedExcluded: true },
    /**
     * PO 10-13: "Let them come from all directios, not in bulk." Each wave adds to every street edge; an edge releases a small group
     * (`group`, seeded) from one of its emergence points (`l4Emergence`, in turn) every `groupEveryS` (seeded), so the infected arrive spread
     * and staggered. `perimeterPressure`: during the war grouped arrivals come from open breach approaches outside the wire,
     * only when a source is out of view or occluded and at least `minM` from the courier.
     */
    group: [2, 5] as P,
    groupEveryS: [2, 4] as P,
    perimeterPressure: { everyS: 1, group: [9, 11] as P, minM: 6 },
    emergeLeashM: 26,
  },
  /**
   * The base alarm at the first turn (PO 2026-10-12: "when contact starts, play an alarm sound (typical for military)"): a rising and falling klaxon
   * from the camp loudspeakers (positional, at the light towers and the reception) plus a quiet non-positional bed so it is always audible.
   * Full level for `holdS`, then it fades out over `fadeS` under the fight music (total 20-40 s). Synthesised in src/audio/synthesis.ts.
   */
  /** The in-bus radio (PO 2026-10-12): clear, filtered music from the bus until the alarm; `scoreTrim` lowers the adaptive score while it plays. */
  radio: { gain: 0.6, cabHz: 3000, openHz: 1600, rangeM: 30, fadeS: 2.5, scoreTrim: 0.3 },
  // PO 2026-12-17 ("the actual sirene rings when I got the MP"): the camp alarm is a fast, short warble (0.8 s sweeps, 14 s), so the
  // slow rise-and-fall wail is heard only when she sounds the town-hall siren (`opening.sirenAudio`). Was a 6 s 420-640 Hz sweep for 24 s.
  alarm: {
    holdS: 14,
    fadeS: 6,
    periodS: 0.8,
    lowHz: 460,
    highHz: 590,
    speakerGain: 1.1,
    bedGain: 0.22,
    speakers: [
      [-31.2, 15.4],
      [-18, -10.7],
      [-26, -8.8],
    ] as readonly P[],
  },
  /**
   * The Alphas (PO 10-13: "add more alphas. The current one has zero chance."): staggered, from different street mouths (`l4AlphaEmergence`
   * holds when and what each one does), inside the ordinary caps. `allyResist` scales the damage they take from anyone but the courier
   * (soldiers, HMG nests, tank, helicopter, armed civilians); the courier's damage is unchanged.
   */
  alphas: { count: 5, allyResist: 0.5, lineHp: 300 },
  /** Section 5.6 (changed by the l4-collapse design): the final "Fall back!" comes `fallBackS` after the third line broke, at the latest `defenseS` after the turn. */
  lineBreak: { defenseS: 200, fallBackS: 8 },
  /**
   * The collapse director (PO 2026-10-12, "the soldiers cannot hold the lines, but they do easily ... How should we solve that?", design approved "ok let's try that!").
   * Three lines break at fixed beats (seconds after the turn): a line breaks at the first of (from `earliestS`: half its soldiers down) or `dueS`.
   * From `pushS` the director adds pressure every `pushEveryS` while more than half the line still stands: people inside the line turn and
   * infected come at its flank (out of view). It never touches soldier accuracy or damage.
   */
  director: {
    lines: [
      { id: 'line-1', earliestS: 50, dueS: 62, pushS: 34 },
      { id: 'nests', earliestS: 110, dueS: 124, pushS: 104 },
      { id: 'armor', earliestS: 170, dueS: 182, pushS: 150 },
    ] as readonly { id: 'line-1' | 'nests' | 'armor'; earliestS: number; dueS: number; pushS: number }[],
    pushEveryS: 4,
    push: 13,
    frontWave: 20,
    standing: 0.5,
    /** Per push at line 1: bitten refugees that run in behind a soldier and turn there (at the latest after `refugeeTurnS`). */
    refugees: 3,
    refugeeTurnS: 7,
    /** Alive infected allowed per stage (share of the tier cap): the pressure grows with the beats; full cap after the fall back. */
    alive: [0.9, 1, 1] as readonly number[],
    /** Fallback posts: line 1 falls back to the reception and the nests, the nests to the convoy, the convoy retreats in small groups. */
    // First fallback line runs past the courier toward the plaza centre; the
    // second line remains deeper in camp, clear of the parked convoy.
    fallback1: [
      [-16, -11.8],
      [-16, -8.5],
      [-16, -5.2],
      [-16, -1.9],
      [-16, 1.4],
      [-16, 4.7],
      [-16, 8],
      [-16, 11.3],
      [-16, 14.6],
    ] as readonly P[],
    fallback2: [
      [-15.2, -10],
      [-15.2, -6.7],
      [-15.2, -3.4],
      [-15.2, 0],
      [-15.2, 3.3],
      [-15.2, 6.6],
      [-15.2, 10],
      [-15.2, -15.5],
      [-15.2, 13.5],
    ] as readonly P[],
    retreat: [
      [-6, -30],
      [4, -4],
      [-13, 31],
    ] as readonly P[], // l4-collapse-2: the south group no longer retreats onto the escape street (x = -4)
    /** Flank spawn points per line (outside the line ends and corners; used only out of view and >= 12 m from the courier). */
    flanks: [
      [
        [-37, -18],
        [-37, 21],
        [-11, -19],
        [-11, 22],
        [-40, 2],
      ],
      [
        [-37, -18],
        [-37, 21],
        [-30, -24],
        [-25, 27],
      ],
      [
        [2, -14],
        [2, 16],
        [-4, -22],
        [-4, 26],
      ],
    ] as readonly (readonly P[])[],
    /** Alpha jobs: each nest Alpha waits, then charges from a stage point ~8 m outside an authored E26 slot (north, south) through it and slams the crew behind. */
    alphaStage: { north: [-18.6, -22.5] as P, south: [-25.9, 25.4] as P },
    /** Where they wait (out of the plaza sight lines) until the beat: the NW alley and Lakeshore Avenue. */
    alphaHold: { north: [-39, -25] as P, south: [-21, 38] as P },
    /** The armour beat: infected swarm the tank; it goes silent once `swarm` infected are within `swarmM`. */
    swarm: 6,
    swarmM: 6.5,
    cutOff: 4,
    /** The escape window: at "Fall back!" (and on a respawn in the collapse) infected farther than `nearM` from the courier ignore her for `s` (busy with the army). */
    escape: {
      nearM: 7,
      s: 15,
      /**
       * The escape street (l4-collapse-2): out of the ring's east side, down the x = -4 street to Lakeshore Avenue, Metro Road and Harbor
       * Street to Kessler's cellar door. PO 2026-12-16: no gap is cleared on it any more (the run was empty); the street groups wait on it.
       */
      route: [
        [-12, 16],
        [-4, 16],
        [-4, 28],
        [-4, 43],
        [8, 43],
        [48.5, 43],
        [48.5, 20],
        [48.5, -15],
        [48.5, -37.4],
        [20, -37.4],
        [-12, -37.4],
        [-44, -37.4],
        [-64, -39.5],
        [-79, -40],
        [-79.3, -45.2801],
      ] as readonly P[],
    },
    /** Camp checkpoints behind each remaining line; choose the nearest safe navigable post when the line falls. */
    checkpoints: [
      [
        [-25, -8],
        [-25, 4],
        [-25, 10],
      ],
      [[-20, -2]], // plaza centre, in front of the retreating second line
      [
        [-9.8, -16.5],
        [-9.8, -6.5],
        [-11, 16],
      ], // bumper gaps behind the convoy crew, clear of the hulls and south tank swarm
      [[-11, 16]], // armour falls: rally at the south convoy gap before breaking away onto Lakeshore
    ] as readonly (readonly P[])[],
  },
  /** Section 5.4: allied fighters v3. */
  soldiers: armyAllies,
  civilians: armedCivilians,
  /** Section 5.5: military spectacle (sim-light, view-heavy). */
  tank: {
    asset: 'veh.tank',
    /** Enters at turn + enterAfterS from the army gate along Lakeshore, then north through the lake garden gap. PO #116: the lane keeps clear of the parked cars (z 43.3) and the stop sits outside the military wall (z 22.5), never astride it. */
    enterAfterS: 22,
    speedMs: 3.6,
    fireEveryS: [8, 12] as P,
    minDistM: 15,
    shellId: 'explosion.tank-shell',
    turnRate: 2.2,
    path: l4TankPath,
  },
  heli: {
    asset: 'veh.helicopter-military',
    alt: 17,
    orbitR: 30,
    omega: 0.26,
    centre: [-14, 4] as P,
    burstEveryS: [2.2, 3.6] as P,
    burst: { shots: 5, shotS: 0.09, damage: 22, hit: 0.6, rangeM: 60 },
    startR: 95,
    arriveS: 7,
    withdrawS: 7,
  },
  fuelTruck: l4FuelTruck,
  /** Beat 5-6: live damage and the collapse; the cellar marker appears at the line break. */
  collapse: {
    emergenceExclusionM: 24,
    fires: 4,
    burningCars: 3,
    pendingPerTick: 3,
    /** Soldiers pockets along both routes fight turned soldiers and infected (sim-light). */
    pockets: 2,
    /** A small side-street group beyond the protected break-away lane. */
    egress: [10.2, 34] as P,
    streetLookS: 15,
    /** An authored street fight (roster group) hunts the courier once she passes within this distance of its home (m). */
    encounterReachM: 22,
  },
  /** PO #17b: the walk crosses Lakeshore, the unseen Metro Road blocks and Harbor Street to the far northwest refuge.
   * The first legs reuse the existing break-away gap; both sidewalks remain open throughout. Running may shorten the walk.
   */
  finale: {
    route: [
      [-12, 16],
      [-4, 16],
      [-4, 28],
      [-4, 43],
      [8, 43],
      [48.5, 43],
      [48.5, 20],
      [48.5, -15],
      [48.5, -37.4],
      [20, -37.4],
      [-12, -37.4],
      [-44, -37.4],
      [-64, -39.5],
      [-79, -40],
      [-79.3, -45.2801],
    ] as readonly P[],
  },
  /**
   * PO 2026-12-16 ("No survivor protection here. I like the way that you need that we have two or three different waypoints. The key ID is
   * good, the siren is good. And then going to the cellar is good."): the hold is gone. After the machine gun the courier runs three legs
   * through the horde: the cellar key at the armoury truck (Harbor Street behind the town hall, out through the north alley), back across
   * the whole plaza to the siren control at the army post by the Lakeshore gap (south-east, `sirenMast` marks it), then the escape street
   * to Kessler's cellar. The army arms the siren `armedS` after the turn (or when line one falls), so the horde is in the plaza for that run. `truck` is the
   * armoury set piece (yaw 0 = long axis along x). The siren horns on the town hall pull the horde away from the exit for `lureS`: every
   * `everyS` the infected beyond `nearM` of the courier and within `radiusM` of the horns (a `share` of them, by id) run to the horns
   * (`l4-siren-horn`) and ignore her; the ones at her heels keep chasing. Sounding it calls "Fall back!" if the army still holds.
   */
  opening: {
    // PO 2026-12-17: the abandoned armoury truck (the cellar key) stands in the parking lane at the south-east end of Lakeshore,
    // past Metro Road (was on Harbor Street behind the town hall, -30, -41.6). Clear of the lamp (64, 42) and the shop fronts (z 40.3).
    truck: { asset: 'veh.military-truck', x: 70, z: 43.3, yaw: 0 },
    /** The hand siren (views/sirenPost.ts), beside the middle of the ring; `half`: its foot, which nobody walks through. */
    sirenMast: { x: -2.6, z: 24.35, half: 0.27, topM: 2.6 },
    keyS: 0.8,
    sirenS: 1.2,
    /** PO 2026-12-17 ("Pick up MP. 30s of free fighting. The situation gets worse. 1. Checkpoint: ring the sirene"): the siren control
     * is armed `armedS` after the turn (or earlier when line one falls or the army falls back); `worseS` the radio says it is getting worse. */
    armedS: 30,
    /** Respawn posts on the camp side of the siren control (the bot's run passes them), 10-14 m from it: while the siren is armed and
     * unrung a death respawns at the clearest one, so the control is a short run, not the 31 m from the camp. */
    runPosts: [[-8.9, 12.8], [-6.7, 15.1], [-10.5, 14.6]] as readonly P[],
    /** The siren control stays free of standing bodies: within `ringClearM` of it, once the courier is within `ringNearM`. */
    ringClearM: 2.6,
    ringNearM: 16,
    worseS: 18,
    lure: { lureS: 25, everyS: 1, nearM: 8, radiusM: 70, share: 0.6, spreadM: 5 },
    sirenAudio: l4SirenAudio,
    /** PO 2026-12-21: squad Bravo, 8 riflemen in two fireteams (5 s / 15 s) that hold the siren post and fight (sirenSquad.ts). */
    squad: l4SirenSquad,
    /** PO 2026-12-21: after the siren, soldiers firing within `shotM` or standing within `nearM` are threats like the courier. */
    threat: l4SirenThreat,
  },
  /** Beat 7: the cellar. After the door is barred the battle goes on above for at least this long. */
  cellar: { outwardYaw: l4CellarOutwardYaw, interactS: 0.6, barS: 1.0, battleAfterBarredS: 7 },
  medkits: {
    heal: 40,
    positions: [
      [-30.5, -2],
      [-22, 15],
      [-16, -11],
      [-26, 24],
      [-40.5, 8], // plaza ring and west
      [-56, 18],
      [-44, -37.5],
      [-4, -37.2],
      [30, -37.2],
      [52.5, -2],
      [60, 22],
      [58, 43], // both routes to Kessler Lane
      [38, 43.2],
      [18, 43.2],
      [-6, 43.4],
      // Recovery on the two contact-heavy turns: stay on the escape sidewalk to collect.
      [-4, 38],
      [-1, 42],
      [-73, -39.5],
      [-79, -42],
    ] as readonly P[],
  },
  checkpoints: ['arrival', 'turn', 'key', 'line-1', 'nests', 'armor', 'line-break', 'cellar'] as const,
} as const;

/** Convoy route and column stop geometry are unchanged. See `l4Route`. */
/** PO 2026-11-08: move only the rear cargo truck inside the east wall, clear of the sign and adjacent bus. */
export const l4RearTruckParkOffset = { x: -6.5, z: 2.5 } as const;

/** The gate closes behind the parked first bus, with >0.3 m at its rear bumper (old first rail left just 0.015 m). */
export const l4ConvoyGate = { x: l4.perimeter.x1, z: [6.15, 9.2, 12.25] } as const;

/** Soldier posts (hold positions with the direction they face), in the order the controller spawns them. */
export const l4Posts: readonly { name: string; at: P; face: P; role: 'qm' | 'line' | 'hmg' | 'truck' | 'gate' }[] = [
  { name: 'qm', at: [-25.95, 0.4], face: [-18, 0.4], role: 'qm' },
  { name: 'n1', at: [-27, -15.8], face: [-27, -30], role: 'line' },
  { name: 'n2', at: [-22, -15.8], face: [-22, -30], role: 'line' },
  { name: 'n3', at: [-17, -15.8], face: [-17, -30], role: 'line' },
  { name: 'w1', at: [-31.8, -10.6], face: [-50, -10.6], role: 'line' },
  { name: 'w2', at: [-33.6, -3], face: [-50, -3], role: 'line' },
  { name: 'w3', at: [-31.8, 9.4], face: [-50, 9.4], role: 'line' },
  { name: 's1', at: [-27, 19.4], face: [-27, 34], role: 'line' },
  { name: 's2', at: [-22, 19.4], face: [-22, 34], role: 'line' },
  { name: 's3', at: [-17, 19.4], face: [-17, 34], role: 'line' },
  // The west nest clears the reception kit to cover the exterior breach flood.
  { name: 'hmg-1', at: [-33, -4], face: [-45, 0], role: 'hmg' },
  { name: 'hmg-2', at: [-14.6, 17.3], face: [-4, 30], role: 'hmg' },
  // These posts clear the parked hulls as well as the moving lane; alarm orders
  // must never send a guard back into a bus after he has stepped aside.
  { name: 'e1', at: [-7.6, -12], face: [4, -12], role: 'truck' },
  { name: 'e2', at: [-8.6, 12], face: [4, 12], role: 'truck' },
  { name: 'g1', at: [-71, 42.6], face: [-71, 30], role: 'gate' },
  { name: 'g2', at: [-71, 49.4], face: [-71, 58], role: 'gate' },
  { name: 'g3', at: [-67.5, 44.5], face: [-50, 44], role: 'gate' },
  { name: 't1', at: [-8, 24], face: [4, 30], role: 'truck' },
  { name: 't2', at: [-6.5, -16], face: [-10, -34], role: 'truck' },
  { name: 'e3', at: [-14.3, 2.2], face: [4, 4], role: 'truck' },
];
/** Registration tables of the reception kit and the places the residents and evacuees queue, chat and sit. */
export const l4Crowd = {
  /** One line along the front of the reception kit's registration tables (people face north, to the tables). */
  queue: {
    line1: [-31.4, -29.9, -28.4, -26.9, -25.4, -23.9, -22.4, -20.9].map(x => [x, -3.2] as P),
    line2: [] as P[],
    table: [-25.5, -6.6] as P,
  },
  chats: [
    [-27, 8],
    [-20, 8],
    [-30, 24],
    [-4, 24],
    [-28, -17.5],
    [-16, 28],
  ] as readonly P[],
  benches: [
    [-32.8, 18],
    [-32.8, 10],
    [-26, 33.8],
    [-4, 33.8],
    [-14, -19.5],
    [-8, -19.5],
  ] as readonly P[],
  /** Sidewalk beats (start, end) of the strollers, kept clear of the convoy lanes. */
  walks: [
    [
      [-52, -35.2],
      [-18, -35.2],
    ],
    [
      [-14, -35.2],
      [8, -35.2],
    ],
    [
      [18, -35.2],
      [46, -35.2],
    ],
    [
      [54, -35.2],
      [80, -35.2],
    ],
    [
      [-52, 41.2],
      [-20, 41.2],
    ],
    [
      [-12, 41.2],
      [10, 41.2],
    ],
    [
      [18, 41.2],
      [44, 41.2],
    ],
    [
      [54, 41.2],
      [80, 41.2],
    ],
    [
      [-54.4, -30],
      [-54.4, 36],
    ],
    [
      [10.2, -30],
      [10.2, 36],
    ],
    [
      [46.6, -30],
      [46.6, 36],
    ],
    [
      [-70, 54],
      [-30, 54],
    ],
    [
      [-24, 54],
      [20, 54],
    ],
    [
      [26, 54],
      [78, 54],
    ],
  ] as readonly (readonly [P, P])[],
} as const;
/**
 * Street-edge emergence points of the outbreak (always out of view when used), six around the plaza at the mouths of the streets and
 * alleys 25-45 m from the sandbag line (at least three of them >= 60 degrees apart): the army gate side (west), the NW alley, Harbor
 * Street (north), Plaza Way (east), and the two lake-garden gaps (south). `metro` is the last, used for the collapse on the Metro Road route.
 */
export const l4Edges: readonly { id: string; at: P }[] = [
  { id: 'west', at: [-57, -30] },
  { id: 'nw-alley', at: [-39.2, -35] },
  { id: 'north', at: [-18, -38.4] },
  { id: 'east', at: [13.4, -3] },
  { id: 'south-east', at: [-5.5, 42.6] },
  { id: 'south-west', at: [-23, 42.6] },
  { id: 'metro', at: [50.5, -37.4] },
];
/**
 * PO 10-13 ("Let them come from all directios, not in bulk"): the emergence points of each street edge (index into `l4Edges`): its street
 * mouth plus side streets and the doors of the shops and houses around the plaza (`door`: a building door, used from 12 m off the courier;
 * a street point from 24 m). An edge releases its small groups from these in turn, always out of view.
 */
export const l4OffscreenMouths: readonly { id: string; edge: number; at: P }[] = [
  { id: 'west-end', edge: 0, at: [-76, 55] },
  { id: 'nw-alley-end', edge: 1, at: [-76, -45] },
  { id: 'north-end', edge: 2, at: [26, -45] },
  { id: 'east-alley', edge: 3, at: [24, -37] },
  // Keep these outer mouths on the connected south street grid. The old
  // positions sat beyond the final paved block and could admit bodies onto
  // isolated clear ground (two high-tier actors had no route back to combat).
  { id: 'southeast-end', edge: 4, at: [36, 43] },
  { id: 'southwest-end', edge: 5, at: [-40, 41.2] },
];
export const l4Emergence: readonly { edge: number; at: P; door?: boolean }[] = [
  { edge: 0, at: [-46, 21] },
  { edge: 0, at: [-42.3, 10.2], door: true },
  { edge: 1, at: [-39.2, -35] },
  { edge: 1, at: [-40, -26] },
  { edge: 1, at: [-46.9, -23], door: true },
  { edge: 1, at: [-42, -15.5], door: true },
  { edge: 2, at: [-18, -38.4] },
  { edge: 2, at: [-30, -38] },
  { edge: 2, at: [-30, -21.2], door: true },
  { edge: 2, at: [-13.7, -23.2], door: true },
  { edge: 3, at: [13.4, -3] },
  { edge: 3, at: [13, -20] },
  { edge: 3, at: [13, 14] },
  { edge: 3, at: [2, -9], door: true },
  { edge: 3, at: [-0.1, -17.5], door: true },
  { edge: 4, at: [-5.5, 42.6] },
  { edge: 4, at: [-14, 40] },
  { edge: 4, at: [0.9, 18.8], door: true },
  { edge: 4, at: [-0.1, 33.5], door: true },
  { edge: 5, at: [-23, 42.6] },
  { edge: 5, at: [-36, 40] },
  { edge: 5, at: [-44.9, 27.1], door: true },
  { edge: 6, at: [50.5, -37.4] },
  // Outer street ends keep every edge eligible from every courier position in
  // the camp. SpawnDirector still applies its live frustum + 6 m guard.
  ...l4OffscreenMouths.map(({ edge, at }) => ({ edge, at })),
];
/** War-0 runners use the closest out-of-view shoulder outside the west wire. */
export const l4War0Mouth: P = [-37.5, 14];
/** Follow-up groups approach the wall from the surrounding streets, then use
 * the physical breaches. Reception tent flaps are never infected sources. */
export const l4BreachApproaches = [
  ...[-12, -4, 8, 16].map(z => ({ side: 'west' as const, at: [l4.perimeter.x0 - 3, z] as P })),
  ...[-22, -18.6, -15].map(x => ({ side: 'north' as const, at: [x, l4.perimeter.z0 - 3] as P })),
  ...[-32, -24, -16].map(x => ({ side: 'south' as const, at: [x, l4.perimeter.z1 + 3] as P })),
];
/** Fairhaven's own parked cars that are real vehicles (E09): the war sets some of them alight (never drivable: the courier is on foot in L4). */
/** Shop frontages whose glass the shockwaves of the line break shatter (live damage): x, z, yaw of the broken-glass decal at the kerb. */
export const l4Glass: readonly (readonly [number, number, number])[] = [
  [3.4, -17.5, Math.PI / 2],
  [3.4, -9, Math.PI / 2],
  [3.4, -1.2, Math.PI / 2],
  [3.4, 18.75, Math.PI / 2],
  [3.4, 33.5, Math.PI / 2],
  [17.6, -25.9, Math.PI / 2],
  [17.6, -8.5, Math.PI / 2],
  [17.6, 8.6, Math.PI / 2],
  [17.6, 25.9, Math.PI / 2],
  [-3, -44.8, 0],
  [12, -44.8, 0],
  [28, -44.8, 0],
  [-12, 39.2, 0],
  [-44, 39.2, 0],
  [26, 39.2, 0],
  [-30, -22.6, 0],
];
/** Street fires lit at the line break (L4Spectacle.fires, the first `l4.collapse.fires`). They burn all level, so every lit
 * spot stays at least 4 m off the escape street (the burning-car rule in war/collapse.ts). g-headless-qa: the second spot
 * was (-6, 31), 2 m beside the street right after its checkpoint; the courier stepping round the obstacle at (-4, 33.8)
 * walked into it (burning: 35 HP/s for 4 s), 125-331 HP per escape in 4 of 6 headless bot runs. */
export const l4FireSpots: readonly P[] = [
  [7, -24],
  [-11.5, 33],
  [17, 20],
  [-18, -30],
  [30, -36],
  [8, 42],
];
/** Post-collapse street homes (x, z, size, optional reserved slots): out-of-view emergence or existing stragglers arriving on foot under the same cap. */
export const l4CollapseGroups: readonly (readonly [number, number, number, number?, L4EncounterKind?])[] = [
  [l4.collapse.egress[0], l4.collapse.egress[1], 2, 2],
  // Side-street pairs remain outside the protected Lakeshore corridor, with the full road open beside them.
  [20, 54, 2],
  [42, 54, 2, 2],
  [-84, -39.5, 3, 2],
  [-46, -37.4, 3],
  [-24, -37.4, 4, 2],
  [-4, -37.4, 4, 2],
  [18, -37.4, 4],
  [38, -37.4, 3],
  [50, -22, 4, 2],
  [50, -6, 4],
  [50, 12, 3, 2],
  [-46, 44, 3],
  [-20, 44, 4],
  [4, 44, 4],
  [26, 44, 3],
  [45, 44, 4],
  [58, 44, 3],
  [62, 28.6, 3],
  // PO 2026-11-11 ("tons of tough zombies, add encounters on the street north"): authored street fights use reachable homes beside the route, leaving the sidewalk open for the courier. Same zombies as everywhere (no stat change): only count, mix and placement. Indices 18..20 are stable. No reserved slots (they would shrink the war's room during the hold); in the collapse they draw on the live cap directly.
  // 'heavy': heavies + riot/firefighter, the street holds them in the open crossing between the block fronts;
  // 'alpha': the first body is an Alpha, escorted by the same heavy-rich mix.
  [-48, -39, 5, 0, 'heavy'],
  // g-l4-cellar-groups (PO 12-16 "the radar shows zombies, but they are somehow locked in a house"): at (-60, -20) the Alpha group
  // waited in the yard behind the brick row, which is solid since the building-collision bake; it never saw the courier on
  // Harbor Street. Now at the mouth of the same side lane, in straight view of Harbor Street and 9 m off the route.
  [-56.5, -29.5, 4, 0, 'alpha'],
  [48.5, -14, 5, 0, 'heavy'],
  // r41-l4chase (r38-vqa P2: "L4 north street can be outrun ... sprinting gets her from the plaza exit to the cellar in 18 s"): a fourth fight waits beside the cellar approach rather than on its sidewalk; a sprinting courier still has to react to the group. Index 21 is stable.
  // g-l4-cellar-groups: at (-60, -57) the group stood in the yard behind the arcade shops (solid since the building-collision
  // bake), 17 m from the route with no sight line; it never engaged. Now in the side lane north of Harbor Street with a clear line
  // to the cellar approach (x -64..-79), 12 m off the route and 7 m behind the Alpha group.
  [-61.5, -26.5, 4, 0, 'heavy'],
  // PO 2026-12-17 ("Get the key ... bottom right side of the map, so the user needs to walk and fight more Zombies on the way"): a
  // heavy fight comes in off the east edge at the abandoned armoury truck on Lakeshore east. Index 22 is stable.
  [79, 48.5, 4, 0, 'heavy'],
];
/** Soldier pockets of the collapse (hold, engaged) with the infected that rush them, along the two routes. */
export const l4Pockets: readonly { at: P[]; foes: P }[] = [
  {
    at: [
      [24, -36.8],
      [26.4, -37.6],
      [28.8, -36.6],
    ],
    foes: [8, -38],
  },
  {
    at: [
      [40, 42.8],
      [42.6, 43.8],
      [38.4, 44.4],
    ],
    foes: [22, 44],
  },
];

/** Rear truck clears the unloading bus's tail before drawing into its bay, with no arrival teleport. */
export function l4ConvoyPose(pts: ReturnType<typeof l4Route>, at: number, index: number, stop: number): ReturnType<typeof l4RoutePose> {
  const pose = l4RoutePose(pts, at);
  if (l4.convoy.vehicles[index].id === 'truck-2') {
    const xT = Math.max(0, Math.min(1, 1 - (stop - at) / 5)),
      zT = Math.max(0, Math.min(1, 1 - (stop - at) / 12));
    pose.x += l4RearTruckParkOffset.x * xT * xT * (3 - 2 * xT);
    pose.z += l4RearTruckParkOffset.z * zT * zT * (3 - 2 * zT);
    const dx = dCos(pose.yaw) + (l4RearTruckParkOffset.x * 6 * xT * (1 - xT)) / 5;
    const dz = -dSin(pose.yaw) + (l4RearTruckParkOffset.z * 6 * zT * (1 - zT)) / 12;
    pose.yaw = -dAtan2(dz, dx);
  }
  return pose;
}
/** Remaining street-route distance, including the approach to its nearest leg; optionally writes the next turn for the minimap. */
export function l4CellarDistance(p: { x: number; z: number }, next?: { x: number; z: number }): number {
  const route = l4.finale.route;
  let nearest = Infinity,
    guidanceDistance = Infinity,
    remaining = 0,
    tail = 0;
  for (let i = route.length - 1; i > 0; i--) {
    const [ax, az] = route[i - 1],
      [bx, bz] = route[i],
      dx = bx - ax,
      dz = bz - az,
      length = dHypot(dx, dz);
    const t = Math.max(0, Math.min(1, ((p.x - ax) * dx + (p.z - az) * dz) / (length * length)));
    const d = dHypot(p.x - ax - t * dx, p.z - az - t * dz);
    if (d < nearest) {
      nearest = d;
      remaining = d + (1 - t) * length + tail;
    }
    // A courier within half a metre of a junction has reached its turn. Keep
    // the later leg on near ties; centimetres of sidewalk offset must not
    // keep pointing backward to a corner that the movement controller reached.
    if (next && d < guidanceDistance - 0.5) {
      guidanceDistance = d;
      next.x = bx;
      next.z = bz;
    }
    tail += length;
  }
  return remaining;
}
