import type { VehicleClearanceStrategy } from '../world/vehicleClearanceStrategy';
import type { CombatStaging } from '../ai/infected/combatStaging';
import type { FollowerBiteStrategy } from '../ai/infected/followerBiteStrategy';
import type { AuthoredApproachStrategy } from '../ai/infected/authoredApproachStrategy';
import type { EnclosureLifecycle } from '../outbreak/enclosureLifecycle';
import type { LayoutGeometryStrategy } from '../district/layoutGeometryStrategy';
import type { FireSpreadStrategy } from '../district/fireSpreadStrategy';
import type { PlacementStrategy } from '../district/placementStrategy';
import type { FollowerMotionStrategy } from '../followers/motionStrategy';
import type { CompanionGuide } from '../npc/companionGuide';
import type { ConcealmentStrategy } from '../ai/concealmentStrategy';
import type { ResidencyStrategy } from '../world/residencyStrategy';
import type { RetryStrategy } from '../missions/retryStrategy';
import type { DamageStrategy } from '../combat/damageStrategy';
import type { PursuitStrategy } from '../ai/pursuitStrategy';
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
import type { LevelRules } from './levelRules';
import type { LevelFlag, LevelWorldFlags } from './worldFlags';
import type { StoryShot } from '../missions/story';
import type { InfectedSpawn as InfectedSpawnOptions } from '../ai/types';

type Vec2 = { x: number; z: number };

export const levelIds = ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8', 'L9', 'L10'] as const;
export type LevelId = (typeof levelIds)[number];
/** The level after `id` in campaign order: undefined after the last level and for any id that is not a level. The one
 *  "next level" rule; the menus, the hand-over, prefetch and the progression screen all use it. */
export function nextLevel(id: string): LevelId | undefined {
  const i = levelIds.indexOf(id as LevelId);
  return i < 0 ? undefined : levelIds[i + 1];
}
/** A level's campaign number (L1 → 1); the save keeps progress as numbers. */
export function levelNumber(id: LevelId): number {
  return levelIds.indexOf(id) + 1;
}
/** The level with campaign number `n` (1 → L1); undefined outside the campaign. The save keeps progress as numbers. */
export function levelAt(n: number): LevelId | undefined {
  return Number.isInteger(n) && n >= 1 ? levelIds[n - 1] : undefined;
}
/** The campaign's last level number (the highest a save can unlock). */
export const lastLevelNumber = levelIds.length;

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
  /** Restores a value returned by `snapshot` (its `ticks` already rebased); called after the entity restore of a checkpoint. */
  restore(snapshot: unknown): void;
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

/** Everything the engine knows about one level. Registered once per process by src/levels/install.ts. */
/** View-side members of a level package, declared by src/presentation/levelPresentation.ts (`presentation`) through
 * module augmentation, so the sim contract names no view type. */
// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface LevelPackageViews {}
export interface LevelPackage extends LevelPackageViews {
  /** Optional district gameplay authored with this level. */
  readonly districtGameplay?: DistrictGameplay;
  /** Reusable damaged-district layout and its shell assets. */
  readonly aftermathLayout?: { prepare(layouts: DistrictLayout[]): DistrictLayout[]; readonly shellAssets: readonly string[] };
  /** Per-district overrides supplied by the active level. */
  readonly districtOverrides?: Readonly<Partial<Record<DistrictId, LevelComposition['districts'][number]['overrides']>>>;
  readonly id: LevelId;
  /** The level's name on the level list and the loading card ("The Failed Rescue"). */
  readonly title: string;
  /** Per-level values that shared systems read through `world.rules` (the loaded level's, else the defaults). */
  readonly rules: LevelRules;
  /** Build the mission graph from loaded district anchors. `districts` is set when called with a loaded world (resolves D-CURE itself). */
  mission(resolve: (district: DistrictId, anchor: string) => Anchor, districts: DistrictWorld | null): MissionDef;
  /** World services that live without or before the Mission. Runs at its fixed point in loadComposition, puts its services into
   *  `world.levelServices` before constructing them (they find each other there) and registers its own sim.tick listeners in
   *  their fixed order. */
  installWorld?(world: SimWorld, carry: LevelCarryIn): void;
  /** Install the shared district toy devices authored by this level's layouts. */
  readonly installToys?: { readonly bicycleAnchor: string; readonly bicycleParkingAnchor: string };
  /** Anchors around which the level keeps its ambient population clear. */
  readonly populationClearAnchors?: readonly string[];
  /** Physical landmarks used to plan the district's ambient pedestrian routes. */
  readonly populationLandmarks?: { readonly garage: string; readonly lab: string; readonly fireStation: string };
  /** Stable serialized labels for ambient pedestrian routines. */
  readonly populationRoutineAnchors?: { readonly walk: string; readonly look: string };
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
  /** Layout preparation while the world assembles (before the world exists; keyed by the composition). */
  readonly layout?: LevelLayoutHooks;
  /** Sight and concealment (crops, corn): infected perception, the corgi's warnings, the courier's noise. */
  /** @singleLevel Concealing crops need paired point and segment queries over the same authored landscape. */
  readonly sight?: ConcealmentStrategy;
  /** Authored spawn quotas: 'request' validates a queued request, 'queue' may defer it this tick, 'make' validates an Alpha as
   *  it is made. Throws on an authoring error (or a full authored quota at 'make'). */
  /** @singleLevel Authored region caps validate and defer spawns at three admission stages; shared population caps cannot express these quotas. */
  admitSpawn?(world: SimWorld, archetype: string, options: InfectedSpawnOptions, stage: SpawnStage): 'ok' | 'defer';
  /** The level drives this actor at a fixed point of its shared tick (boss arenas, a sealed boundary, a scripted column, the
   *  courier's respawn placement); true = consumed. */
  drivesActor?(world: SimWorld, e: EntitySnapshot, point: ActorPoint): boolean;
  /** Story protection: 'untargeted' = the infected ignore the actor entirely (waiting story actors, dormant animals, a
   *  protected crew); 'stays-human' = it stays human and standing (`playing` = the mission is not in its result phase). */
  protects?(world: SimWorld, e: EntitySnapshot, how: 'untargeted' | 'stays-human', playing: boolean): boolean;
  /** Infected brains, bites and the spawn director's reservations (src/sim/ai). */
  readonly infected?: LevelInfectedHooks;
  /** The companion (Companion, Npcs). */
  readonly companion?: CompanionGuide;
  /** Followers and other scripted NPC movement (Survivors, defence, Npcs). */
  readonly followers?: FollowerMotionStrategy;
  /** Civilians in the outbreak (Outbreak, zoo animals). */
  readonly civilians?: LevelCivilianHooks;
  /** Allied fighters (Allies). */
  readonly allies?: LevelAllyHooks;
  /** Body contact, crowd separation and the solid queries (CharacterSeparation, SolidRegistry). */
  readonly contact?: LevelContactHooks;
  /** The courier's mode in a scripted phase: 'hatch' = she fights from the vehicle's hatch; 'held' = no locomotion and no
   *  carried weapons; 'swap-locked' = weapon swaps are blocked. */
  courierMode?(world: SimWorld, mode: 'hatch' | 'held' | 'swap-locked'): boolean;
  /** Chunk residency (ChunkResidency). */
  readonly residency?: ResidencyStrategy;
  /** Damage (Damage, the Mega). */
  readonly damage?: DamageStrategy;
  /** Vehicles (Vehicles). */
  readonly vehicles?: {
    /** Top speed cap (m/s) of this damage-floor vehicle where it drives now (off the asphalt); undefined = none. */
    /** @singleLevel The damaged vehicle speed cap depends on the authored route surface under the vehicle. */
    floorSpeedCapMs?(world: SimWorld, car: EntitySnapshot): number | undefined;
  };
  /** The campaign Mega Alpha (MegaPursuit, checkpointSeams). */
  /** @singleLevel Checkpoint-dependent pursuit retention and fairness require the finale story state. */
  readonly mega?: PursuitStrategy;
  /** Death and respawn (Respawn, TrapRescue). */
  readonly respawn?: RetryStrategy;
}

/** Courier melee base damage: fists, bat and bat finisher (a bat hit with base >= `finisherFromBase`). */
export interface CourierMelee {
  readonly fists: number;
  readonly bat: number;
  readonly batFinisher: number;
  readonly finisherFromBase: number;
}

/** A Mega arena disc (`LevelRules.mega.arena`). */
export interface MegaArena {
  readonly anchor: string;
  readonly radiusM: number;
  readonly enteredState: string;
}

/** Where the spawn director asks `admitSpawn`. */
export type SpawnStage = 'request' | 'queue' | 'make';

/** Layout preparation (SimWorld.loadComposition, DistrictWorld, NPC install, hazards, pickups). */
export interface LevelLayoutHooks {
  /** Authored set-piece clearance rejects pickup positions and carried-in displaced props. */
  readonly placement?: PlacementStrategy;

  /** Authored fire-proof surfaces and road segments constrain vegetation fire spread. */
  /** @singleLevel Authored evacuation surfaces and crossing roads jointly constrain fire spread in one landscape. */
  readonly fire?: FireSpreadStrategy;

  /** A level builds and decorates its district geometry, walkable boundary and barricade slots before simulation starts. */
  readonly geometry?: LayoutGeometryStrategy;
}

/** Infected decisions (src/sim/ai, Outbreak turns). */
export interface LevelInfectedHooks {
  /** Authored approach behavior advances scripted legs and determines how an army pursuit closes during a retreat. */
  readonly approach?: AuthoredApproachStrategy;

  /** Follower bite behavior selects squad contact recipients and applies roster-owned bite wounds. */
  readonly bites?: FollowerBiteStrategy;

  /** Authored combat staging keeps a scripted reveal and its stunt attacks consistent across shared brains and damage. */
  /** @singleLevel A scripted reveal, stunt actor and its protected special attack share one staging contract. */
  readonly staging?: CombatStaging;

  /** Once per infected tick, before any body moves (per-tick level state the brains read). */
  /** @singleLevel Forecourt preparation runs before any brain moves and requires the authored door-release state. */
  beforeTick?(world: SimWorld): void;
  /** Turn slots kept free for authored arrivals, given the director's reservation. */
  turnReserve?(world: SimWorld, victim: EntitySnapshot, reserved: number): number;
  /** Far human crowds keep swept motion every tick but decide on six stable slots. */
  /** @singleLevel The finale returns its distant crowd to full-rate decisions; this is a story-dependent scheduling choice. */
  farCrowdSlots?(world: SimWorld): boolean;
  /** The Mega's rage roar calls the level's encounter wave. */
  /** @singleLevel A rage roar delegates wave creation to the level encounter service. */
  alphaWave?(world: SimWorld): void;
}

/** Civilian decisions in the outbreak (Outbreak, Npcs). */
export interface LevelCivilianHooks {
  /** Enclosure lifecycle determines when authored animals leave their activities and how they transform during their fight. */
  /** @singleLevel Zoo enclosure release and in-fight animal transformation form one authored lifecycle. */
  readonly enclosures?: EnclosureLifecycle;

  /** Takes a civilian over at a fixed point of its outbreak tick; undefined = the shared routine. */
  step?(world: SimWorld, e: EntitySnapshot, point: CivilianPoint): CivilianTakeover | undefined;
  /** A grabbed evacuee struggles free on its own this tick (true = rescued). */
  /** @singleLevel Truck evacuation grants a timed self-rescue to its own roster, not to ordinary grabbed civilians. */
  strugglesFree?(world: SimWorld, e: EntitySnapshot): boolean;
  /** A civilian ally the level shelters (it covers only people caught among the residents). */
  /** @singleLevel Only the level roster can distinguish rescued shelter residents from ambient civilians. */
  shelterResident?(world: SimWorld, id: number): boolean;
}

/** Allied fighter decisions (Allies). */
export interface LevelAllyHooks {
  /** Authored allied target selection and retreat behavior. */
  readonly tactics?: AllyCombatStrategy;
  /** Officers keep finishing their firing-position steps without a target (station phase). */
  /** @singleLevel The station-to-street transition determines whether an idle officer finishes a firing step or regroups. */
  officersHoldSteps?(world: SimWorld): boolean;
  /** Allied rifle stagger on this infected; undefined = the ordinary 0.25. */
  stagger?(world: SimWorld, victim: EntitySnapshot): number | undefined;
}

/** Body contact and solid-query decisions (CharacterSeparation, SolidRegistry, Npcs traffic). */
export interface LevelContactHooks {
  /** The party waits in a narrow queue (bodies keep tight radii, the companion holds its spot). */
  /** @singleLevel Metro ingress changes party spacing only while its authored narrow queue is active. */
  queueing?(world: SimWorld): boolean;
  /** The stationary courier yields to her own followers (boarding doors). */
  /** @singleLevel Boarding doors require the stationary courier to yield only during active boarding. */
  courierYields?(world: SimWorld): boolean;
  /** A follower whose step the final collision pass rejects at a solid corpse or another follower keeps its resolved motion
   *  (no pushing into the same body again). */
  /** @singleLevel Departure formation owns contact recovery while its column moves past corpses and other evacuees. */
  keepsResolvedMomentum?(world: SimWorld): boolean;
  /** This body is exempt from crowd separation (a timed escort crossing a crowd). */
  /** @singleLevel A timed evacuation escort must cross a crowd without separation reversing its scripted travel. */
  separationExempt?(world: SimWorld, e: EntitySnapshot): boolean;
  /** This civilian takes a single separation pass in a large crowd. */
  /** @singleLevel Crowded truck evacuation matches one correction pass without changing separation elsewhere. */
  singleSeparationPass?(world: SimWorld, e: EntitySnapshot): boolean;
  /** Traffic detours round a standing courier's inner combat rings. */
  /** @singleLevel The war and collapse phases route traffic around the stationary courier combat rings. */
  courierRingDetour?(world: SimWorld): boolean;
  /** Moving convoy clearance uses the same hull model for passengers and nearby bodies. */
  /** @singleLevel Posed moving vehicles supply passenger support and clearance from the same convoy geometry. */
  readonly convoy?: VehicleClearanceStrategy;
}

/** Fixed points of the shared actor ticks where a level may take an actor over (`drivesActor`). */
export type ActorPoint =
  /** Every infected, after the held/dead gate and before pursuit, scripts and brains. */
  | 'infected'
  /** A human-brain infected, at the top of its brain step. */
  | 'human-brain'
  /** The companion at the top of its tick (boarding a level vehicle). */
  | 'companion-boarding'
  /** The actor's pose this tick (no ground snap). */
  | 'pose'
  /** The courier's respawn placement (after the threat clear). */
  | 'respawn';

/** Campaign policy for the composition roots. */
export interface LevelCampaign {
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
  result?(): Partial<MissionResult> & Record<string, unknown>;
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
  flag?(flag: LevelFlag): boolean;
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
  /** Fixed speed share; undefined = the ordinary share. */
  speedCap?(carId: number): number | undefined;
  /** Boost is on this tick. */
  boost?(carId: number): boolean;
  /** Held this tick (no throttle, braking). */
  held?(carId: number): boolean;
  /** A scripted rammer: never sampled as a wreck the driven car hits. */
  scriptedRam?(carId: number): boolean;
  /** Staged while its driver drives it: tilt capped at 20 degrees and the engine loop emitted. */
  staged?(carId: number): boolean;
  /** After the driven vehicle moved this tick. */
  afterDrive?(): void;
  /** Door spots searched per side when a passenger exits; undefined = 4. */
  exitOffsets?(): number;
  /** An exiting passenger that separation pushed off its door spot finishes where it stands. */
  exitFinishes?(actorId: number): boolean;
}

/** Fixed points of the civilian outbreak tick where the mission may take a civilian over (`civilianStep`). */
export type CivilianPoint =
  /** A hidden civilian (inside a vehicle or building). */
  | 'hidden'
  /** After the stun check and the shelter cower. */
  | 'calm'
  /** After the vehicle yield. */
  | 'free'
  /** Before self-defence: a following column (ally or survivor). */
  | 'column'
  /** After the ally/survivor updates. */
  | 'sheltered';
/** What the mission does with the civilian: hold its grab clock, run its routine, skip the tick, or run the ally/survivor update. */
export type CivilianTakeover = 'held' | 'routine' | 'skip' | 'ally' | 'survivor';

/** World services created by installWorld. */
export interface LevelWorldServices {
  /** Checkpoint seams keyed by their saved names. */
  seams(): Readonly<Record<string, SnapshotSeam>>;
  /** Extra getState() keys. */
  stateSnapshot(): Record<string, unknown>;
}
