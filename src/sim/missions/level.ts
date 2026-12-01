/**
 * The contract between the mission engine / shared systems and a level package (src/levels/LN). Shared code knows a
 * level only through these types and the registry (levelRegistry.ts); it never imports level code. One level is active
 * per world, so a hook's call order across levels never matters, only its position inside the engine.
 */
import type { SimWorld } from '../world/SimWorld';
import type { Mission } from './Mission';
import type { EntitySnapshot } from '../world/types';
import type { Anchor, FailReason, MissionCheckpoint, MissionDef, MissionResult, ObjectiveDef, Trigger } from './types';
import type { DistrictId, DistrictLayout, Placement } from '../../levels/districts/types';
import type { DistrictWorld } from '../world/DistrictWorld';
import type { L1Aftermath } from '../../levels/continuity';
import type { CampaignSave } from '../progression/Campaign';
import type { LevelRules } from './levelRules';
import type { LevelPresentation } from './levelPresentation';
import type { NavGrid } from '../ai/NavGrid';
import type { InfectedSpawn as InfectedSpawnOptions } from '../ai/infected/InfectedSystem';

type Vec2 = { x: number; z: number };

export const levelIds = ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8', 'L9', 'L10'] as const;
export type LevelId = (typeof levelIds)[number];

/** A checkpoint seam: state that a checkpoint captures and a retry restores (structured-cloneable). */
export interface SnapshotSeam {
  /** Serializable state, structured-cloneable; called when a checkpoint is captured. */
  snapshot(): unknown;
  /** Restores a value returned by `snapshot`; called after the entity restore of a checkpoint. */
  restore(snapshot: unknown): void;
}

/** Inputs a level may need while the world assembles (the extra loadComposition arguments). */
export interface LevelCarryIn {
  aftermath: L1Aftermath | null;
  carriedSurvivors?: readonly EntitySnapshot[];
  carriedCompanion?: EntitySnapshot;
}

/** Everything the engine knows about one level. Registered once per process by src/levels/install.ts. */
export interface LevelPackage {
  readonly id: LevelId;
  /** Per-level values that shared systems read through worldRules()/missionRules(). */
  readonly rules: LevelRules;
  /** Build the mission graph from loaded district anchors. `districts` is set when called with a loaded world (L10 resolves D-CURE itself). */
  mission(resolve: (district: DistrictId, anchor: string) => Anchor, districts: DistrictWorld | null): MissionDef;
  /** Layout preparation before the DistrictWorld is built (L2 also takes the L1 aftermath). */
  prepareLayouts?(layouts: DistrictLayout[], aftermath: L1Aftermath | null): DistrictLayout[];
  /** World services that live without or before the Mission. Runs at its fixed point in loadComposition, puts its services into
   *  `world.levelServices` before constructing them (they find each other there) and registers its own sim.tick listeners in
   *  their fixed order. */
  installWorld?(world: SimWorld, carry: LevelCarryIn): void;
  /** Mission-bound controller, constructed in the Mission constructor before MissionState exists; null when the def does not ask for it. */
  createController(mission: Mission): LevelController | null;
  /** Campaign/composition-root policy (Game.ts, tools/sim-runner/levels.ts). */
  readonly campaign: LevelCampaign;
  /** What shared views may ask about this level (levelPresentation.ts). */
  readonly presentation?: LevelPresentation;
  /** Hook points shared systems call; read through worldHooks()/missionHooks() (levelRules.ts). */
  readonly hooks?: LevelSimHooks;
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
  /** The level's own travel for this follower: the follower tick result, or undefined when the level does not take over. */
  travel?(armed: boolean, group: Vec2): boolean | undefined;
}

/**
 * Behaviour a level adds at fixed points of the shared systems. Every hook is optional and receives the world; a level
 * defines only the hooks it needs. "W" hooks are looked up by the loaded scenario (`worldHooks`), "M" hooks by the
 * loaded mission (`missionHooks`), matching how each call site found its level before the extraction.
 */
export interface LevelSimHooks {
  // ---- World assembly (keyed by the composition, before the world exists) ----
  /** Adjust a district's layout before it is decayed and baked (farm landscape, extra solids). */
  districtLayout?(districtId: string, layout: DistrictLayout): void;
  /** Placement ids of a district that the level replaces with its own breakable geometry (no static collider). */
  replacedPlacements?(districtId: string): ReadonlySet<string> | undefined;
  /** Extra fire-proof surfaces of a district (an evacuation lane) for the fire spread checks. */
  fireSurfaces?(districtId: string, placements: readonly Placement[]): DistrictLayout['surfaces'] | undefined;
  /** A vegetation fire never spreads across this segment (authored road lanes). */
  fireBreak?(a: Vec2, b: Vec2): boolean;
  /** A pickup may not be placed here (scripted convoy stops and lanes). Keyed by the mission id, else the composition. */
  pickupBlocked?(at: Vec2, radius: number): boolean;
  /** The walkable area of a district in district-local coordinates, instead of its bounds polygon. */
  districtContains?(x: number, z: number): boolean;

  // ---- Perception and spawning ----
  /** W: a point inside concealing cover (crops) limits infected sight there and hides an infected from the corgi. */
  concealedAt?(world: SimWorld, x: number, z: number): boolean;
  /** W: extra sight blocker between two ground points. */
  sightBlocked?(world: SimWorld, from: Vec2, to: Vec2): boolean;
  /** M: a human the infected ignore entirely (waiting story actors, dormant animals). */
  ignoredByInfected?(world: SimWorld, e: EntitySnapshot): boolean;
  /** M: a crew member the infected never target while the level protects it. */
  crewProtected?(world: SimWorld, e: EntitySnapshot): boolean;
  /** M: a story actor that stays human and standing (`playing` = the mission is not in its result/progression phase). */
  storyProtected?(world: SimWorld, e: EntitySnapshot, playing: boolean): boolean;
  /** W: validate a queued infected spawn request (throws on an authoring error). */
  spawnRequested?(world: SimWorld, archetype: string, options: InfectedSpawnOptions, tier: 'high' | 'low'): void;
  /** W: false defers a queued spawn this tick (authored quotas). */
  spawnAdmitted?(world: SimWorld, archetype: string, options: InfectedSpawnOptions, tier: 'high' | 'low'): boolean;
  /** W: validate an Alpha spawn when it is made (throws on an authoring error or a full authored quota). */
  spawnChecked?(world: SimWorld, archetype: string, options: InfectedSpawnOptions, tier: 'high' | 'low'): void;

  // ---- Infected brains (src/sim/ai/infected) ----
  /** W: once per infected tick, before any body moves (per-tick level state the brains read). */
  beforeInfectedTick?(world: SimWorld): void;
  /** W: the level drives this actor at a fixed point of its shared tick (a sealed boundary before an infected brain, a
   *  forecourt diversion at the top of the human brain); true = consumed. The mission-bound twin is LevelController.drivesActor. */
  drivesActor?(world: SimWorld, e: EntitySnapshot, point: ActorPoint): boolean;
  /** W: this scripted walker is on a level-owned leg sequence (a hit keeps it); with `arrived` the level also advances it. */
  scriptedLeg?(world: SimWorld, e: EntitySnapshot, arrived: boolean): boolean;
  /** W: the human brain resolves a retreat lunge reached during its move. */
  retreatLunge?(world: SimWorld, tier: 'high' | 'low'): boolean;
  /** W: a following squad member: the infected also land melee hits on him, and a bite costs his shown health first. */
  squadMember?(world: SimWorld, id: number): boolean;
  /** W: a bite on this follower costs its shown health first (true = the bite is absorbed). */
  woundsFollower?(world: SimWorld, target: EntitySnapshot, biter: EntitySnapshot): boolean;
  /** W: a scripted beat in which nobody starts a new swing at the courier. */
  swingsHeld?(world: SimWorld): boolean;
  /** W: a level-staged special attack: hits and stuns never cancel it, and a hit never interrupts its windup. */
  authoredSpecial?(world: SimWorld, attack: { attackId: number; move: string }): boolean;
  /** W: turn slots kept free for authored arrivals, given the director's reservation (LevelController.turnReserve is the mission twin). */
  turnReserve?(world: SimWorld, victim: EntitySnapshot, reserved: number): number;
  /** W: a soldier rescues a grabbed evacuee first (highest target priority). */
  rescueFirst?(world: SimWorld, victimId: number): boolean;

  // ---- Followers, companion, NPC movement ----
  /** W: the level owns this actor's pose this tick (no ground snap). */
  ownsPose?(world: SimWorld, e: EntitySnapshot): boolean;
  /** M: the party waits in a narrow queue (bodies keep tight radii, the companion holds its spot). */
  queueing?(world: SimWorld): boolean;
  /** M: the navigation grid an NPC routes on instead of the infected grid. */
  npcNavigation?(world: SimWorld, e: EntitySnapshot): NavGrid | undefined;
  /** W: a separated companion follows the reverse flow field even when it is close (breach catch-up). */
  companionFlowCatchup?(world: SimWorld): boolean;
  /** M: the level boards the companion this tick (true = handled, skip the companion tick). */
  companionBoarding?(world: SimWorld, e: EntitySnapshot): boolean;
  /** M: the level drives the companion this tick (true = handled). */
  companionOverride?(world: SimWorld, e: EntitySnapshot): boolean;
  /** W: a lookout spot the companion holds instead of following (arena fights). */
  companionLookout?(world: SimWorld, player: EntitySnapshot, dog: EntitySnapshot): Vec2 | null;
  /** M: the grid a far companion routes on to its lookout. */
  companionLookoutNav?(world: SimWorld): NavGrid | undefined;
  /** W: where the companion goes instead of the courier's trail (a threshold it must clear), or null. */
  companionThreshold?(world: SimWorld, player: EntitySnapshot, dog: EntitySnapshot): Vec2 | null;
  /** W: the moving courier's escort shoulder the companion trots to, or null. */
  companionShoulder?(world: SimWorld): Vec2 | null | undefined;
  /** W: the companion's lead time and follow pace in a scripted phase (overrides the level's ordinary values). */
  companionPhase?(world: SimWorld): { leadS: number; paceMs: number; paceWithinM: number } | undefined;

  /** M or W: the level drives this follower this tick (true = handled). */
  followerOverride?(world: SimWorld, e: EntitySnapshot): boolean;
  /** M or W: the level's record of a follower defending itself. */
  followerDefence?(world: SimWorld, e: EntitySnapshot): FollowerDefence | undefined;
  /** M: a scripted entry goal the follower walks to first (into a shelter). */
  survivorIngress?(world: SimWorld, e: EntitySnapshot): Vec2 | undefined;

  // ---- Body contact ----
  /** W: the stationary courier yields to her own followers (boarding doors). */
  courierYields?(world: SimWorld): boolean;
  /** W: this body is exempt from crowd separation (a timed escort crossing a crowd). */
  separationExempt?(world: SimWorld, e: EntitySnapshot): boolean;
  /** W: this civilian takes a single separation pass in a large crowd. */
  singleSeparationPass?(world: SimWorld, e: EntitySnapshot): boolean;

  // ---- Courier and combat ----
  /** M: the courier fights from the vehicle's hatch (on-foot weapons while driving). */
  hatchCombat?(world: SimWorld): boolean;
  /** M: a scripted phase holds the courier (no locomotion, no carried weapons). */
  playerHeld?(world: SimWorld): boolean;
  /** M: weapon swaps are blocked (boss fights). */
  weaponSwapBlocked?(world: SimWorld): boolean;

  // ---- Mega Alpha, chunk residency, body solids ----
  /** W: the Mega's rage roar calls the level's encounter wave. */
  alphaWave?(world: SimWorld): void;
  /** M: the moving vehicle's collision support point that chunk residency keeps loaded. */
  residencySupport?(world: SimWorld): Vec2 | null | undefined;
  /** W: a living level actor that chunk residency never sleeps (roadblock members). */
  residencyHolds?(world: SimWorld, id: number): boolean;
  /** W: admitted actors chunk residency never trims for the director cap (a finale assault). */
  residencyPinned?(world: SimWorld): ReadonlySet<number>;
  /** M: a level follower crossing nav-only walkway edges back to its column. */
  crossesNavOnly?(world: SimWorld, e: EntitySnapshot): boolean;
  /** M: the vehicle hull a hidden passenger rides in. */
  passengerHull?(world: SimWorld, e: EntitySnapshot): number | undefined;
  /** M: false = the point is inside a moving convoy's clearance for this body. */
  clearOfConvoy?(world: SimWorld, at: Vec2, e: EntitySnapshot, radius: number): boolean | undefined;
  /** M: squad ids the trap rescue carries along with the courier. */
  rescueSquad?(world: SimWorld): readonly number[] | undefined;

  // ---- Damage ----
  /** W: this hit does nothing at all (protected followers, safe rooms). */
  damageImmune?(world: SimWorld, hit: { actionId: string; type: string }, source: EntitySnapshot, target: EntitySnapshot): boolean;
  /** W: the pursuing Mega can be killed for good. */
  megaVulnerable?(world: SimWorld): boolean;

  // ---- Respawn ----
  /** M: release an infected pushed off the respawn anchor from anything it rides. */
  onRespawnPush?(world: SimWorld, e: EntitySnapshot): void;
  /** W: after the threat clear around the respawn anchor. */
  afterRespawnClear?(world: SimWorld, anchor: Vec2, pursueM: number, delayTicks: number): void;
  /** M: the level places the courier itself (true = handled). */
  respawnOverride?(world: SimWorld): boolean;
}

/** Fixed points of the shared actor ticks where a level may take an actor over (`drivesActor`). */
export type ActorPoint =
  /** Every infected, after the held/dead gate and before pursuit, scripts and brains. */
  | 'infected'
  /** A human-brain infected, at the top of its brain step. */
  | 'human-brain';

/** Campaign policy for the composition roots. */
export interface LevelCampaign {
  /** loadComposition arguments from the campaign save (L2 aftermath, L7/L8 carried survivors, L8 companion). */
  carryIn?(campaign: CampaignSave | null | undefined): LevelCarryIn;
  /** Called after the campaign is applied and before the mission graph loads (L7 prepares its encounters; begin() prepares again). */
  onLoaded?(world: SimWorld): void;
  /** Starts with an empty rack (L1). */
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
  /** Codec of the save's mid-level resume record (`cureResume`): migrate a raw record, validate a checkpoint. */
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
  /** Right after world.npcs.restore(delta). */
  onEntitiesRestored?(delta: number): void;
  /** Right after the checkpoint seams are restored. */
  afterSeams?(retained: unknown, resume: boolean): void;
  /** After vehicles/gates/zones are rebuilt. */
  onRestored?(delta: number): void;
  /** Checkpoint seams of the controller, keyed by their saved names. */
  seams?(): Readonly<Record<string, SnapshotSeam>>;
  /** Extra getState() keys. */
  stateSnapshot?(): Record<string, unknown>;
  /** Mission.dispose. */
  dispose?(): void;

  // ---- Decisions of the shared systems (mission-bound; LevelSimHooks holds the scenario-bound ones) ----
  /** The level drives this actor at a fixed point of its shared tick (boss arenas); true = consumed. */
  drivesActor?(e: EntitySnapshot, point: ActorPoint): boolean;
  /** Arrival tolerance (m) at a scripted walker's point; undefined = 0.6 m. */
  scriptArrivalM?(e: EntitySnapshot): number | undefined;
  /** The level's army is in full retreat: army-bound approaches run, and a grabbed soldier needs a rescue. */
  armyRetreating?(): boolean;
  /** Directed pursuits of someone other than the courier close at chase pace (no investigation walk). */
  pressAtChasePace?(): boolean;
  /** Traffic detours round a standing courier's inner combat rings. */
  courierRingDetour?(): boolean;
  /** Far human crowds decide at full rate again (`rules.infected.farCrowdSlots` off for the finale). */
  crowdSlotsSuspended?(): boolean;
  /** Takes a civilian over at a fixed point of its outbreak tick (Outbreak.update); undefined = the shared routine. */
  civilianStep?(e: EntitySnapshot, point: CivilianPoint): CivilianTakeover | undefined;
  /** A grabbed evacuee struggles free on its own this tick (true = rescued). */
  strugglesFree?(e: EntitySnapshot): boolean;
  /** Pens and enclosures are open (animals stop their enclosure activities). */
  enclosuresOpen?(): boolean;
  /** A bitten animal turns in place (no collapse and rise) while its fight runs. */
  turnsInPlace?(e: EntitySnapshot): boolean;
  /** Turn slots kept free for authored arrivals, given the director's reservation (the mission adds or releases its own). */
  turnReserve?(victim: EntitySnapshot, reserved: number): number;
  /** Officers keep finishing their firing-position steps without a target (station phase). */
  officersHoldSteps?(): boolean;
  /** The ally column's own movement for a following retreating guard (true = the level moved it). */
  columnStep?(e: EntitySnapshot): void;
  /** Allies never shoot at this point (an arena fight zone they wait outside). */
  holdsFireAt?(at: { x: number; z: number }): boolean;
  /** A following officer runs to its order while the courier crosses the covered exit (the army covers the retreat). */
  coversRetreat?(e: EntitySnapshot, player: EntitySnapshot): boolean;
  /** A civilian ally the level shelters (it covers only people caught among the residents). */
  shelterResident?(id: number): boolean;
  /** Allied rifle stagger on this infected; undefined = the ordinary 0.25. */
  allyStagger?(victim: EntitySnapshot): number | undefined;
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
