import type { AftermathLayout, LayoutGeometryStrategy, LayoutDecorationStrategy, LayoutBarricadeStrategy } from '../district/layoutGeometryStrategy';
import type { PlacementStrategy } from '../district/placementStrategy';
import type {
  FollowerPlanStrategy,
  FollowerDefenceStrategy,
  FollowerTrackingStrategy,
  FollowerCatchUpStrategy,
  FollowerTravelStrategy,
} from '../followers/motionStrategy';
import type { DamageStrategy } from '../combat/damageStrategy';
import type { InfectedSenses } from '../ai/infected/senses';
/**
 * The contract between the mission engine / shared systems and a level package (src/levels/LN). Shared code knows a
 * level only through these types and the registry (levelRegistry.ts); it never imports level code. One level is active
 * per world, so a hook's call order across levels never matters, only its position inside the engine.
 */
import type { AllyCombatStrategy } from '../outbreak/allyCombatStrategy';
import type { LevelPrefetch, LevelShell } from '../missions/levelShell';
import type { SimWorld } from '../root/SimWorld';
import type { Mission } from '../missions/Mission';
import type { EntitySnapshot } from '../world/types';
import type {
  Anchor,
  FailReason,
  MissionCheckpoint,
  MissionDef,
  MissionResult,
  MissionState,
  ObjectiveDef,
  Trigger,
} from '../missions/types';
import type { TickFields } from '../../core/ticks';
import type { DistrictGameplay, DistrictId, DistrictLayout, LevelComposition } from '../../content/districts/types';
import type { DistrictWorld } from '../world/DistrictWorld';
import type { TownAftermath } from '../district/continuity';
import type { CampaignSave } from '../progression/Campaign';
import type { UpgradeFamily } from '../../data/upgrades';
import type { LevelRules } from './levelRules';
import type { LevelFlag, LevelWorldFlags } from './worldFlags';
import type { StoryShot } from '../missions/story';

type Vec2 = { x: number; z: number };

const registeredLevelIds = ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8', 'L9', 'L10'] as const;
export type RegisteredLevelIds = typeof registeredLevelIds;
export type LevelId = (typeof registeredLevelIds)[number];
type LastRegisteredId = typeof registeredLevelIds extends readonly [...unknown[], infer Last extends LevelId] ? Last : never;
declare const levelOrderBrand: unique symbol;
/** Registry campaign order, distinct from a caller's arbitrary list of selected levels. */
export type CampaignOrder<T extends readonly unknown[]> = Omit<T, 'indexOf' | 'findIndex' | 'lastIndexOf' | 'slice'> & { readonly [levelOrderBrand]: true };
declare const levelNumberBrand: unique symbol;
/** A campaign position that can only be obtained from a registered LevelId or the registry boundary. */
export type LevelNumber = number & { readonly [levelNumberBrand]: true };
// Test-only campaign-position perturbation used by the permanent fingerprint gate.
const testEnvironment = (globalThis as typeof globalThis & { process?: { env?: Record<string, string | undefined> } }).process?.env;
const levelPositionOffset = Number(testEnvironment?.LEVEL_POSITION_OFFSET ?? 0);
const levelOrderPadEnabled = testEnvironment?.LEVEL_ORDER_PAD === '1';
// The sole runtime order source. The inert test entry participates in every order view.
const orderedIds = (levelOrderPadEnabled ? ['LEVEL_ORDER_PAD', ...registeredLevelIds] : registeredLevelIds) as readonly LevelId[];
export const levelIds = orderedIds as unknown as CampaignOrder<typeof registeredLevelIds>;
/** Membership in the playable catalogue, independent of inert test entries in the order. */
export function isLevelId(id: unknown): id is LevelId {
  return typeof id === 'string' && (registeredLevelIds as readonly string[]).includes(id);
}
/** The level after `id` in campaign order: undefined after the last level and for any id that is not a level. The one
 *  "next level" rule; the menus, the hand-over, prefetch and the progression screen all use it. */
export function nextLevel(id: LevelId): LevelId | undefined {
  const i = orderedIds.indexOf(id);
  return i < 0 ? undefined : levelIds[i + 1];
}
/** The registered predecessor of an ID; undefined at the campaign's start. */
export function previousLevel(id: LevelId): LevelId | undefined {
  const previous = orderedIds[orderedIds.indexOf(id) - 1];
  return isLevelId(previous) ? previous : undefined;
}
/** Levels after an entry in the registered campaign order. */
export function levelsAfter(id: LevelId): CampaignOrder<readonly LevelId[]> {
  return orderedIds.slice(orderedIds.indexOf(id) + 1) as unknown as CampaignOrder<readonly LevelId[]>;
}
/** A level's campaign number (L1 → 1); the save keeps progress as numbers. */
export function levelNumber(id: LevelId): LevelNumber {
  return (orderedIds.indexOf(id) + 1 + levelPositionOffset) as LevelNumber;
}
/** The level with campaign number `n` (1 → L1); undefined outside the campaign. The save keeps progress as numbers. */
export function levelAt(n: LevelNumber): LevelId | undefined {
  const id = Number.isInteger(n) && n >= 1 + levelPositionOffset ? levelIds[n - 1 - levelPositionOffset] : undefined;
  return isLevelId(id) ? id : undefined;
}
/** The campaign's last level number (the highest a save can unlock). */
export const lastLevelNumber = levelNumber(lastLevel());
/** The first registered campaign level. */
export function firstLevel(): typeof registeredLevelIds[0] { return orderedIds.find(isLevelId)! as typeof registeredLevelIds[0]; }
/** The final campaign level. */
export function lastLevel(): LastRegisteredId {
  return levelIds[levelIds.length - 1]! as LastRegisteredId;
}

/** Progress boundary before any level has completed. */
export const noCompletedLevels = 0 as LevelNumber;
/** Validate an already-runtime campaign position without interpreting stored numbers. */
export function runtimeLevelNumber(value: unknown): LevelNumber | undefined {
  if (value === 0) return noCompletedLevels;
  if (typeof value !== 'number' || !Number.isInteger(value)) return undefined;
  const id = levelAt(value as LevelNumber);
  return id === undefined ? undefined : levelNumber(id);
}
/** Adjacent progress boundaries, clamped to the campaign. Arithmetic never produces a public brand. */
export function nextLevelNumber(value: LevelNumber): LevelNumber {
  if (value === noCompletedLevels) return levelNumber(firstLevel());
  return Math.min(lastLevelNumber, value + 1) as LevelNumber;
}
export function previousLevelNumber(value: LevelNumber): LevelNumber {
  return value === levelNumber(firstLevel()) ? noCompletedLevels : Math.max(0, value - 1) as LevelNumber;
}

/** The story object a mission's controller wraps (`controller.level`) when level `id` is loaded, else null. Each package
 *  exports a typed accessor over it (`l8Of(mission)` in src/levels/L8/access.ts); shared code never calls it. */
export function controlledLevel<T>(mission: Mission | null | undefined, id: LevelId): T | null {
  const c = mission?.controller as { readonly id: LevelId; readonly level?: T } | null | undefined;
  return c?.id === id ? (c.level ?? null) : null;
}

/** A checkpoint seam: state that a checkpoint captures and a retry restores (structured-cloneable). */
export interface SnapshotSeam {
  /** Serializable state, structured-cloneable; called when a checkpoint is captured. */
  snapshot(): unknown;
  /** Restores an already-rebased snapshot after the entities. `respawn` distinguishes checkpoint retry from live-save resume. */
  restore(snapshot: unknown, respawn?: boolean): void;
  /** Tick fields of the snapshot value (a `TickFields` of its type), rebased by `restoreSeams` before `restore` (src/core/ticks.ts). */
  readonly ticks?: object;
  /** Upgrades a snapshot of an older shape to the current one; `restoreSeams` applies it before the rebase. */
  migrate?(snapshot: unknown): unknown;
}

/** Inputs a level may need while the world assembles (the extra loadComposition arguments). */
export interface LevelCarryIn {
  aftermath: TownAftermath | null;
  carriedSurvivors?: readonly EntitySnapshot[];
  carriedCompanion?: EntitySnapshot;
}

/** Shared-validated fields of a carried actor offered to a level's zero-health admission rule. */
export interface CarriedActorView {
  readonly archetype: string;
  /** The serialized vehicle component when the record has one; the level inspects its own fields. */
  readonly vehicle?: Readonly<Record<string, unknown>>;
  readonly health: { readonly current: number; readonly max: number };
}

/** Everything the engine knows about one level. Registered once per process by src/levels/install.ts. */
/** View-side members of a level package, declared by src/presentation/levelPresentation.ts (`presentation`) through
 * module augmentation, so the sim contract names no view type. */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface LevelPackageViews {}
export interface LevelPackage<Id extends LevelId = LevelId> extends LevelPackageViews {
  /** Barricade-archetype data folded into the shared trait registry at level registration. */
  readonly barricadeTraits?: Readonly<Record<string, import('../../data/barricades').BarricadeTraitOverrides>>;
  /** Upgrade a restored actor before its level-owned tick fields are rebased. */
  prepareActorRestore?(entity: EntitySnapshot): void;
  /** Tick fields of the level-owned actor component. */
  readonly actorTicks?: TickFields<import('../world/types').LevelActorState>;
  /** Level-owned additions to entity snapshot tick rebasing. */
  readonly entityTicks?: TickFields<import('../world/types').EntitySnapshot>;
  /** Optional district gameplay authored with this level. */
  readonly districtGameplay?: DistrictGameplay;
  /** Reusable damaged-district layout and its shell assets. */
  readonly aftermathLayout?: AftermathLayout;
  /** Per-district overrides supplied by the active level. */
  readonly districtOverrides?: Readonly<Partial<Record<DistrictId, LevelComposition['districts'][number]['overrides']>>>;
  readonly id: Id;
  /** The level's name on the level list and the loading card ("The Failed Rescue"). */
  readonly title: string;
  /** Per-level values that shared systems read through `world.rules` (the loaded level's, else the defaults). */
  readonly rules: LevelRules;
  /** Build the mission graph from loaded district anchors. `districts` is set when called with a loaded world (resolves its district anchors itself). */
  mission(resolve: (district: DistrictId, anchor: string) => Anchor, districts: DistrictWorld | null): MissionDef;
  /** World services that live without or before the Mission. Runs at its fixed point in loadComposition, puts its services into
   *  `world.levelServices` before constructing them (they find each other there) and registers its own sim.tick listeners in
   *  their fixed order. */
  installWorld?(world: SimWorld, carry: LevelCarryIn): void;
  /** Authored population installation after shared NPC setup and before destruction/world services. */
  installPopulation?(world: SimWorld, carry: LevelCarryIn): void;
  /** Install the shared district toy devices authored by this level's layouts. */
  readonly installToys?: { readonly bicycleAnchor: string; readonly bicycleParkingAnchor: string };
  /** Mission-bound controller, constructed in the Mission constructor before MissionState exists; null when the def does not ask for it. */
  createController(mission: Mission): LevelController | null;
  /** Campaign/composition-root policy (Game.ts, tools/sim-runner/levels.ts). */
  readonly campaign: LevelCampaign;
  /** The level's decisions inside the shared systems; read through `world.hooks`. */
  readonly hooks?: LevelSimHooks;
  /** The level's subtitle lines by line id (`'LN.name'`), copied into the shared table (src/data/dialogue.ts) at registration. */
  readonly dialogue?: Readonly<Record<string, string>>;
  /** What the composition root does around this level's load and play (levelShell.ts). */
  readonly shell?: LevelShell;
  /** Assets the menus prefetch for this level beyond its layout placements (levelShell.ts). */
  prefetch?(): LevelPrefetch;
  /** District layouts included in the shipped static render bake. */
  readonly staticBakeDistricts?: readonly DistrictId[];
}

/** A level's record of a follower defending itself (shared follower self-defence, src/sim/npc/defence.ts). */
export interface FollowerDefence {
  /** The level moves its followers as one column: regroup runs at 2.2 m/s and nobody limps from injury. */
  readonly column: boolean;
  /** Injury from the level's roster; undefined = the follower's own. */
  readonly injured?: boolean;
  /** Where the follower regroups; undefined = at the courier. */
  readonly group?: Vec2;
  /** An injured straggler the story protects (it limps to its protector instead of fleeing). */
  readonly straggler?: boolean;
  /** The level's FollowPlan owns this follower's travel now (no self-defence flight or regroup run); 'disengage' = an
   *  armed follower drops its target first. */
  readonly planned?: 'keep' | 'disengage';
}

/**
 * The decisions a level takes inside the shared systems: one optional member per concept, grouped by the system that asks.
 * Shared code reads them through `world.level?.hooks` (bound once per world, see SimWorld.level); every member receives the
 * world, and an implementation reaches its own state through its package's typed accessors (`l8Of(world.missions)`,
 * `l7EncountersOf(world)`). Hooks supply state-dependent decisions to shared systems. Shared tuning numbers and flags live in LevelRules;
 * coherent level behavior belongs in a strategy supplied by the level. Views live in LevelPresentation and mission
 * lifecycle in LevelController.
 */
export interface LevelSimHooks {
  /** Declared encounter hitResponse decision. */
  hitResponse?(world: SimWorld, event: import('../combat/damagePolicy').DamagePolicyEvent): import('../combat/damagePolicy').DamagePolicyReply | undefined;
  /** Declared encounter hitAdmission decision. */
  hitAdmission?(world: SimWorld, event: import('../combat/damagePolicy').DamagePolicyEvent): import('../combat/damagePolicy').DamagePolicyReply | undefined;
  /** Declared encounter crowdImpact decision. */
  crowdImpact?(world: SimWorld, event: import('../combat/damagePolicy').DamagePolicyEvent): import('../combat/damagePolicy').DamagePolicyReply | undefined;
  /** Declared encounter lifecycle decision. */
  lifecycle?(world: SimWorld, event: import('../ai/infected/infectedPolicy').InfectedPolicyEvent): import('../ai/infected/infectedPolicy').InfectedPolicyReply | undefined;
  /** Declared encounter separation decision. */
  separation?(world: SimWorld, event: import('../ai/infected/infectedPolicy').InfectedPolicyEvent): import('../ai/infected/infectedPolicy').InfectedPolicyReply | undefined;
  /** Declared encounter projectilePolicy decision. */
  projectilePolicy?(world: SimWorld, event: import('../ai/infected/infectedPolicy').InfectedPolicyEvent): import('../ai/infected/infectedPolicy').InfectedPolicyReply | undefined;
  /** Declared encounter specialPolicy decision. */
  specialPolicy?(world: SimWorld, event: import('../ai/infected/infectedPolicy').InfectedPolicyEvent): import('../ai/infected/infectedPolicy').InfectedPolicyReply | undefined;

  /** Authored pursuit movement after ordinary close-range support acquisition. */
  actorPursuit?(world: SimWorld, entity: EntitySnapshot): boolean | undefined;
  /** Combat response data for an authored actor. */
  actorCombat?(world: SimWorld, entity: EntitySnapshot): {
    directScale: boolean; protectHit: boolean; heavyPoise: boolean; avoidHeavyReaction: boolean;
    minimumReactionTicks: number; immunePin: boolean;
  } | undefined;
  /** Layout preparation while the world assembles (before the world exists; keyed by the composition). */
  readonly layout?: LevelLayoutHooks;
  /** Story protection: 'untargeted' = the infected ignore the actor entirely (waiting story actors, dormant animals, a
   *  protected crew); 'stays-human' = it stays human and standing (`playing` = the mission is not in its result phase). */
  protects?(world: SimWorld, e: EntitySnapshot, how: 'untargeted' | 'stays-human', playing: boolean): boolean;
  /** Infected brains, bites and the spawn director's reservations (src/sim/ai). */
  readonly infected?: LevelInfectedHooks;
  /** Followers and other scripted NPC movement (Survivors, defence, Npcs). */
  readonly followers?: LevelFollowerHooks;
  /** Civilians in the outbreak (Outbreak, zoo animals). */
  readonly civilians?: LevelCivilianHooks;
  /** Allied fighters (Allies). */
  readonly allies?: LevelAllyHooks;
  /** Damage (Damage, the Mega). */
  readonly damage?: DamageStrategy;
  /** Level-owned damage scaling for an authored encounter. */
  damageScale?(world: SimWorld, target: EntitySnapshot, hit: import('../combat/Damage').DamageEvent): number | undefined;
}

/** Layout preparation (SimWorld.loadComposition, DistrictWorld, NPC install, hazards, pickups). */
export interface LevelLayoutHooks {
  /** Authored set-piece clearance rejects pickup positions. */
  readonly placement?: PlacementStrategy;

  /** A level builds and decorates its district geometry, walkable boundary and barricade slots before simulation starts. */
  readonly geometry?: LayoutGeometryStrategy;
  readonly decor?: LayoutDecorationStrategy;
  readonly barricades?: LayoutBarricadeStrategy;
  /** Finalize authored district geometry after decor joins, before decay and baking. */
  finalizeDistrict?(districtId: string, layout: DistrictLayout): void;
}

/** Follower movement and defence are independent strategies; navigation follows the authored geometry. */
export interface LevelFollowerHooks {
  shouldYieldContact?(e: EntitySnapshot): boolean;
  escortBesideM?(world: SimWorld): number | undefined;
  contactGoal?(world: SimWorld, e: EntitySnapshot, nav: import('../nav/NavGrid').NavGrid): { x: number; z: number } | undefined;
  /** Observe resolved movement for a level-owned companion contact policy. */
  finishContacts?(world: SimWorld, rejected: Map<EntitySnapshot, EntitySnapshot>): void;
  observeContact?(
    world: SimWorld,
    e: EntitySnapshot,
    distance: number,
    isForced: boolean,
    rejected: Map<EntitySnapshot, EntitySnapshot>,
  ): void;
  /** Whether a resting follower glances around (default); a level may keep its followers facing where they stopped. */
  idleGlances?(world: SimWorld, e: EntitySnapshot): boolean;
  readonly tracking?: FollowerTrackingStrategy;
  readonly catchUp?: FollowerCatchUpStrategy;
  readonly travel?: FollowerTravelStrategy;
  readonly formation?: FollowerPlanStrategy;
  readonly defence?: FollowerDefenceStrategy;
}

/** Infected decisions (src/sim/ai, Outbreak turns). */
export interface LevelInfectedHooks {
  /** Authored encounter return after ordinary target acquisition; true consumes this brain decision. */
  territoryReturn?(world: SimWorld, entity: EntitySnapshot, provoker: EntitySnapshot | undefined): boolean;

  /** Select an authored obstacle for a human infected's pursuit. */
  pursuitObstacle?(world: SimWorld, target: EntitySnapshot): boolean;
  /** Decide whether a missed lunge against an authored obstacle has the usual recovery. */
  lungeRecovery?(world: SimWorld, target: EntitySnapshot | undefined): boolean;
  /** Keep an encounter actor out of population retirement and slot yielding. */
  retainPopulationActor?(world: SimWorld, entity: EntitySnapshot): boolean;
  /** Object selection profile for an authored projectile source. */
  projectileSelection?(world: SimWorld, entity: EntitySnapshot): {
    readonly heavyObjects: boolean; readonly elevatedSight: boolean; readonly lightOnly: boolean;
  } | undefined;
  /** Exclude an authored encounter actor from a support call. */
  excludeSupportActor?(world: SimWorld, entity: EntitySnapshot): boolean;
  /** Damage authored for an encounter projectile, when it differs from the shared value. */
  projectileBase?(world: SimWorld, entity: EntitySnapshot): number | undefined;
  /** Hold an encounter actor fixed during separation. */
  fixedForSeparation?(world: SimWorld, entity: EntitySnapshot): boolean;
  /** Keep an authored grab committed when the courier attacks. */
  preservesGrab?(world: SimWorld, entity: EntitySnapshot): boolean;
  /** Consume input while a level-owned encounter holds the courier. */
  struggle?(world: SimWorld, pressed: boolean): boolean;
  /** Observe a pin release before the shared knockdown cleanup. */
  pinReleased?(world: SimWorld, entity: EntitySnapshot, until: number): void;
  /** Keep an actor reserved for its level-owned encounter while choosing thrown bodies. */
  reservesActor?(world: SimWorld, entity: EntitySnapshot): boolean;
  focusDecision?(
    world: SimWorld,
    actor: EntitySnapshot,
    targetId: number,
    phase: 'notice' | 'sight',
    holdsOrder: boolean,
  ): boolean | undefined;
  restoreFocus?(actor: EntitySnapshot, focus: { id: number; until?: number }): void;
  readonly senses?: InfectedSenses;
  /** Select an authored spawn archetype and count the admitted spawn when a value is returned. */
  spawnArchetype?(id: string, admitted: number): string | undefined;
  /** Advance an actor through a level-owned controller before its ordinary infected brain. */
  driveActor?(world: SimWorld, e: EntitySnapshot): boolean;
  /** Turn slots kept free for authored arrivals, given the director's reservation. */
  turnReserve?(world: SimWorld, victim: EntitySnapshot, reserved: number): number;
}

/** Civilian decisions in the outbreak (Outbreak, Npcs). */
export interface LevelCivilianHooks {
  /** Takes a civilian over at a fixed point of its outbreak tick; undefined = the shared routine. */
  step?(world: SimWorld, e: EntitySnapshot, point: CivilianPoint): CivilianTakeover | undefined;
}

/** Allied fighter decisions (Allies). */
export interface LevelAllyHooks {
  /** Authored allied target selection and retreat behavior. */
  readonly tactics?: AllyCombatStrategy;
  /** Allied rifle stagger on this infected; undefined = the ordinary 0.25. */
  stagger?(world: SimWorld, victim: EntitySnapshot): number | undefined;
}

/** Campaign policy for the composition roots. */
export interface LevelCampaign {
  /** Optional pickup included by standalone presets that model collecting the campaign's side rewards. */
  readonly optionalPickup?: string;

  /** Optional contribution to finale survivor records, resolved only for declared readers. */
  finaleContribution?(save: CampaignSave): readonly EntitySnapshot[] | undefined;
  /** Racks per side at this level's start. */
  readonly rackSize: number;
  /** The authored weapons each rack starts with (empty = the fists / the kick). Carried saves and pickups never expand a
   *  rack beyond this; abilities a save racks are kept. */
  readonly startRack: { readonly LEFT: readonly string[]; readonly RIGHT: readonly string[] };
  /** Authored weapons the courier can pick up in this level besides the start rack (the HUD shows their slots as holes). */
  readonly rackPickups?: readonly string[];
  /** While this level is the furthest unlocked one, ranged weapons without fuel need no magazine or reload. */
  readonly bottomlessRanged?: boolean;
  /** Weapons a scripted loss of this level took for good (upgrade history, outfit tier); undefined = the save holds no such
   *  loss. A save with a loss may lack the fists and the kick. */
  lostWeapons?(save: CampaignSave): readonly string[] | undefined;
  /** Actions the first completion of this level unlocks for good (part of the shared reward flow). */
  readonly unlocks?: readonly string[];
  /** Upgrade families whose first tier this level's completion makes available. */
  readonly unlocksUpgradeFamilies?: readonly UpgradeFamily[];
  /** A deliberately unarmed save (fists and kick only) stays unarmed at this level's start instead of taking its arsenal. */
  readonly keepsUnarmed?: boolean;
  /** The structurally valid campaign at this level's normal boundary (QA presets, debug level-list starts); `previous`
   *  keeps the actually arriving group. Without it a start uses a new campaign. */
  preset?(previous?: CampaignSave | null): CampaignSave;
  /** The save holds a mid-level resume point of this level (the menu offers to resume it). */
  resumable?(save: CampaignSave): boolean;
  /** While the live campaign plays this level and the game saves: refresh the level's resume record. */
  liveSave?(save: CampaignSave, world: SimWorld, live: { readonly atCheckpoint: boolean; cameraZoom(): number }): void;
  /** Whole-save validation this level owns beyond its own record (a committed hand-over); false rejects the save. */
  validSave?(save: CampaignSave): boolean;
  /** Whether this level's typed save codec admits a zero-health actor in its carried transport. */
  admitsZeroHealthTransportActor?(actor: CarriedActorView): boolean;
  /** loadComposition arguments from the campaign save (aftermath, carried survivors, companion). */
  carryIn?(campaign: CampaignSave | null | undefined): LevelCarryIn;
  /** Called after the campaign is applied and before the mission graph loads (prepares its encounters; begin() prepares again). */
  onLoaded?(world: SimWorld): void;
  /** Starts with an empty rack. */
  readonly startsUnarmed?: boolean;
  /** Entity ids the level keeps free while it spawns its own cast (a carried transport restored later). */
  reservedIds?(campaign: CampaignSave | undefined): number[] | undefined;
  /** Normalizes the save before it is applied to the level's world (a scripted arsenal loss). */
  normalizeSave?(save: CampaignSave): void;
  /** Restores carried actors from the save once the difficulty is set (a handed-over companion). */
  applyCarried?(world: SimWorld, save: CampaignSave): void;
  /** An arsenal grant of this action resets the racks to the grant (abilities stay). */
  readonly rackResetGrant?: string;
  /** Commits the level's completion to the save itself (a scripted hand-over); true = the shared completion is skipped. */
  completed?(save: CampaignSave, world: SimWorld): boolean;
  /** The mission begins during the load without a briefing: 'world' once the cast is prepared (before the assets load),
   *  'view' once the view has loaded. Without it the briefing's Start begins it. */
  readonly autoBegin?: 'world' | 'view';
  /** Saves while the level plays, besides its completion. */
  readonly autosave?: {
    /** A checkpoint is reached (the save refreshes its resume point, see `liveSave`). */
    readonly checkpointSet?: boolean;
    /** A checkpoint is restored after a death: true saves; a function first refreshes the save from the live world's campaign
     *  (and nothing is saved without one). */
    readonly checkpointRestored?: true | ((save: CampaignSave, live: CampaignSave) => void);
    /** A story signal of the level (`mission.signal`). */
    signal?(name: string): boolean;
  };
  /** Codec of the save's mid-level resume record (`levelResume`): migrate a raw record, validate a checkpoint. A level with a
   *  codec keeps that record live: it always plays with a campaign (a direct start takes its preset), the load restores the
   *  record (and its camera zoom), a restart drops it, and the campaign is saved as soon as the level is loaded. */
  readonly resume?: { migrate(raw: unknown): unknown; valid(checkpoint: unknown): checkpoint is MissionCheckpoint };
  /** Records the level's completion in the save before the shared bookkeeping (its aftermath, a doorway, the people handed over). */
  recordCompletion?(save: CampaignSave, result: MissionResult, world: SimWorld): void;
  /** Finishing unlocks the next level directly (no reward picks); without it the shared reward flow runs. */
  readonly directHandover?: boolean;
  /** The next level receives exactly the racks the courier carries (otherwise carried weapons join the reward racks). */
  readonly exactRacks?: boolean;
  /** After the carried racks are stored, on the first completion and on a replay (a scripted loss at the level's exit). */
  handedOver?(save: CampaignSave): void;
  /** The level's own save record `key` (a `CampaignLevelRecords` member): `migrate` upgrades a raw save written by an older
   *  build, `valid` checks the record against the save; a save that fails only on a `key` record loads without it (Save.decodeSave). */
  readonly saveRecord?: {
    readonly key?: string;
    migrate?(raw: Record<string, unknown>): Record<string, unknown>;
    valid(save: CampaignSave): boolean;
  };
}

/** Mission-bound lifecycle. Every member is optional; an adapter exposes only the hooks Mission calls for its level. */
export interface LevelController {
  readonly id: LevelId;
  /** Right after MissionState is created. */
  init?(): void;
  /** Mission.prepare: install the initial cast while loading. */
  prepare?(): void;
  /** Mission.begin, after onStart/activate/flushCheckpoint. */
  begin?(): void;
  /** Each tick while playing, before step evaluation. */
  update?(): void;
  /** Before a step completes. */
  beforeComplete?(objectiveId: string, cheat: boolean): void;
  /** After a step completes. */
  completed?(objectiveId: string, cheat: boolean): void;
  /** Cheat/test advance when no objective is active. Returns whether it advanced. */
  advance?(): boolean;
  /** loadCheckpoint graph walk: fast-forward a scripted gap with no objective. */
  fastForwardGap?(): boolean;
  /** Subtitle duration for a radio line; undefined = 300 ticks. */
  radioTicks?(lineId: string): number | undefined;
  /** Outbreak result counters (inside Mission's own subscription). */
  noteCivilian?(kind: 'turned' | 'escaped', id: number): void;
  /** Extra result fields, called before the stats are cloned into the result. */
  result?(): Partial<MissionResult>;
  /** After the result is built, before 'level.completed'. */
  end?(): void;
  /** Go straight to progression after the result. */
  readonly autoContinue?: boolean;
  /** Go straight to progression after this result (the level's ending carries on by itself). */
  continuesAfterResult?(): boolean;
  /** Ticks at the end of the run that are story, not route (subtracted from the result time); undefined = none. */
  storyTicksAfterRoute?(): number | undefined;
  /** Checkpoint to use on a failure. */
  failCheckpoint?(reason: FailReason, reached: (id: string) => boolean): string | undefined;
  /** Death keeps the live world instead of restoring a checkpoint. */
  keepsWorldOnDeath?(): boolean;
  /** Extra work when the world is kept. */
  onKeptWorldRespawn?(): void;

  // ---- Checkpoint contract (Mission.capture / restore / loadResume) ----
  /** Filter entities captured into a checkpoint. */
  filterCaptured?(entities: EntitySnapshot[], checkpointId: string | null): EntitySnapshot[];
  /** Read-only capture of what survives a death retry; called once at the top of restore() (never on resume). Side-effect free. */
  retainOnRetry?(checkpointId: string): unknown;
  /** Replace the whole restore; true = handled. */
  interceptRetry?(): boolean;
  /** After the checkpoint state is assigned. */
  patchRestoredState?(retained: unknown): void;
  /** On the cloned checkpoint entities before EntityStore.restore. */
  patchRestoredEntities?(entities: EntitySnapshot[], retained: unknown): void;
  /** Tick fields of the level's own mission state (`l1`...), rebased by Mission.restore right after the state is assigned. */
  readonly stateTicks?: TickFields<MissionState>;
  /** Right after world.npcs.restore(). */
  onEntitiesRestored?(): void;
  /** Right after the checkpoint seams are restored. */
  afterSeams?(retained: unknown, resume: boolean): void;
  /** After vehicles/gates/zones are rebuilt. */
  onRestored?(): void;
  /** Checkpoint seams of the controller, keyed by their saved names. */
  seams?(): Readonly<Record<string, SnapshotSeam>>;
  /** Extra getState() keys. */
  stateSnapshot?(): Record<string, unknown>;
  /** The population policy the level's state implies; see src/sim/level/worldFlags.ts. */
  worldFlags?(): LevelWorldFlags;
  /** The scripted story beat playing now (while the sim runs), from the level's own state; see src/sim/missions/story.ts.
   *  A level that has it derives the story input lock from it. */
  story?(): StoryShot | null;
  /** A live world flag from the level's own state, answered on every read (`worldFlag` in src/sim/level/worldFlags.ts). */
  worldFlag?(flag: LevelFlag): boolean;
  /** Mission.dispose. */
  dispose?(): void;

  // ---- Mission-owned policies (the shared decisions are LevelSimHooks) ----
  /** How the mission's own vehicles behave (Vehicles). */
  readonly vehicles?: LevelVehiclePolicy;
  /** Interactions the level offers ahead of its steps' own interact triggers (an E press that starts a scripted step). */
  interactions?(): readonly LevelInteraction[];
  /** The interactive gate the group currently targets (only it offers its prompt). */
  gateIsCurrent?(id: number): boolean;
}

/** An active interaction: the step it completes, its interact trigger, and whether the ground ring is drawn. */
export interface LevelInteraction {
  step: ObjectiveDef;
  trigger: Extract<Trigger, { kind: 'interact' }>;
  ring: boolean;
}

/** A mission's policy for its own vehicles (every member optional; ids are vehicle entity ids). */
export interface LevelVehiclePolicy {
  /** The mission's vehicle: the courier boards it from anywhere near its hull. */
  owns?(carId: number): boolean;
  /** A wide door zone (the group boards it). */
  wideDoor?(carId: number): boolean;
  /** Departing: no exit, no interaction and no damage. */
  locked?(carId: number): boolean;
  /** The driver may not board it yet. */
  blocksDriver?(carId: number): boolean;
  /** Parked for boarding (translation and rotation locked); undefined = not a parked vehicle. */
  parked?(carId: number): boolean | undefined;
  /** Top-speed multiplier; undefined = the ordinary unit scale. */
  speedScale?(car: import('../vehicles/types').Car): number | undefined;
  /** L9 crash APC driving controls; callbacks are declared vehicle-field seams. */
  stagedTiltCapRadians?(carId: number): number | undefined;
  engineSoundCadence?(carId: number): number | undefined;
  passengerExitSearchDepth?(carId: number): number | undefined;
  /** Boost is on this tick. */
  boost?(carId: number): boolean;
  /** Held this tick (no throttle, braking). */
  held?(carId: number): boolean;
  /** A scripted rammer: never sampled as a wreck the driven car hits. */
  scriptedRam?(carId: number): boolean;
  /** After the driven vehicle moved this tick. */
  afterDrive?(): void;
  /** An exiting passenger that separation pushed off its door spot finishes where it stands. */
  exitFinishes?(actorId: number): boolean;
  /** Scene Lab and checkpoint setup install the level-owned vehicle state through this same port. */
  install?(carId: number, on?: boolean): void;
  /** Durability and contact operations owned by the same level vehicle seam. */
  pushingProps?(car: import('../vehicles/types').Car | undefined): boolean;
  afterProps?(): void;
  canDriveAtZero?(car: import('../vehicles/types').Car): boolean;
  exitBlocked?(car: import('../vehicles/types').Car | undefined): boolean;
  destroyed?(car: import('../vehicles/types').Car): void;
  beforePhysics?(car: import('../vehicles/types').Car): void;
  absorbCrash?(car: import('../vehicles/types').Car): boolean;
  permitsBoarding?(car: import('../vehicles/types').Car): boolean;
  contactImpulse?(car: import('../vehicles/types').Car, impulse: number): void;
  releasedBoarder?(car: import('../vehicles/types').Car, target: EntitySnapshot, side: number, boarder: boolean): void;
  clearObstacle?(car: import('../vehicles/types').Car, obstacle: import('../vehicles/Obstacles').Obstacles['items'][number]): void;
  damageState?(car: import('../vehicles/types').Car): boolean;
}

/** Fixed points of the civilian outbreak tick where the mission may take a civilian over (`civilianStep`). */
export type CivilianPoint =
  /** After the vehicle yield. */
  | 'free'
  /** Before self-defence: a following column (ally or survivor). */
  | 'column';
/** What the mission does with the civilian: hold its grab clock, run its routine, skip the tick, or run the ally/survivor update. */
export type CivilianTakeover = 'skip' | 'ally' | 'survivor';

/** World services created by installWorld. */
export interface LevelWorldServices {
  /** Release level-owned world services before the world is reset. */
  dispose?(): void;
  /** Checkpoint seams keyed by their saved names. */
  seams(): Readonly<Record<string, SnapshotSeam>>;
  /** Extra getState() keys. */
  stateSnapshot(): Record<string, unknown>;
}
