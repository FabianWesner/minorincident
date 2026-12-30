import type { InfectedSpecialMove } from '../../data/infected';
import type { RouteState } from '../steering/route';

/** Serializable AI and crowd animation intent; all timers are fixed sim ticks. */
/** Health damage from contact on an authored recipient; zero meleeScale leaves ordinary civilian contact intact. */
export interface ContactDamageProfile {
  readonly biteDamage: number;
  readonly shoveTicks: number;
  readonly meleeScale: number;
}

/** Options of an infected spawn request (the spawn director, the pool and regional quota admission). */
export interface InfectedSpawn {
  /** Authored region an Alpha belongs to (the authored regional quota). */
  encounterRegion?: string;
  state?: InfectedState['state'];
  yaw?: number;
  variant?: string;
  alphaType?: import('../../data/alphaTypes').AlphaType;
  pack?: number;
  packIndex?: number;
  perched?: boolean;
  /** Speed tier; derived from the variant when omitted. */ tier?: import('../../data/infected').InfectedSpeedTier;
  /** E32 Mega Alpha introduced in a non-resident region (no loaded nav to validate against). */ offNav?: boolean;
}

/** Walking state is the steering core's `RouteState` (path, goal, back-off, stall, escape). */
export interface InfectedState extends RouteState {
  /** Persistent player damage attribution for health-bar visibility. */
  hitByPlayer?: boolean;
  /** Arena ownership and punish window; copied with the actor on retries. */
  thrownBy?: number;
  /** A wide body (brute, butcher, riot) whose steering stalled near the courier (`seek`) walks the admission grid until this tick instead of its wide grid (shop-shelf pocket). */
  wideFallbackUntil?: number;
  /** Data-driven E07 Alpha identity; absent on legacy saves, where Brute is the default. */
  alphaType?: import('../../data/alphaTypes').AlphaType;
  /** Entity-owned start time keeps the shared one-second admission limit checkpoint-safe. */
  alphaSpecialStarted?: number;
  /** Authored regular Alpha ownership, serialized with the entity. */
  encounterRegion?: string;
  /** Entity-owned timers survive checkpoints and chunk serialization. */
  specialCooldowns?: Partial<Record<InfectedSpecialMove, number>>;
  specialAttack?: InfectedSpecialAttack;
  specialRecoveryUntil?: number;
  /** Fixed roar origin; convergence lasts 300 ticks, with an independent non-stacking speed boost. */
  roar?: { sourceId: number; attackId: number; x: number; z: number; until: number; speedScale?: number; speedUntil?: number };
  state:
    | 'idle'
    | 'wander'
    | 'alerted'
    | 'chase'
    | 'attack'
    | 'stagger'
    | 'dead'
    | 'migration'
    | 'search'
    | 'scatter'
    | 'attracted'
    | 'bite';
  /** `landingHeld`: ticks spent at the top of the arc waiting for an occupied landing to clear. */
  vault?: {
    started: number;
    pausedAt?: number;
    from: { x: number; z: number };
    to: { x: number; z: number };
    height: number;
    landingHeld?: number;
  };
  grabNextTick: number;
  combo: number;
  targetId: number;
  /** Human acquired by close hearing in the archetype brain (targetId is reserved for obstacles). */
  heardTargetId?: number;
  /** Target choice commitment (targetChoice.ts): the archetype's current human and the tick it was chosen. */
  lockedTargetId?: number;
  targetLockedAt?: number;
  /** Next gunshot investigation refresh; prevents continuous fire from resetting the route every tick. */
  shotRefreshAt?: number;
  /** Alpha investigates a heard burst position until `until`, without acquiring a human through cover. */
  investigate?: { x: number; z: number };
  /** Story-director walk (collapse Alphas): path to this point (grid A*, not the courier flow field) and ignore targets until cleared. */
  scripted?: { x: number; z: number };
  /** First cohort through a newly opened breach. Allies leave it to the courier until its first windup or this tick, except in close self-defence. */
  spearheadUntil?: number;
  /** Shared poise timer for ordinary hit reactions; prevents automatic weapons from pinning a body in stagger. */
  staggerReady?: number;
  /** Attack id of the lunge windup that already absorbed its one light hit (lunge poise). */
  poiseAttackId?: number;
  /** Concealing cover (PO 12-17, cover.ts): where and when an archetype last sensed the chased courier; `searching` while
   * it walks to that spot after losing her in the crop. Only written in levels with concealing areas. */
  coverSeen?: { x: number; z: number; tick: number; searching?: boolean };
  /** Courier/companion hit memory, refreshed on damage. Archetype brains pursue the source; vision brains receive one hit-time move. */
  provoked?: { id: number; until: number };
  /** Finite authored pressure for archetypes that do not use the pedestrian brain. */
  pressureTarget?: { id: number; until: number };
  /** Authored encounter boundary for heavy infected; preserved through checkpoints. */
  territory?: { x: number; z: number; radius: number };
  /** Last ordinary technique also owns the follow-through after the attacker resumes pursuit. */
  strike?: { move: import('../../data/motionTimings').InfectedStrike; count: number; side: number; windup: number; endedAt?: number };
  tactic?: { kind: 'feint' | 'wait' | 'recoil' | 'backstep'; until: number };
  activeUntil: number;
  speed: number;
  until: number;
  cooldown: number;
  attackId: number;
  special: string;
  hidden: boolean;
  deadAt: number;
  /** Footprint of a heavy body that is still going down (m): it spreads out on the ground over a few ticks, so whoever stands beside it steps away instead of being thrown. Absent once it lies. */
  fallingRadius?: number;
  /** PO "Infected recover": tick at which a knocked-down infected gets up again; -1 = alive or dead for good. `downs` counts recovery-clock draws, including hits while down. */
  recoverAt: number;
  downs: number;
  /** Actual living-to-zero transitions; floor hits only reset the recovery clock. Absent in older saves. */
  knockdowns?: number;
  /** Tick this recovery began, used to retire the oldest body when a level's recovery pool is full. */
  downedAt?: number;
  revived: boolean;
  reviveUsed: boolean;
  legLost: boolean;
  detached: boolean;
  pack: number;
  packIndex: number;
  /** Scheduled civilians retain their exact silhouette and clothes after turning. */
  model?: string;
  variant: string;
  /** Last committed charge step: a crowd that undoes it ends the charge. */ chargeStep?: {
    x: number;
    z: number;
    step: number;
    tick: number;
    blocked: number;
  };
  dx: number;
  dz: number;
  grabHits: number;
  grabUntil: number;
  grabX: number;
  grabZ: number;
  perched: boolean;
  /** Vision/search brain (specs/epic-19 sections 5.2-5.4); absent outside the outbreak layer. */
  human?: import('./Search').HumanBrain;
}

export interface InfectedSpecialAttack {
  move: InfectedSpecialMove;
  attackId: number;
  stage: 'telegraph' | 'active' | 'recovery';
  startTick: number;
  activeTick: number;
  cooldownExpiry: number;
  recoveryUntil: number;
  target: { id: number; x: number; z: number };
  area: { x: number; z: number; radius: number; dx: number; dz: number };
  hitIds: number[];
  /** Existing herd participants; followers keep their own cooldown and attack id. */
  members?: number[];
  leaderId?: number;
  impactTick?: number;
  obstructionUntil?: number;
  grabbedId?: number;
  grabReleaseTick?: number;
  destination?: { x: number; z: number };
  bait?: { x: number; z: number };
  projectile?: {
    objectId: number;
    sourceId?: number;
    corpse: boolean;
    living?: boolean;
    physics?: boolean;
    radius?: number;
    restoreVelocity?: boolean;
    y?: number;
    damping?: number;
    lastX?: number;
    lastZ?: number;
    started: number;
    x: number;
    z: number;
    dx: number;
    dz: number;
    distance: number;
    range: number;
    speed?: number;
    fromY?: number;
    toY?: number;
    /** PO 11-30: a monkey's high lob at the waiting group, over the pen fence and gate. */ lob?: boolean;
  };
  pickup?: { objectId: number; corpse: boolean; living?: boolean };
  barrageProjectiles?: NonNullable<InfectedSpecialAttack['projectile']>[];
  barrageRemaining?: number;
  barrageNextTick?: number;
}
