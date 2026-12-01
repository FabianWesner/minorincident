import { tickFields } from '../../core/ticks';
import type { InfectedSpecialMove } from '../../data/infected';

/** Serializable AI and crowd animation intent; all timers are fixed sim ticks. */
/** Options of an infected spawn request (the spawn director, the pool and a level's `admitSpawn`). */
export interface InfectedSpawn {
  /** Authored region an Alpha belongs to (its level's quota, `admitSpawn`). */
  cureRegion?: string;
  state?: InfectedState['state'];
  yaw?: number;
  variant?: string;
  alphaType?: import('../../data/alphaTypes').AlphaType;
  pack?: number;
  packIndex?: number;
  perched?: boolean;
  birds?: number;
  /** Speed tier; derived from the variant when omitted. */ tier?: import('../../data/infected').InfectedSpeedTier;
  /** E32 Mega Alpha introduced in a non-resident region (no loaded nav to validate against). */ offNav?: boolean;
}

export interface InfectedState {
  /** Persistent player damage attribution for health-bar visibility. */
  hitByPlayer?: boolean;
  /** Arena ownership and punish window; copied with the actor on retries. */
  thrownBy?: number;
  /** A wide body (brute, butcher, riot) that made no progress toward a courier within 10 m for 4 s walks the admission grid for 10 s instead of its wide grid (shop-shelf pocket). */
  wideStuck?: { d: number; at: number };
  wideFallbackUntil?: number;
  arenaBoss?: {
    /** The arena (level data id) this boss belongs to. */
    arena: string;
    slot: number;
    engaged: boolean;
    exposedUntil: number;
    readyAt: number;
    enraged?: boolean;
    displayHp?: number;
    scattered?: boolean;
    ledgeThrow?: boolean;
    shakeHits?: number;
    scavengeId?: number;
    scavengeProgress?: { x: number; z: number; at: number };
    motionProgress?: { x: number; z: number; at: number };
    smashId?: string;
    roof?: boolean;
    leaderEntered?: boolean;
    followUpThrow?: boolean;
    approach?: 'gorilla.roar' | 'gorilla.pound';
    approachProgress?: { x: number; z: number; at: number };
    barrage?: number;
    hunt?: { x: number; z: number; until: number; flank: boolean; mate?: boolean };
    /** PO 11-30: the current flank leap is a mate's retaliation (lighter, no pin). */ mateLunge?: boolean;
    traversal?: { start: number; from: { x: number; y: number; z: number }; to: { x: number; y: number; z: number }; roof: boolean };
    pace?: { x: number; z: number };
    cover?: { x: number; z: number; until: number; hold?: number };
    coverAt?: number;
    hpMark?: { hp: number; at: number };
    /** PO 11-30: a monkey's next debris lob goes at this waiting survivor. */ throwAt?: { id: number; x: number; z: number };
    /** PO 11-30: lion mate's retaliation cooldown. */ retaliateAt?: number;
  };
  arenaCarrier?: number;
  /** Data-driven E07 Alpha identity; absent on legacy saves, where Brute is the default. */
  alphaType?: import('../../data/alphaTypes').AlphaType;
  /** Entity-owned start time keeps the shared one-second admission limit checkpoint-safe. */
  alphaSpecialStarted?: number;
  /** Authored regular Alpha ownership, serialized with the entity. */
  cureRegion?: string;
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
    | 'scatter'
    | 'search'
    | 'attracted'
    | 'bite';
  vault?: { started: number; pausedAt?: number; from: { x: number; z: number }; to: { x: number; z: number }; height: number };
  pathGrid: number;
  grabNextTick: number;
  combo: number;
  targetId: number;
  /** Human acquired by close hearing in the archetype brain (targetId is reserved for obstacles). */
  heardTargetId?: number;
  /** Next gunshot investigation refresh; prevents continuous fire from resetting the route every tick. */
  shotRefreshAt?: number;
  /** Alpha investigates a heard burst position until `until`, without acquiring a human through cover. */
  investigate?: { x: number; z: number };
  /** Story-director walk (collapse Alphas): path to this point (grid A*, not the courier flow field) and ignore targets until cleared. */
  scripted?: { x: number; z: number };
  /** Authored breach crossing (a street group over wire/vault, or a level's gate legs that its `scriptedLeg` hook advances):
   *  finish it before acquiring a defender. */
  breachApproach?:
    | 'wire'
    | 'vault'
    | 'outside'
    | 'inside'
    | 'gate'
    | 'south-gate'
    | 'west-gate'
    | 'north-gate'
    | 'north-side'
    | 'north-attack';
  /** First cohort through a newly opened breach. Allies leave it to the courier until its first windup or this tick, except in close self-defence. */
  spearheadUntil?: number;
  /** Finish a defender flank when the courier's corpse field is saturated. */
  flankTarget?: number;
  /** Bounded walk off the escape street; released after crossing its edge or the window ends. */
  clearingStreet?: true;
  /** E32 Mega Alpha: movement owned by MegaPursuit (no sight, hearing or lure); survives checkpoints with the entity. */
  pursuit?: true;
  /** Mega local notice cue; global pursuit still owns the courier target. */
  proximityNotice?: { id: number; until: number };
  /** Mega hit bookkeeping is bounded, serializable and shared by every weapon/status. */
  megaStaggerReady?: number;
  pipeBombReady?: number;
  /** Shared poise timer for ordinary hit reactions; prevents automatic weapons from pinning a body in stagger. */
  staggerReady?: number;
  megaRocketIds?: number[];
  /** Finale state travels with the one stalker through phase checkpoints. */
  megaPhase?: 1 | 2 | 3;
  megaWeakTicks?: number;
  megaBurnTicks?: number;
  megaArmourBroken?: boolean;
  /** Courier/companion hit memory, refreshed on damage. Archetype brains pursue the source; vision brains receive one hit-time move. */
  provoked?: { id: number; until: number };
  /** Finite authored pressure for archetypes that do not use the pedestrian brain. */
  pressureTarget?: { id: number; until: number };
  /** Authored encounter boundary for heavy infected; preserved through checkpoints. */
  territory?: { x: number; z: number; radius: number };
  activeUntil: number;
  speed: number;
  until: number;
  cooldown: number;
  attackId: number;
  special: string;
  hidden: boolean;
  deadAt: number;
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
  birdMotion?: import('../locomotion/MotionResponse').MotionResponse[];
  birdVertical?: import('../locomotion/MotionResponse').MotionResponse[];
  pack: number;
  packIndex: number;
  birds: number;
  birdPositions: number[];
  birdAlive: number[];
  scatterUntil: number;
  birdDeadMask?: number;
  /** Scheduled civilians retain their exact silhouette and clothes after turning. */
  model?: string;
  variant: string;
  path: number[];
  pathIndex: number;
  pathRetryAt?: number;
  /** Stall marker for the private route search in seek(). */ seekStall?: { x: number; z: number; at: number };
  /** Last committed charge step: a crowd that undoes it ends the charge. */ chargeStep?: {
    x: number;
    z: number;
    step: number;
    tick: number;
    blocked: number;
  };
  /** Pressing a defender rather than the courier (`pressMarksArmyApproach`); the army retreat releases it. */
  armyApproach?: boolean;
  goal: number;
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
  /** Existing herd/flock participants; followers keep their own cooldown and attack id. */
  members?: number[];
  leaderId?: number;
  impactTick?: number;
  obstructionUntil?: number;
  grabbedId?: number;
  grabReleaseTick?: number;
  /** Mega's close courier grab shares the Alpha move id with its ranged prop throw. */
  megaCloseGrab?: true;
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

/**
 * Checkpoint rebase of the special-move timers (`restoreSpecialTimers`, shared by every restore path). The
 * `restoreVelocity` flags and the attack sequence stay in `infected/restore.ts`.
 */
export const infectedSpecialTicks = tickFields<InfectedState>({
  arenaBoss: {
    obj: {
      scavengeProgress: { obj: { at: 'always' } },
      approachProgress: { obj: { at: 'always' } },
      motionProgress: { obj: { at: 'always' } },
      hunt: { obj: { until: 'always' } },
      traversal: { obj: { start: 'always' } },
      exposedUntil: 'always',
      readyAt: 'always',
      cover: { obj: { until: 'skip' } },
      coverAt: 'skip',
      hpMark: { obj: { at: 'skip' } },
    },
  },
  proximityNotice: { obj: { until: 'always' } },
  alphaSpecialStarted: 'defined',
  pressureTarget: { obj: { until: 'always' } },
  shotRefreshAt: 'defined',
  megaStaggerReady: 'defined',
  pipeBombReady: 'defined',
  staggerReady: 'defined',
  roar: { obj: { until: 'always', speedUntil: 'defined' } },
  specialAttack: {
    obj: {
      grabReleaseTick: 'defined',
      projectile: { obj: { started: 'always' } },
      barrageProjectiles: { each: { obj: { started: 'always' } } },
      barrageNextTick: 'defined',
      impactTick: 'defined',
      obstructionUntil: 'truthy',
      startTick: 'always',
      activeTick: 'always',
      cooldownExpiry: 'always',
      recoveryUntil: 'truthy',
    },
  },
  specialRecoveryUntil: 'truthy',
  specialCooldowns: { values: 'always' },
});

/**
 * Brain timers rebased by `Npcs.restore` and chunk wake-up. `recoverAt`/`deadAt` are shifted by the caller (both move
 * only while `recoverAt >= 0`). The `skip` entries are tick fields no restore path shifts today (flip F7).
 */
export const infectedTimerTicks = tickFields<InfectedState>({
  until: 'truthy',
  cooldown: 'truthy',
  activeUntil: 'truthy',
  grabUntil: 'truthy',
  grabNextTick: 'truthy',
  scatterUntil: 'truthy',
  recoverAt: 'manual',
  deadAt: 'manual',
  wideStuck: { obj: { at: 'skip' } },
  wideFallbackUntil: 'skip',
  seekStall: { obj: { at: 'skip' } },
  chargeStep: { obj: { tick: 'skip' } },
  vault: { obj: { started: 'skip', pausedAt: 'skip' } },
  pathRetryAt: 'skip',
  spearheadUntil: 'skip',
  provoked: { obj: { until: 'skip' } },
  downedAt: 'skip',
  human: 'skip',
});

/** The shorter list of the mission's no-NPC restore and the L9 crash handover (a subset of `infectedTimerTicks`). */
export const infectedRetryTicks = tickFields<InfectedState>({ until: 'truthy', cooldown: 'truthy', recoverAt: 'manual', deadAt: 'manual' });
