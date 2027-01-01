export { l5Anchors } from './anchors';
/**
 * Level 5 "Aftermath" tuning table (specs/epic-23-level-5-aftermath.md sections 4 and 5; the PO document wins). Data only.
 * Same city as L4 (D-FAIR, world metres, origin at the map centre, X east, Z south), hours later, at sunset: the W5 twin of the
 * layout, no soldiers or civilian crowds, scattered infected, five hidden survivors and the Metro as the destination.
 * Times in seconds, speeds in m/s. Every number is read by the L5 controller, the survivor follower, bots and tests.
 */
import { l5Metro, l5Survivors } from '../../content/districts/fairhaven/aftermath';
export {
  l5DroppedWeapons,
  l5Fires,
  l5Metro,
  l5Survivors,
  wreckDoorway,
  type L5Cover,
  type L5Survivor,
  type WreckDoor,
} from '../../content/districts/fairhaven/aftermath';
import type { HidingPlaces } from '../../sim/outbreak/hiders';
import { survivorFollow } from '../../data/survivorRoster';
import { dHypot } from '../../core/deterministicMath';

type P = readonly [number, number];

export const l5WeaponPickup = 'weapon.shotgun' as const;
export const l5 = {
  /** Beat 1: caption, then ~10 s without an objective, then "Look for anyone still alive". */
  emerge: {
    interactS: 1.0,
    objectiveAfterS: 10,
    /** PO #33: the 150 m cellar-to-street jump hides behind a black dip: fade out, move while black, fade in. */ fadeOutS: 0.4,
    fadeHoldS: 0.25,
    fadeInS: 1,
  },
  /** The five survivors: stand-to-interact time and reach, sign-of-life cues (heard within 25 m, never beyond 30 m), the direction ping. */
  survivors: { interactS: 1.0, reachM: 2.5, cueRangeM: 25, cueMaxM: 30, cueEveryS: 7, pingS: 4, count: 5 },
  /** Followers (E08 escort follow without a fail state): 2-5 m behind, run slower than the player and every infected. */
  follow: survivorFollow,
  /** Scattered street infected (singles, occasional pairs), and the cap. */
  infected: { start: 150, maxGroup: 2, cap: 150, leashM: 14 },
  /** First rescue (PO 11-10): no street infected start in a pocket round the first survivor (Mia) and the second (Okafor), nor in a corridor cellar -> Mia -> Okafor. The rest of the level is unchanged; the free slots are not re-spent (road space at 4 m spacing is used up), so the start population is `start` minus the pocket's share. */
  firstRescue: { route: ['mia', 'okafor'] as readonly string[], pocketM: 28, secondPocketM: 22, corridorM: 9 },
  /** L5-05 (PO: "I can just walk, pick up the survivors and walk away"): a courier who stands still during the search is found.
   * After `afterS` within `moveM` of one spot, the `count` nearest reachable street infected pursue her; again every `everyS` while she stays. */
  /** A few who never got to the Metro, in ones and twos along the search. */
  hiding: {
    most: 4,
    places: [
      { at: [-34.5, -4], who: ['bold', 'sociable'] },
      { at: [-42.5, 3.5], who: ['bold', 'sociable'] },
      { at: [-37, 14], who: ['bold', 'sociable', 'timid'] },
      { at: [-46, 22], who: ['bold', 'sociable'] },
      { at: [-46, 30], who: ['bold', 'sociable'] },
      { at: [-50, 36.5], who: ['bold', 'sociable', 'timid'] },
      { at: [-40, 41.5], who: ['bold', 'sociable'] },
      { at: [-33, 43], who: ['bold', 'sociable'] },
      { at: [-26.5, 41.5], who: ['sociable', 'timid'] },
      { at: [-18, 35], who: ['bold', 'sociable'] },
      { at: [-15, 19.5], who: ['bold', 'sociable', 'timid'] },
      { at: [-14.5, 15], who: ['bold', 'sociable'] },
      { at: [-3.9, 7.6], who: ['bold', 'sociable'] },
      { at: [5.7, 7.7], who: ['bold', 'sociable', 'timid'] },
      { at: [8, 5], who: ['bold', 'sociable'] },
      { at: [9.5, 20], who: ['bold', 'sociable'] },
      { at: [8.5, 38.5], who: ['bold', 'sociable'] },
      { at: [21, 35], who: ['bold', 'sociable'] },
      { at: [28.6, 38.4], who: ['bold', 'sociable', 'timid'] },
      { at: [37, 38.5], who: ['bold', 'sociable'] },
      { at: [44, 41], who: ['bold', 'sociable'] },
    ],
  } as HidingPlaces,
  idleCall: { afterS: 4, everyS: 20, count: 2, moveM: 4, rescueM: 6, busyM: 6, spawnM: [18, 26] as const, maxSpawned: 6 },
  /** L5-05 (same PO quote; competent runs measured 1.2–3.4 attack starts/min, the bot shot every lone street infected first): once
   * Mia is found, every `everyS` a pack of `count` searchers comes for the courier from off screen (idleCall.spawnM), moving or not,
   * unless `count` infected are already within `busyM`. At most `maxSpawned` over the search. */
  searchCall: { everyS: 24, count: 3, busyM: 10, maxSpawned: 18 },
  metro: l5Metro,
  /** Sunset gloom ramp: sun intensity factor from 1 to `endFactor` over the story (time share and the share of survivors accounted for). */
  gloom: { rampS: 240, endFactor: 0.5 },
  /** Ambience only until the first survivor is found; preserve the existing L5 recording. */
  audio: { quietDb: -24 },
  medkits: {
    heal: 40,
    positions: [
      [45.5, 20],
      [30, -37.2],
      [-4, -37.2],
      [-22, 15],
      [-30.5, -2],
      [-44, 39.4],
      [58, 42.5],
    ] as readonly P[],
  },
  checkpoints: ['outside', 'survivor-1', 'survivor-2', 'survivor-3', 'survivor-4', 'survivor-5'] as const,
} as const;

/** A late west-street arrival joins the search just before its first sustained encounter. */
export const l5SearchRunner = { at: [-37, 24] as P, delayS: 38 };

/** The L4 end loadout (specs/epic-23 AC12): axe and bat on the left, the machine gun, the handgun and the kick on the right. */
export const l5Loadout = { left: ['weapon.fire-axe', 'weapon.bat'], right: ['weapon.army-mg', 'weapon.handgun', 'weapon.kick'] } as const;

/** The runner formerly near the new cellar exit patrols Lakeshore instead, keeping the relocated opening quiet.
 * Fixed infected starts are scattered in singles with a few authored pairs; low tier takes the first 100. */
const l5AuthoredWanderers: readonly { at: P; n: number; alpha?: boolean; archetype?: string }[] = [
  { at: [18, -50], n: 2 },
  { at: [-56, 22], n: 1 },
  { at: [11, 28], n: 2, archetype: 'infected.butcher' },
  { at: [-22, 10], n: 1 },
  { at: [44, 36], n: 1, alpha: true },
  { at: [22, -37.4], n: 1 },
  { at: [-26, 40], n: 2 },
  // PO 11-10 ("I cannot rescue my 1st survivor"): the stretch from the cellar to Mia (first survivor) holds no authored group; the Alpha and the pair that stood there moved east to the middle of the level.
  { at: [4, -50], n: 1, alpha: true },
  { at: [2, 43.6], n: 1 },
  { at: [14, -2], n: 1 },
  { at: [-12, 18], n: 1 },
  { at: [44, -36.4], n: 2 },
  { at: [-6, -37.4], n: 1 },
  { at: [10, 13], n: 1 },
  // PO 10-20 ("L5 feels quite empty"): retain these nine original lone shamblers.
  { at: [52, -37.4], n: 1 },
  { at: [36, -37.4], n: 1 },
  { at: [-12, 43.6], n: 1 },
  { at: [40, 28.5], n: 1 },
  { at: [14, -24], n: 1 },
  { at: [-60, 43], n: 1 },
  { at: [-4, 28], n: 1 },
  { at: [24, 43.6], n: 1 },
  { at: [-40, -20], n: 1 },
];
// Interleave singles along the street bands so the population is spread across the reachable city. Skip the
// cellar, authored starts and survivor hiding spots; post-snap spacing keeps added singles distinct from one another.
const l5StreetBands = [-50, -37.4, -24, -12, 2, 14, 28, 43.6];
const l5StreetColumns = [-68, -56, -40, -26, -12, 2, 14, 28, 44, 58, 66];
const l5ProtectedSpots: readonly P[] = l5AuthoredWanderers.flatMap(g =>
  Array.from({ length: g.n }, (_, k) => [g.at[0] + k * 2.5, g.at[1] + k * 1.5] as P),
);
const l5StreetSingles = [
  ...Array.from({ length: 296 }, (_, i) => {
    const n = (i * 73) % 296,
      row = Math.floor(n / 37),
      col = n % 37;
    return { at: [-76 + col * 4, l5StreetBands[row]] as P, n: 1, spread: true };
  }),
  ...Array.from({ length: 264 }, (_, i) => {
    const n = (i * 53) % 264;
    return { at: [l5StreetColumns[Math.floor(n / 24)], -48 + (n % 24) * 4] as P, n: 1, spread: true };
  }),
  ...Array.from({ length: 296 }, (_, i) => {
    // A second street lattice fills legal gaps left by shell/spacing rejection;
    // the same 100/150 quota and four-metre separation still apply.
    const n = (i * 73) % 296,
      row = Math.floor(n / 37),
      col = n % 37;
    return { at: [-74 + col * 4, l5StreetBands[row]] as P, n: 1, spread: true };
  }),
  ...Array.from({ length: 264 }, (_, i) => {
    const n = (i * 53) % 264;
    return { at: [l5StreetColumns[Math.floor(n / 24)], -46 + (n % 24) * 4] as P, n: 1, spread: true };
  }),
].filter(({ at }) => l5ProtectedSpots.every(p => dHypot(p[0] - at[0], p[1] - at[1]) >= 8));
const l5RescueStreetSingles = l5Survivors.flatMap(s =>
  [-1, 1].map(side => ({ at: [s.ringAt[0] + side * 4.5, s.ringAt[1]] as P, n: 1, spread: true })),
);
export const l5Wanderers: readonly { at: P; n: number; alpha?: boolean; archetype?: string; spread?: boolean }[] = [
  ...l5AuthoredWanderers,
  ...l5RescueStreetSingles,
  ...l5StreetSingles,
];

/** Fires still burning (E27 hazards: flame cards, ground light and a smoke column) and smoke columns of fires deep inside blocks. */
