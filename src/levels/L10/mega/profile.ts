import { l10Services } from '../services';
import { megaAlpha } from './constants';
import { megaRageSupportMoves } from './constants';
import type { InfectedSpecialMove } from '../../../data/infected';
import type { SimWorld } from '../../../sim/root/SimWorld';
/** L10 pursuit profiles: campaign tuning and the roaming setup used by bare fixtures. */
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
  readonly startBehindM: number;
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
    startBehindM: megaAlpha.startBehindM,
  },
  /** The armoured trail pursuer: every behaviour above, a 0.5 s stagger floor and an off-screen retry gap. */
  armouredTrail: {
    armour: { phase: 2, multiplier: 0.35, rearDot: -0.3 },
    damageStaggerThreshold: 0,
    staggerFloorTicks: 30,
    firstSightingSpeedScale: megaAlpha.firstSightingSurge,
    progressionSpeedLimit: Infinity,
    entryBehindM: 75,
    supportMovesByPhase: { 2: megaRageSupportMoves },
    startBehindM: megaAlpha.walkStartBehindM,
  },
} as const satisfies Record<string, MegaProfile>;

export function pursuitProfile(world: SimWorld): MegaProfile {
  return l10Services(world).profile ?? megaProfiles.roaming;
}

/** Fleet-feet upgrades retain the authored pursuit cruise and first-sighting surge. */
export function pursuitCruiseSpeed(world: SimWorld, state: { id: number; sighted?: boolean }): number {
  const profile = pursuitProfile(world);
  const surge = state.id && !state.sighted ? profile.firstSightingSpeedScale : 1;
  return megaAlpha.cruiseMs * surge * Math.min(profile.progressionSpeedLimit, Math.max(1, world.systems.player?.progressionSpeed ?? 1));
}
