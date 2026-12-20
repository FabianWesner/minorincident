/**
 * Natural motion timings and the fall model calibration (PO 2026-12-19: "people, when they fall down, will take more time
 * to get up on their knees. These things need to be obeyed." / "people might fall in other directions than before" /
 * "when they fall down, I want the right collision"). ONE table that the simulation (knockdown, get-up, fall landing) and
 * presentation (clip spans, physics convergence) both read, so the animation and the sim can never disagree.
 *
 * Sources: Astra's motion workbench, /Users/wesner/Workspace/mi-motionstudio (REPORT.md rounds 3-5, CONCEPT.md sections
 * 1, 2, 9; lab/out/R3rise.json, R3force.json, R3deaths.json, R4matrix.json, R5deaths.json). Values are seconds / metres;
 * the sim converts with `ticks()`. Uniform for every actor of a kind (no level values).
 */

/**
 * Knockdown to standing for a human body (courier, civilians, police, soldiers, humanoid infected). R3 "What raises the
 * courier": hands carry the load 1.45-1.90 s after the knockdown, knees 2.12-2.54 s, feet only from 3.30 s; R4 final
 * stance contacts after 4.18 s. R3/R4 landings converge at 0.65-0.68 s.
 */
export const humanKnockdown = {
  /** Impact to the body on the ground (landing deadline). */
  fallS: 0.65,
  /** On the ground before the push-up starts (a knockdown that is not a down). */
  groundS: 0.8,
  /** Get-up phases from lying: pushing onto the hands, on the knees, standing up. */
  handsS: 0.45,
  kneesS: 0.64,
  standS: 1.64,
} as const;
/** Full get-up from lying: 2.73 s (was 1.3 s for an infected recovery). */
export const getUpS = humanKnockdown.handsS + humanKnockdown.kneesS + humanKnockdown.standS;
/** Knockdown impact to standing: 4.18 s (was 0.8-1.5 s: 48-90 ticks authored per move). */
export const knockdownS = humanKnockdown.fallS + humanKnockdown.groundS + getUpS;
/** Movement allowed during the get-up phases (multiplier of the body's speed): on the hands none, on the knees a slow
 * crawl, standing up a stagger. No attack before the body stands. */
export const getUpGait = { hands: 0, knees: 0.3, stand: 0.5 } as const;
/** Losing the second leg: the body falls and starts to pull itself on its arms after this (fall + brace onto the hands). */
export const crawlStartS = humanKnockdown.fallS + humanKnockdown.handsS + 0.35;

/**
 * Fall model: hip travel (m) from the pre-hit pose to the landing, by blow family. Calibrated on R3force (same infected,
 * gait and seed: fist 0.16 stagger, bat 0.76, axe 0.84, shotgun 1.09, explosion 1.76) and R5 lethal head destinations
 * (axe 0.043, pistol 0.084, bat 0.68, shotgun 1.38, blast 1.91). A seeded factor `spread` varies each landing.
 */
export type FallFamily = 'light' | 'blunt' | 'kick' | 'chop' | 'slash' | 'pistol' | 'rifle' | 'shotgun' | 'blast' | 'vehicle' | 'creature';
export const fallTravelM: Readonly<Record<FallFamily, number>> = {
  light: 0.3,
  blunt: 0.72,
  kick: 0.9,
  chop: 0.84,
  slash: 0.5,
  pistol: 0.1,
  rifle: 0.3,
  shotgun: 1.2,
  blast: 1.85,
  vehicle: 2.5,
  creature: 0.5,
};
/** An axe head kill folds straight down (R5: 4.3 cm). */
export const chopHeadKillM = 0.05;
/** Families by action id; absent ids fall back by damage type (melee blunt, bullet pistol, explosive blast). */
export const fallFamilyOf: Readonly<Record<string, FallFamily>> = {
  'weapon.fists': 'light',
  'weapon.knife': 'light',
  'weapon.kick': 'kick',
  'weapon.bat': 'blunt',
  'weapon.nail-bat': 'blunt',
  'weapon.crowbar': 'blunt',
  'weapon.police-baton': 'blunt',
  'weapon.shovel': 'blunt',
  'weapon.fire-axe': 'chop',
  'weapon.machete': 'slash',
  'weapon.katana': 'slash',
  'weapon.pistol': 'pistol',
  'weapon.handgun': 'pistol',
  'weapon.nail-gun': 'pistol',
  'weapon.smg': 'rifle',
  'weapon.assault-rifle': 'rifle',
  'weapon.army-mg': 'rifle',
  'weapon.machine-gun': 'rifle',
  'weapon.rotary-minigun': 'rifle',
  'weapon.hunting-rifle': 'rifle',
  'weapon.shotgun': 'shotgun',
};
export const fallModel = {
  /** Seeded travel factor range and heading jitter (radians). */
  spread: [0.8, 1.2] as const,
  headingJitter: 0.3,
  /** Share of the victim's own velocity carried into the fall (m per m/s): a running body keeps going. */
  momentumS: 0.35,
  /** Shotgun travel at its full value up to `shotgunFullM`, down to `shotgunFarFactor` at `shotgunFarM`. */
  shotgunFullM: 3,
  shotgunFarM: 10,
  shotgunFarFactor: 0.35,
  /** Crawling or lying bodies barely travel. */
  proneFactor: 0.2,
  /** Wall contact: share of the blocked remainder that rebounds along the reflected direction, and its cap (m). */
  restitution: 0.3,
  reboundMaxM: 0.35,
  /** Probe half-angle (radians) used to fit the wall plane for the contact normal. */
  probeAngle: 0.35,
  /** A standing figure the falling body runs into is bumped: shove (m) and stagger (s). */
  bumpM: 0.3,
  bumpS: 0.5,
  /** Clearance kept between the whole lying body and every solid at rest (m, >= 0.03). */
  bodyMarginM: 0.04,
} as const;

/** Courier knockdown guard, uniform for every level (orchestrator 12-19, keeps the natural knockdown length): no new
 * knockdown until she has stood `standS`; whoever knocked her down holds at `holdM` until she stands; damage while she is
 * down or getting up is scaled by `damageScale`. */
export const courierKnockdownGuard = { standS: 1, holdM: 2.5, damageScale: 0.5 } as const;

/** Clock values the concept checked against the game and found consistent (CONCEPT.md sections 1, 4, 5); unchanged,
 * listed so presentation reads the same numbers. Seconds. */
export const unchangedClocks = {
  /** Fire axe: lodge on contact ticks 6-11, wrench 12-18, brace 19-29 of its 30-tick swing. */
  axeLodgeTicks: [6, 11] as const,
  axeWrenchTicks: [12, 18] as const,
  /** Shotgun pump 0.45 s after the shot; the shot spacing is 0.5 s. */
  shotgunPumpS: 0.45,
  /** Throws release on their first tick (zero wind-up): preparation is shown while readied/aiming, never delays a launch. */
  throwReleaseTicks: 0,
} as const;

/** Ordinary humanoid attacks, in 60 Hz ticks. Active is the maximum pursuit window.
 * Contact consumes it immediately and starts recovery. Existing type windups are floors. */
export const infectedStrikes = {
  reach:    { windup: 21, active: 30, recovery: 33, heightM: 1.15 },
  rake:     { windup: 21, active: 30, recovery: 36, heightM: 1.32 },
  cleave:   { windup: 29, active: 16, recovery: 34, heightM: 1.52 },
  shove:    { windup: 23, active: 14, recovery: 31, heightM: 1.02 },
  bite:     { windup: 24, active: 18, recovery: 32, heightM: 1.36 },
  stumble:  { windup: 27, active: 28, recovery: 38, heightM: 0.62 },
  flail:    { windup: 22, active: 26, recovery: 35, heightM: 1.25 },
  ankle:    { windup: 22, active: 90, recovery: 35, heightM: 0.25 },
  snap:     { windup: 26, active: 82, recovery: 39, heightM: 0.22 },
  howl:     { windup: 48, active: 1, recovery: 300, heightM: 0 },
  shriek:   { windup: 55, active: 1, recovery: 300, heightM: 0 },
} as const;
export type InfectedStrike = keyof typeof infectedStrikes;
