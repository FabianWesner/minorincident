import { survivor } from './survivor';
import { megaRageSupportMoves } from './alphaTypes';
import type { InfectedSpecialMove } from './infected';

/**
 * E32 §5.4 Mega Alpha pursuit. The 2026-11-08 story direction makes it a fast stalker:
 * it keeps pace with a runner on open ground, while tight gaps and alternate routes create temporary escapes. It cannot be permanently escaped.
 * Distances in metres, times in seconds unless a name says ticks.
 */
export const megaAlpha = {
  /** It is an Alpha (shared E07 bar, resistance table and special scheduler) drawn with the derived hero model: same height and footprint as the Alpha (PO 10-15), heavier and darker. */
  archetype: 'infected.alpha',
  asset: 'inf.mega-alpha',
  /** Fast enough to keep pace with a nominal uninjured run; terrain gaps create the escape window. */
  cruiseFactor: 1.2,
  get cruiseMs(): number {
    return survivor.speed * this.cruiseFactor;
  },
  /** E32-AC12: ten direct rockets, independent of stock Alpha resistance/upgrades. */
  hp: 3000,
  /** PO 2026-11-12: "Make it so I can hurt it, but it recovers very fast, so I cannot kill it." Before the cure, conventional hits
   * take it down toward this share of max HP (was .9: hits looked like they did nothing) and it regenerates once hits stop.
   * PO 2026-11-20: "every additional hit takes less damage, so I can never kill it" (no drop to 1/3, then a "magic" heal):
   * each hit is scaled by headroom² (headroom = how far health is above the floor, 0..1), so the bar approaches the floor
   * but never reaches it; regeneration is unchanged. */
  conventionalFloor: 0.5,
  /** Regeneration before the cure: starts this many ticks after the last hit, heals this share of max HP per second. */
  regenDelayTicks: 60,
  regenPerSecond: 0.12,
  directRocketFraction: 0.1,
  splashRocketFraction: 0.025,
  staggerTicks: 30,
  staggerCooldownTicks: 120,
  recoveryTicks: 72,
  /** Conservative animated arm envelope (body 0.55 + oversized arm and fist reach; was 3.4 for the 2x body); specials never begin or travel inside solid cover. */
  specialClearance: 2,
  moves: {
    'alpha.charge': { windup: 60, cooldown: 360, damage: 25, radius: 1, range: 20, speed: 20, activeTicks: 60 },
    'alpha.ground-slam': { windup: 60, cooldown: 480, damage: 35, radius: 3 },
    'alpha.grab-throw': { windup: 60, cooldown: 540, damage: 30, radius: 1.5, holdTicks: 60 },
    'alpha.living-missile': { windup: 60, cooldown: 540, damage: 20, radius: 1.5 },
    'alpha.roar': { windup: 60, cooldown: 1200, damage: 0, radius: 30 },
    'alpha.pounce': { windup: 54, cooldown: 720, damage: 30, radius: 4, range: 25 },
  },
  /** Body, hit and nav footprint for the 2026-11-08 terrain-escape stalker. Its own nav grid is baked at this clearance, so it plans only routes its
   * legs and shoulders fit through; on a grid larger than `ownGridMaxCells` it shares the 0.65 m crowd grid instead. */
  radius: 1.05,
  ownGridMaxCells: 2_000_000,
  /** Coarse route refresh: the "approximate" player position and the off-region advance run at 2 Hz. */
  routeTicks: 30,
  /** Inside this the shared Alpha chase brain (contact, barricade breach, special scheduler) takes the ticks. */
  closeM: 12,
  /** Beyond this, detailed steering heads for the next authored route node instead of the player (bounded A*). */
  directM: 160,
  /** A node counts as passed inside this radius. */
  nodeReachM: 3,
  /** Introduction: begin walking outside the widest view at 0:45; the first sighting follows physical travel. */
  introduceS: 45,
  /** L10-02 "first sighting by 3:00": until the Mega has been on screen once it travels this much faster than cruise. At plain cruise
   * the route detours kept it 75-140 m behind a running courier and the first sighting came at 10-14 min (2026-11-27 l10-story). */
  firstSightingSurge: 1.6,
  startBehindM: 24,
  walkStartBehindM: 60,
  /** Checkpoint/respawn fairness: a restored Mega stands at least this far from the restored player. */
  respawnGapM: 60,
  /** Stuck detection: less than `progressM` of travel over `windowS` while free to move escalates one recovery level. */
  stuck: { windowS: 2, progressM: 0.6, clearS: 3 },
  /** An authored link reported blocked stays avoided this long; with no alternate the Mega breaches it after `breachS`. */
  blockedLinkS: 20,
  breachS: 4,
  /** E32 §5.5 proximity audio bands; the PO 2026-11-08 minimap uses the real actor position. */
  bands: { distantM: 200, nearM: 80 },
} as const;

/** How a level's Mega Alpha fights and pursues. The level picks a profile (`LevelRules.mega.profile`); `megaAlpha` holds the shared numbers. */
export interface MegaProfile {
  /** Damage multiplier and rear weak-window cone in the specified combat phase; null leaves damage unchanged. */
  readonly armour: { readonly phase: number; readonly multiplier: number; readonly rearDot: number } | null;
  /** Raw damage exceeding this threshold can stagger without an authored hit reaction; Infinity disables it. */
  readonly damageStaggerThreshold: number;
  /** Minimum stagger (ticks). */
  readonly staggerFloorTicks: number;
  /** Cruise multiplier before the first sighting; 1 leaves ordinary cruise unchanged. */
  readonly firstSightingSpeedScale: number;
  /** Maximum progression-speed multiplier; 1 ignores speed upgrades, Infinity follows every upgrade. */
  readonly progressionSpeedLimit: number;
  /** Off-screen entry search radius behind the courier (m); 0 keeps the route's original entry point. */
  readonly entryBehindM: number;
  /** Additional support move rosters by combat phase; a missing phase adds no moves. */
  readonly supportMovesByPhase: Readonly<Record<number, readonly InfectedSpecialMove[]>>;
  /** It follows the ordered trail (west to east): it starts `walkStartBehindM` behind on the trail and a restore keeps at least
   *  `respawnGapM` (never less than the shared gap) behind the courier along it; null = it roams the route graph. */
  readonly trail: { readonly respawnGapM: number } | null;
  /** Once killed while pursuing it stays dead across a death retry (false = a retry brings it back). */
  readonly killSurvivesRetry: boolean;
}

export const megaProfiles = {
  /** The roaming stalker: plain cruise, ordinary staggers, no armour. */
  roaming: {
    armour: null,
    damageStaggerThreshold: Infinity,
    staggerFloorTicks: 1,
    firstSightingSpeedScale: 1,
    progressionSpeedLimit: 1,
    entryBehindM: 0,
    supportMovesByPhase: {},
    trail: null,
    killSurvivesRetry: true,
  },
  /** The armoured trail pursuer: every behaviour above, a 0.5 s stagger floor and a 500 m respawn gap. */
  armouredTrail: {
    armour: { phase: 2, multiplier: 0.35, rearDot: -0.3 },
    damageStaggerThreshold: 0,
    staggerFloorTicks: 30,
    firstSightingSpeedScale: megaAlpha.firstSightingSurge,
    progressionSpeedLimit: Infinity,
    entryBehindM: 75,
    supportMovesByPhase: { 2: megaRageSupportMoves },
    trail: { respawnGapM: 500 },
    killSurvivesRetry: false,
  },
} as const satisfies Record<string, MegaProfile>;
