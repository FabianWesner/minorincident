/**
 * Level 3 "The Police Collapse" tuning table (specs/epic-21-level-3-the-police-collapse.md, section 5). Data only.
 * Coordinates are world metres on D-CORRIDOR (origin at the map centre, X east, Z south). The corridor runs west -> east:
 * the police bridgehead and station yard at the west end, the army checkpoint at the east end (layouts/D-CORRIDOR/layout.py).
 * Progress is the X coordinate. Times in seconds, speeds in m/s. Every number is read by the L3 controller, bots and tests.
 */
import { policeAllies } from '../../data/allyRoster';

type P = readonly [number, number];
const l3PopulationScale = 1;
/** Count produced by L3's single authored population scale. */
export const l3PopulationCount = (count: number): number => Math.round(count * l3PopulationScale);
export const l3PopulationRange = (counts: readonly number[]): number[] => counts.map(l3PopulationCount);
/** PO 2026-10-11: checkpoint compound translated east, preserving its internal layout. */
export const l3WeaponPickup = 'weapon.handgun' as const;
export const l3ArmyOffset = 76;
export const l3 = {
  populationScale: l3PopulationScale,
  /** Section 5.1: the corridor. Streets are E-W lines (z); segments are X ranges of the corridor proper. */
  map: {
    streets: { blvd: -28, commerce: 0, oak: 28 } as Record<'blvd' | 'commerce' | 'oak', number>,
    /** Corridor entrance (yard gate) -> On-ramp Road; S1 / S2 / S3 boundaries. */
    corridor: [-126, 128] as P,
    segments: [
      [-126, -40],
      [-40, 50],
      [50, 128],
    ] as readonly P[],
    /** Entrance to the army compound; the rendezvous ring further inside ends the level. */
    zoneX: 140 + l3ArmyOffset,
    /** Station yard fence (the "inside" of the 8-inside fallback rule). */
    yard: { x0: -160, x1: -126, z0: -22, z1: 22 },
  },
  /** Beat 1-2: free movement, then the handgun at the armory table. The attack follows the pickup, or starts anyway. */
  armory: { interactS: 0.6, attackAfterS: 5, attackLatestS: 40, briefingAtS: 2 },
  /** Section 5.5: waves from three directions (river path, Boulevard, Oak Avenue); first-of fallback rule. */
  attack: {
    /** Nobody comes into being nearer to her than this, metres; a wave member tries this many of his direction's places. */
    emergence: { exclusionM: 25, pressureExclusionM: 15, waveClearM: 12, waveSources: 3 },
    /** PO 2026-11-29 ("Amount of Zombies in L3 is too high. Let's cut by 50%."): every corridor count is halved
     * (residents, S1 budget/preload, horde, spills, pressure, finale packs); the station opening (waves, door share) and the live caps
     * stay (PO same day: "level three style is good, keep it as is" about the start; halving the waves left the yard fight harmless). */
    /** PO 2026-12-31 (station fight: "Yes, make it bigger"): 25 / 35 / 20, was 15 / 25 / 35 since PO 2026-11-07 ("Far too many Zombies",
     * before that 30 / 60 / 100). Both quality tiers use the same waves. */
    waves: [
      { atS: 0, count: 25 },
      { atS: 14, count: 35 },
      { atS: 40, count: 20 },
    ] as readonly { atS: number; count: number }[],
    fallback: { defenseS: 60, turned: 3, inside: 8 },
    /** Seconds between two emergences of one wave at one direction (they string out instead of a single blob). */
    staggerS: 0.1,
    /** PO 2026-10-12 ("don't cluster Zombies, let they come from all directions"): each wave streams in over this many seconds
     * from five directions. Exactly one fifth of the attackers comes from the station door; low-tier floors scale with the smaller
     * low-quality waves. Total counts stay fixed. */
    streamS: 18,
    /** How long those who come up Commerce and Oak run from their corner to the gate: the first of them set out this long before the alarm. */
    approachS: 5,
    stationShare: 0.2,
    /** PO 2026-12-31 ("make it bigger. More room and a larger fight at the station"): the street gate is shut and holds the street
     * crowd in front of the police line. It goes down under `crowd` infected within `leanM` of it, between `earliestS` and `latestS` after
     * the alarm; the burning wreck goes up (`blast`) as it falls, and the officers east of `frontX` then fall back to `secondLine`.
     * Until then they fire into it one after another: the first from `volleyFrom` infected, each further one from `volleyStep` more. */
    gate: {
      crowd: 28,
      volleyFrom: 6,
      volleyStep: 5,
      /** PO 2026-12-31 (the fight must not be harmless): this many front officers have eyes for the gate only, not for the yard behind them. */
      gateOnly: 3,
      leanM: 3,
      earliestS: 17,
      latestS: 25,
      frontX: -132,
      blast: { def: 'explosion.vehicle-tank', x: -121, z: -4.2 },
      secondLine: [
        [-136.2, -4],
        [-136.6, 4.4],
        [-137.4, -1.6],
        [-137.6, 1.8],
      ] as readonly P[],
    },
    stationMinimum: [3, 5, 4] as readonly number[],
    /** How many of each wave come round the truck in the yard. */
    yardCover: [5, 3, 5] as readonly number[],
    /** How many of each wave run in from the open south side past the officers. They and those round the truck prefer the courier by
     * `courierBiasM`: backing away does not get her out of the fight. */
    runners: [5, 2, 6] as readonly number[],
    /** The first of each wave's street crowd come straight up the street in front of the gate: they are in the picture within 2 s. */
    gateFirst: [4, 0, 0] as readonly number[],
    runnerFrom: [
      [-131, 25],
      [-129, 27],
      [-133, 27],
      [-131, 29],
    ] as readonly P[],
    courierBiasM: 12,
    /** Stream front-loading (time ~ (i/n)^streamFront): about a quarter of a wave is out within 2 s, so the alarm shows a fight at once. */
    streamFront: 3,
    /** Brief l3-polish (alarm: first infected on screen at 5.8 s; the street fights at the east gate sat just outside the close
     * frame): while the station attack runs and the courier is in the yard, the camera pulls back by this factor (eased). */
    viewScale: 1.5,
  },
  /** Section 5.4: allied fighters v2 (police with handguns, a following squad). */
  /** PO 2026-10-12: "reduce the power of the gun by 50% for the police (not for the player)". Applied to every police gun in L3
   * (station posts and the squad); the courier's weapons and the army checkpoint (riflemen, mounted gun) are untouched. */
  allyDamageScale: 0.5,
  officers: {
    /** PO 2026-11-09: "2x more health for police" (was 100). Zombie numbers unchanged. */
    hp: 200,
    gun: { damage: 15, shotS: 1 / 1.5, rangeM: 22, nearM: 15, hitNear: 0.6, hitFar: 0.25 },
    /** The squad follows 3-8 m around/behind the courier; running beyond its band is a regroup order. */
    squad: {
      gun: { damage: 25, shotS: 0.35, rangeM: 22, nearM: 15, hitNear: 0.85, hitFar: 0.55 },
      s1HitNear: 0.9,
      size: 4,
      minFollowM: 3,
      maxFollowM: 6,
      engageM: 18,
      leashM: 8,
      separatedM: 40,
      separatedS: 3,
      moveMs: 6.2,
      slowerMs: 0,
      breakoutS: 12,
      /** The crowd closes behind the running courier: an officer who breaks free gets time to catch up (L3-06). One who is `pressOnM`
       * behind her no longer stops for baton blows: at the on-ramp each stop let the crowd close in front of him, and he never caught up. */
      breakFree: { graceS: 3, beyondM: 8, pressOnM: 9 },
    },
    moveMs: 3.6,
  },
  /** Section 5.10: soldiers at the army checkpoint cover the last 20 m before the zone line. */
  /** The riflemen use `gun` (spec rifles); the mounted gun is one HMG gunner (l4.soldiers.hmg, anchor l3-hmg) in the sandbag nest at the line. */
  soldiers: {
    deckY: 4.26,
    count: 8,
    hp: policeAllies.hp,
    gun: policeAllies.gun,
    coverM: 20,
  },
  /** Section 5.3: each gunshot is a loud event for non-chasing infected within 20 m. */
  /** PO 2026-11-07 ("The gun should not let Zombies fall back (that's why they cannot catch up)"): the courier's handgun no
   * longer staggers what it hits (was 0.25 s per hit at 3 shots/s, which froze pursuers and cancelled their windups). */
  gunfire: { radiusM: 20, holdS: 6, minGapS: 0.5 },
  /** Section 5.6: pre-populated wanderers per segment (groups: x, street, size), forward pressure, caps. */
  density: {
    /** PO 2026-10-12 set five times every L3 encounter (x25); PO 2026-11-07 ("Far too many Zombies. The police crew that should
     * follow me has zero chance to survive"): x12 / x10 / x18 per segment, so the authored residents per segment are 125 / 240 / 710
     * (incl. the 2 x 60 horde), and the live median near the courier still rises from S1 to S3 under the lower caps (L3-08). */
    streetMultiplier: [6, 5, 9] as readonly number[],
    targets: [63, 120, 355] as readonly number[],
    groups: [
      // S1 (x -126..-40): about 10, spread thin; the squad shoots most of them.
      [
        [-98, 'blvd', 2],
        [-84, 'oak', 2],
        [-70, 'commerce', 2],
        [-60, 'blvd', 2],
        [-48, 'oak', 2],
      ],
      // S2 (x -40..50): about 25 in groups of 3-4 on the walking lines (wrecks and the jam split the Boulevard ones).
      // Orchestrator 10-13: Boulevard has 100 rather than 200 residents; the other 100 remain on Commerce.
      [
        [-30, 'commerce', 5],
        [-22, 'blvd', 2],
        [-8, 'oak', 3],
        [2, 'commerce', 4],
        [10, 'blvd', 1],
        [22, 'oak', 3],
        [30, 'commerce', 5],
        [44, 'blvd', 1],
      ],
      // S3 (x 50..128): about 40: one dense cluster per street (7) staggered along the corridor, plus groups between them.
      // PO 10-09: the clusters of 8 are two waves of 4 about 14 m apart (a lull to back off, take the medkit and set up), not one blob.
      [
        [146, 'commerce', 2],
        [174, 'commerce', 2],
        [199, 'commerce', 2],
        [62, 'commerce', 4],
        [76, 'commerce', 4],
        [86, 'commerce', 3],
        [92, 'blvd', 3],
        [80, 'blvd', 3],
        [58, 'blvd', 2],
        [70, 'oak', 4],
        [82, 'oak', 4],
        [92, 'oak', 3],
      ],
    ] as readonly (readonly (readonly [number, 'blvd' | 'commerce' | 'oak', number])[])[],
    /** Detour mouths (the cross street at x -13.75 from Oak across Commerce into the Boulevard around the wreck lines) kept clear of clusters. */
    mouth: {
      mouths: [
        [-13.75, 'blvd'],
        [-13.75, 'commerce'],
        [-13.75, 'oak'],
      ] as readonly (readonly [number, 'blvd' | 'commerce' | 'oak'])[],
      clearM: 8,
      shiftM: 16,
    },
    /** A segment is populated (out of view) once the player is this far before its start. */
    populateAheadM: 55,
    /** S1 emergences count returning downed infected as live; retain queued residents for later streets (PO 2026-11-07: per quality tier). */
    s1LiveBudget: 15,
    /** Initial S1 residents while the station fight runs. Remaining authored residents stay queued. */
    s1Preload: 6,
    /** Segment 3 also holds the horde: two packs of 60 (PO 2026-11-07; was 125) at the on-ramp end of two avenues (seeded), streaming west. */
    horde: { packSize: 30, fromX: 72, toX: 132 },
    leashM: 9,
    /** r42 Alpha mix: one Thrower waits on the courier's street at the end of S3. Admitted out of view once the courier is `alphaAheadM` short
     * of it, then pressed at her within `alphaEngageM`. A Brute at x 14 or 66 and a Thrower at x 104 each failed the L3 threat criteria
     * (L3-06 squad >= 2 at the army, L3-11 attacks/min), so L3 carries this one (docs/reports/r42-alphamix). */
    alphas: [{ x: 116, type: 'thrower' }] as readonly { x: number; type: 'brute' | 'thrower' }[],
    alphaAheadM: 36,
    alphaEngageM: 40,
    /** Side streets spill (PO 2026-11-07: 30 / 45, were 50 / 75): a shot within `nearM` of a cross-link in S2/S3 brings `size[seg]` out of the doors along it. */
    /** `policeM`: the spill runs at the nearest squad officer within this distance of the shot (else at the shot). */
    spill: {
      links: [-55, -15, 40, 85] as readonly number[],
      nearM: 14,
      doorM: 16,
      size: [15, 23] as P,
      maxPerLink: 2,
      cooldownS: 18,
      policeM: 25,
    },
    pressure: { idleS: 20, everyS: 10, count: [13, 38] as P, behindM: [15, 35] as P },
    /** Brief l3-finish (PO 10-12 "so they have a chance against the policeman group"): during the station attack, infected
     * choosing a target count the courier this many metres farther away, so the 5x waves press the police line first. */
    playerBiasM: 4,
    /** Infected far behind the furthest progress line and out of view leave the director's books (cap headroom). */
    retireBehindM: 35,
    /** Live infected cap (PO 2026-11-07; was 200). One cap for both quality tiers since F3 (D0: LOW only renders less). */
    caps: 140,
  },
  /** Chase through the last 75 m: side-street packs follow the courier into the army line. */
  finale: {
    startX: 65,
    packs: [
      [72, 20],
      [94, 30],
      [116, 38],
    ] as readonly P[],
    rescueX: 174,
    sources: [
      [163, -4],
      [163, -3],
      [163, -2],
      [165, -3],
      [165, -2],
      [165, -1],
      [167, -1.5],
      [167, 0],
      [167, 1.5],
    ] as readonly P[],
    farSources: [
      [126, -3],
      [126, 0],
      [126, 3],
      [129, -3],
      [129, 0],
      [129, 3],
    ] as readonly P[],
    chaseS: 90,
    surge: { stageX: 191, count: 25, maxWaitS: 12 },
    minFightS: 60,
    evacuationS: 15,
    streamS: [0.8, 0.45, 0.2] as readonly number[],
    barrierX: 137.1 + l3ArmyOffset,
    passX: 138.2 + l3ArmyOffset,
    closeS: 0.7,
  },
  /** Section 5.7: medkits (+40 HP, capped, consumed). */
  medkits: {
    heal: 40,
    positions: [
      [-138.6, -6.6],
      // Visible sidewalks on every avenue; 30-35 m between packs, plus relief after the larger clusters.
      ...([-100, -66, -32, 2, 36, 60, 88, 108, 122] as const).flatMap(x =>
        ([-28, 0, 28] as const).map(z => {
          // The jam/bus passing line runs along the kerb: keep packs within walk-over reach before the exposed queues.
          const offset = z === -28 ? (x === 36 || x === 60 || x === 88 ? 4 : 4.4) : 3.4;
          const kitX =
            z === -28 && x === 2 ? -9 : z === -28 && x === 36 ? 29 : z === -28 && x === 88 ? 80 : x === -100 && z === -28 ? x - 1 : x;
          if (z === -28 && x === 2) return [kitX, -23.6] as const;
          return [kitX, z + ((x === -100 && z === -28) || (x === -66 && z === 0) || (x === 36 && z === 28) ? -1 : 1) * offset] as const;
        }),
      ),
      // The turn from the cross street into the Boulevard (real-input death loop, lane l3-finish).
      [-13.75, -12],
      // Last street turn before the longer highway approach: recovery before the exposed ramp, not another attrition retry.
      [131.75, -6],
      [138.75, -0.5],
      [162, -2.6],
      [201, -1.8],
    ] as readonly P[],
  },
  /** One in twenty admitted humans is a sprinter; ordinary stats and recovery are shared. */
  infected: { sprinterEvery: 20 },
  /**
   * PO 10-09: a courier who keeps dying at one spot is not meant to hit the same wall for 20 deaths. From the `fromDeaths`-th death at the same checkpoint on,
   * every respawn thins the infected (living or still waiting at their doors) between `aheadM` metres ahead of the courier by
   * `stepFrac` per death (max `maxFrac`). Hordes and density stay for anyone who plays it through; only a death loop eases.
   */
  mercy: { fromDeaths: 1, stepFrac: 0.5, maxFrac: 0.9, aheadM: [12, 90] as P, behindM: 20, respawnDelayS: 20 },
  checkpoints: ['armory', 'fallback', 'segment-2', 'segment-2b', 'segment-3', 'segment-3b'] as const,
  /** Corridor checkpoints by progress X (taken at the first calm moment after the courier passes the line, see LevelThreeCollapse.calmCheckpoint). */
  checkpointAt: { 'segment-2': -40, 'segment-2b': 8, 'segment-3': 50, 'segment-3b': 92 } as Record<string, number>,
} as const;

/** Named world points authored into the L3 layout copy (resolved through the ordinary mission anchor lookup). */
export const l3Anchors: Record<string, P> = {
  'l3-start': [-155.5, 1.6],
  'l3-armory': [-139.2, -8.4],
  'l3-yard': [-142, 2],
  'l3-gate': [-127.5, 0],
  'l3-zone': [149 + l3ArmyOffset, 0],
  'l3-route': [-120, 0],
  'l3-sergeant': [-140.4, -12],
  // Squad (start near the armory) and the six posts: a line of four behind the sandbags at the street gate, one towards the
  // Boulevard gate across the forecourt, one at the back towards the river (PO 2026-12-31: the station fight is one picture).
  'l3-squad-1': [-141.6, -6.4],
  'l3-squad-2': [-133, -1.5],
  'l3-squad-3': [-133, 1.5],
  'l3-squad-4': [-132, 5],
  'l3-post-1': [-150.4, 3.4],
  'l3-post-2': [-130.2, -1.4],
  'l3-post-3': [-130.2, 1.4],
  'l3-post-4': [-130.3, 4],
  'l3-post-5': [-151.6, -1.6],
  'l3-post-6': [-130.3, -4],
  // Two riflemen on each of four checkpoint watchtower decks.
  'l3-soldier-1': [138.5, -8.25],
  'l3-soldier-2': [138.5, -6.95],
  'l3-soldier-3': [138.5, 6.95],
  'l3-soldier-4': [138.5, 8.25],
  'l3-soldier-5': [138.5, -18.65],
  'l3-soldier-6': [138.5, -17.35],
  'l3-soldier-7': [138.5, 17.35],
  'l3-soldier-8': [138.5, 18.65],
  'photo-l3-station-yard': [-140, 2],
  'photo-l3-station-attack': [-141, -13],
  'photo-l3-squad-strong': [-92, 0],
  'photo-l3-oak-avenue': [-22, 28],
  'photo-l3-commerce-street': [8, 0],
  'photo-l3-grove-boulevard': [18, -28],
  'photo-l3-alone': [96, 0],
  'photo-l3-army-checkpoint': [146, 0],
  // Inner lane: the previous post behind the checkpoint wall had no clear firing line.
  'l3-hmg': [145.5, -1.5],
};
for (const [name, point] of Object.entries(l3Anchors))
  if (name.startsWith('l3-soldier-') || name === 'l3-hmg' || name === 'photo-l3-army-checkpoint')
    l3Anchors[name] = [point[0] + l3ArmyOffset, point[1]];
/** Keep the station framing through the retreat out of the yard, so the escort remains visible while covering the exit. */
export function l3AttackView(world: {
  scenario?: string | null;
  systems: { missions?: { state: { l3?: { phase: string } | null } } | null };
  entities: { get(id: number): { transform: { x: number } } | undefined };
}): boolean {
  return (
    world.scenario === 'L3' &&
    ['attack', 'fallback', 'corridor'].includes(world.systems.missions?.state.l3?.phase ?? '') &&
    (world.entities.get(1)?.transform.x ?? 0) < l3.map.yard.x1 + 12
  );
}

/** Camera distance scale for the rescue pull-out and active army engagement. */
export function l3ViewScale(world: import('../../sim/root/SimWorld').SimWorld): number {
  const player = world.entities.get(1)?.transform,
    state = world.systems.missions?.state.l3;
  if (state?.finaleAt && !state.barrierClosedAt && player && player.x >= 195) return 3.3;
  return l3AttackView(world) ? l3.attack.viewScale : 1;
}
/** Members of station wave `wave` (0..2), as LevelThreeCollapse.startAttack admits them (acceptance tooling). */
export function l3WaveCount(wave: number): number {
  return l3PopulationCount(l3.attack.waves[wave].count);
}
/** Street of a world point (nearest street line), for population, forced-street bots and dressing tests. */
export function l3Street(z: number): 'blvd' | 'commerce' | 'oak' {
  return z < -14 ? 'blvd' : z > 14 ? 'oak' : 'commerce';
}
/** Segment index (0..2) of an X coordinate inside the corridor, -1 before it, 3 past it. */
export function l3Segment(x: number): number {
  const s = l3.map.segments;
  return x < s[0][0] ? -1 : x < s[0][1] ? 0 : x < s[1][1] ? 1 : x < s[2][1] ? 2 : 3;
}

/** Persistent wreck smoke along the three street sightlines. These are
 * authored visual sources, separate from damaging ground fires. Alternating
 * frontages leave two distinct columns in the close street framing too. */
export const l3SmokePlumes = [
  ...Object.values(l3.map.streets).flatMap(street =>
    Array.from({ length: 273 }, (_, i) =>
      [-1, 1].flatMap(side =>
        [1, 2, 3, 4, 6].map(distance => ({ x: -128 + i + side * 2, z: street - side * distance, baseY: 0.25, size: 1 + (i % 3) * 0.04 })),
      ),
    ).flat(),
  ),
  // Station/On-ramp roads, Elm/Pine Cross and the three narrow mid-block alleys.
  ...[-120, -55, 40, 128, -90, -15, 85].flatMap(street =>
    Array.from({ length: 57 }, (_, i) =>
      [-1, 1].map(side => ({
        x: street - side * ([-90, -15, 85].includes(street) ? 0.8 : 2),
        z: -28 + i + side * 2,
        baseY: 0.25,
        size: ([-90, -15, 85].includes(street) ? 1.1 : 0.88) + (i % 3) * 0.04,
      })),
    ).flat(),
  ),
];
