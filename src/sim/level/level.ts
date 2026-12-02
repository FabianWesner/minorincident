/**
 * The contract between the mission engine / shared systems and a level package (src/levels/LN). Shared code knows a
 * level only through these types and the registry (levelRegistry.ts); it never imports level code. One level is active
 * per world, so a hook's call order across levels never matters, only its position inside the engine.
 */
import type { LevelPrefetch, LevelShell } from '../missions/levelShell';
import type { SimWorld } from '../root/SimWorld';
import type { Mission } from '../missions/Mission';
import type { EntitySnapshot, GameEvent } from '../world/types';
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
import type { DistrictId, DistrictLayout, Placement } from '../../content/districts/types';
import type { DistrictWorld } from '../world/DistrictWorld';
import type { TownAftermath } from '../district/continuity';
import type { CampaignSave } from '../progression/Campaign';
import type { LevelRules } from './levelRules';
import type { LevelFlag, LevelWorldFlags } from './worldFlags';
import type { StoryShot } from '../missions/story';
import type { NavGrid } from '../nav/NavGrid';
import type { FollowPlan } from '../followers/types';
import type { BarricadeSlot } from '../interact/Barricades';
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
 * `l7EncountersOf(world)`). This is the one place a level changes shared behaviour (a one-level switch is a member here, not a
 * LevelRules flag); tuning values of shared mechanisms live in LevelRules, views in LevelPresentation, the mission lifecycle
 * in LevelController.
 */
export interface LevelSimHooks {
  /** Layout preparation while the world assembles (before the world exists; keyed by the composition). */
  readonly layout?: LevelLayoutHooks;
  /** Sight and concealment (crops, corn): infected perception, the corgi's warnings, the courier's noise. */
  readonly sight?: {
    /** A point inside concealing cover limits infected sight there and hides an infected from the corgi. */
    concealedAt?(world: SimWorld, x: number, z: number): boolean;
    /** Extra sight blocker between two ground points. */
    blocked?(world: SimWorld, from: Vec2, to: Vec2): boolean;
    /** Path cost factor of the infected grids inside concealing cover; undefined = cover costs nothing extra. */
    concealedPathCost?(world: SimWorld): number | undefined;
    /** Archetype sight (m) when the observer or the courier stands in concealing cover (14 m otherwise); undefined = cover
     *  never limits archetype sight. */
    concealedSightM?(world: SimWorld): number | undefined;
  };
  /** Close awareness of the infected (Perception). */
  readonly perception?: {
    /** Every infected (not only Alphas) hears and smells nearby humans through cover. */
    closeAwarenessAll?(world: SimWorld): boolean;
    /** Close awareness hears a fixed floor radius (`rules.perception.hearingM`) plus the courier's running and shots, instead
     *  of per-target radii from each human's motion. */
    hearingFloor?(world: SimWorld): boolean;
    /** Target choice counts the courier this many metres farther (negative = closer); undefined = the system's pressure bias. */
    courierPriorityM?(world: SimWorld): number | undefined;
  };
  /** Weather (WeatherSystem). */
  readonly weather?: {
    /** Fog while the courier is within `radiusM` of a mission anchor (story-position weather: no snow/rain inside). */
    fogZones?(world: SimWorld): readonly { readonly anchor: string; readonly radiusM: number }[];
  };
  /** Pushable props, toys and barricades (Toys, Barricades, InteractionView). */
  readonly props?: {
    /** The story event that arms the parked car alarms (they stay dormant until then); asked once as the toys are built;
     *  undefined = only `armAlarms()`. */
    alarmsArmOn?(world: SimWorld): GameEvent['type'] | undefined;
    /** Barricade group the infected vault like low wire, and the archetypes that climb it; undefined = none. */
    wire?(world: SimWorld): { readonly group: string; readonly climbers: readonly string[] } | undefined;
    /** Height of a barricade slot authored on raised ground: the entity stands there and its slab occupies that band;
     *  undefined = ground level. */
    raisedSlotY?(world: SimWorld, slotId: string): number | undefined;
    /** A saved pushable whose placement id is unknown (regenerated route dressing) is kept at its saved pose (PropSystem). */
    keepsUnknownPushables?(world: SimWorld): boolean;
    /** Archetype of the level's service gates: a barricade leaf drawn open or shut, braced by low props (a quarter of its
     *  height), attacked by the human brain when it blocks a remembered pursuit; undefined = none. */
    serviceGate?(world: SimWorld): string | undefined;
  };
  /** Authored spawn quotas: 'request' validates a queued request, 'queue' may defer it this tick, 'make' validates an Alpha as
   *  it is made. Throws on an authoring error (or a full authored quota at 'make'). */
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
  readonly companion?: LevelCompanionHooks;
  /** Followers and other scripted NPC movement (Survivors, defence, Npcs). */
  readonly followers?: LevelFollowerHooks;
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
  readonly residency?: {
    /** The moving vehicle's collision support point kept loaded. */
    support?(world: SimWorld): Vec2 | null | undefined;
    /** A living level actor residency never sleeps (roadblock members). */
    holds?(world: SimWorld, id: number): boolean;
    /** Admitted actors residency never trims for the director cap (a finale assault). */
    pinned?(world: SimWorld): ReadonlySet<number>;
  };
  /** Damage (Damage, the Mega). */
  readonly damage?: {
    /** This hit does nothing at all (protected followers, safe rooms). */
    immune?(world: SimWorld, hit: { actionId: string; type: string }, source: EntitySnapshot, target: EntitySnapshot): boolean;
    /** The pursuing Mega can be killed for good. */
    megaVulnerable?(world: SimWorld): boolean;
    /** The courier's authored melee base damage, replacing the weapon's own; undefined = the weapon's own. */
    courierMelee?(world: SimWorld): CourierMelee | undefined;
  };
  /** Vehicles (Vehicles). */
  readonly vehicles?: {
    /** Top speed cap (m/s) of this damage-floor vehicle where it drives now (off the asphalt); undefined = none. */
    floorSpeedCapMs?(world: SimWorld, car: EntitySnapshot): number | undefined;
  };
  /** The campaign Mega Alpha (MegaPursuit, checkpointSeams). */
  readonly mega?: {
    /** The arena disc (`radiusM` round the mission anchor `anchor`) that holds the Mega in phase 3 and while the courier holds
     *  her position; the pursuit sets the mission state `enteredState` once the Mega has entered it; undefined = none. */
    arena?(world: SimWorld): MegaArena | undefined;
    /** The trail pursuer's respawn fairness gap (m) at this point of the story; undefined = the profile's gap. */
    trailGapM?(world: SimWorld): number | undefined;
    /** A restore at the current checkpoint keeps a living Mega at its captured position (no respawn fairness gap). */
    keptOnRestore?(world: SimWorld): boolean;
  };
  /** Death and respawn (Respawn, TrapRescue). */
  readonly respawn?: {
    /** An infected's focus on the courier survives a respawn. */
    keepsFocus?(world: SimWorld): boolean;
    /** Retry mercy at the current checkpoint: the threat clear and pursuit ring (m) and the delay (s); undefined = the
     *  ordinary respawn rule. */
    mercy?(world: SimWorld): { readonly clearM: number; readonly pursueM: number; readonly delayS: number } | undefined;
    /** Release an infected pushed off the respawn anchor from anything it rides. */
    push?(world: SimWorld, e: EntitySnapshot): void;
    /** After the threat clear around the respawn anchor. */
    afterClear?(world: SimWorld, anchor: Vec2, pursueM: number, delayTicks: number): void;
    /** Squad ids the trap rescue carries along with the courier. */
    rescueSquad?(world: SimWorld): readonly number[] | undefined;
  };
}

/** Courier melee base damage: fists, bat and bat finisher (a bat hit with base >= `finisherFromBase`). */
export interface CourierMelee {
  readonly fists: number;
  readonly bat: number;
  readonly batFinisher: number;
  readonly finisherFromBase: number;
}

/** A Mega arena disc (`LevelSimHooks.mega.arena`). */
export interface MegaArena {
  readonly anchor: string;
  readonly radiusM: number;
  readonly enteredState: string;
}

/** Where the spawn director asks `admitSpawn`. */
export type SpawnStage = 'request' | 'queue' | 'make';

/** Layout preparation (SimWorld.loadComposition, DistrictWorld, NPC install, hazards, pickups). */
export interface LevelLayoutHooks {
  /** Before the DistrictWorld is built: the level's own geometry, the destructible stock, the carried-in aftermath. */
  prepare?(layouts: DistrictLayout[], carry: LevelCarryIn['aftermath']): DistrictLayout[];
  /** Adjust one district's layout after its decor joined and before it is decayed and baked (farm landscape, extra solids). */
  district?(districtId: string, layout: DistrictLayout): void;
  /** Placement ids of a district that the level replaces with its own breakable geometry (no static collider). */
  replacedPlacements?(districtId: string): ReadonlySet<string> | undefined;
  /** The walkable area of a district in district-local coordinates, instead of its bounds polygon. */
  contains?(x: number, z: number): boolean;
  /** An authored lamp anchor in this power group follows that group instead of its placement's. */
  anchorPowered?(powerGroup: string): boolean;
  /** Extra fire-proof surfaces of a district (an evacuation lane) for the fire spread checks. */
  fireSurfaces?(districtId: string, placements: readonly Placement[]): DistrictLayout['surfaces'] | undefined;
  /** A vegetation fire never spreads across this segment (authored road lanes). */
  fireBreak?(a: Vec2, b: Vec2): boolean;
  /** A pickup may not be placed here (scripted convoy stops and lanes). */
  pickupBlocked?(at: Vec2, radius: number): boolean;
  /** Render-only decor this level authors for a district (`src/sim/district/decor.ts`); undefined = not this level's district.
   *  Asked of every package, so sandbox compositions of the district get it too. */
  decor?(districtId: DistrictId, placements: readonly Placement[]): Placement[] | undefined;
  /** Barricade slots of the assembled districts (building rails, defence lines). */
  barricades?(world: DistrictWorld): BarricadeSlot[];
  /** A carried-in displaced prop or aftermath record may not stay here (a level set piece); it is left out. Asked of the
   *  current level for carried props, and of every package when a town aftermath is captured (sim/district/continuity). */
  displacedBlocked?(at: Vec2): boolean;
  /** The world keeps the carried-in aftermath's dynamic part (displaced props, toys). */
  keepsAftermath?(): boolean;
  /** Level assembly returns carried-in displaced furniture that would stand on a road to its home pose. */
  rejectsDisplacedOnRoads?(): boolean;
  /** A displaced prop is returned home out of the exit strip in front of this district anchor; undefined = none. */
  clearExitAnchor?(): string | undefined;
}

/** Infected decisions (src/sim/ai, Outbreak turns). */
export interface LevelInfectedHooks {
  /** Once per infected tick, before any body moves (per-tick level state the brains read). */
  beforeTick?(world: SimWorld): void;
  /** This scripted walker is on a level-owned leg sequence (a hit keeps it); with `arrived` the level also advances it. */
  scriptedLeg?(world: SimWorld, e: EntitySnapshot, arrived: boolean): boolean;
  /** Arrival tolerance (m) at a scripted walker's point; undefined = 0.6 m. */
  scriptArrivalM?(world: SimWorld, e: EntitySnapshot): number | undefined;
  /** The human brain resolves a retreat lunge reached during its move. */
  retreatLunge?(world: SimWorld): boolean;
  /** A scripted beat in which nobody starts a new swing at the courier. */
  swingsHeld?(world: SimWorld): boolean;
  /** The pursuer is the actor of a level-staged stunt this tick (its special-move presentation; the pursuit keeps its route). */
  stagedStunt?(world: SimWorld, e: EntitySnapshot): boolean;
  /** A level-staged special attack: hits and stuns never cancel it, and a hit never interrupts its windup. */
  authoredSpecial?(world: SimWorld, attack: { attackId: number; move: string }): boolean;
  /** A following squad member: the infected also land melee hits on him, and a bite costs his shown health first. */
  squadMember?(world: SimWorld, id: number): boolean;
  /** A bite on this follower costs its shown health first (true = the bite is absorbed). */
  woundsFollower?(world: SimWorld, target: EntitySnapshot, biter: EntitySnapshot): boolean;
  /** Turn slots kept free for authored arrivals, given the director's reservation. */
  turnReserve?(world: SimWorld, victim: EntitySnapshot, reserved: number): number;
  /** The level's army is in full retreat: army-bound approaches run, and a grabbed soldier needs a rescue. */
  armyRetreating?(world: SimWorld): boolean;
  /** Directed pursuits of someone other than the courier close at chase pace (no investigation walk). */
  pressAtChasePace?(world: SimWorld): boolean;
  /** Far human crowds keep swept motion every tick but decide on six stable slots. */
  farCrowdSlots?(world: SimWorld): boolean;
  /** Every n-th runner/sprinter spawn is a sprinter, the rest runners; undefined = the requested archetype. */
  sprinterEvery?(world: SimWorld): number | undefined;
  /** Clearance (m) of a separate grid for wide bodies, built as the grids are; undefined = none. */
  wideClearanceM?(world: SimWorld): number | undefined;
  /** A press at someone other than the courier marks a native body as an army approach. */
  pressMarksArmyApproach?(world: SimWorld): boolean;
  /** The human brain on the high tier resolves bite contact reached during its move. */
  contactBiteOnMove?(world: SimWorld): boolean;
  /** Infected chasing a standing courier take ring slots round her. */
  courierRingSlots?(world: SimWorld): boolean;
  /** Native archetypes that share the outbreak contact hold on civilians. */
  nativeContactArchetypes?(world: SimWorld): readonly string[];
  /** The human brain rushes a heard shot only within this range (m); undefined = anywhere in hearing. */
  shotRushM?(world: SimWorld): number | undefined;
  /** Infected answer a shot only within this range (m); undefined = the shot's own radius. */
  shotHearingM?(world: SimWorld): number | undefined;
  /** An Alpha that hears a new target out of sight keeps its current one. */
  alphaKeepsTargetOnHearing?(world: SimWorld): boolean;
  /** A turn at a full cap may retire an idle off-screen street infected. */
  retiresFarInfected?(world: SimWorld): boolean;
  /** A turn at a full cap never takes a downed body's slot. */
  keepsDownedHorde?(world: SimWorld): boolean;
  /** The Mega's rage roar calls the level's encounter wave. */
  alphaWave?(world: SimWorld): void;
  /** The spawn director starts strict (downed bodies keep their slot). */
  strictDirector?(world: SimWorld): boolean;
  /** Off-screen tests widen the frame to the rocket zoom limit. */
  rocketZoomFrame?(world: SimWorld): boolean;
  /** This world's infected stay infected when the campaign's infection is cleared. */
  outliveClearedInfection?(world: SimWorld): boolean;
  /** A press with a 30 m focus bias is a gate-side press: it keeps its courier focus over other noticed people (unless at
   *  grab contact) and through a sighting. */
  gatePress?(world: SimWorld): boolean;
  /** A nearby courier shot re-targets bodies on her (at most once a second). */
  answersCourierShots?(world: SimWorld): boolean;
  /** An authored assault press makes its arrival charge at once (pressure target, chase, no hearing windup). */
  assaultCharges?(world: SimWorld): boolean;
  /** A region chaser the courier has outrun (nobody pressing it) goes back to wandering. */
  releasesOutrunChasers?(world: SimWorld): boolean;
}

/** Companion decisions (Companion, Npcs). */
export interface LevelCompanionHooks {
  /** The level drives the companion this tick, after its door transition (the level's own escort); true = owned. */
  step?(world: SimWorld, e: EntitySnapshot): boolean;
  /** Where the companion goes instead of the courier's trail: a 'lookout' it holds (arena fights), a 'threshold' it must clear,
   *  or the moving courier's escort 'shoulder' it trots to; null/undefined = none. */
  goal?(world: SimWorld, kind: 'lookout' | 'threshold' | 'shoulder', player: EntitySnapshot, dog: EntitySnapshot): Vec2 | null | undefined;
  /** The grid a far companion routes on to its lookout. */
  lookoutNav?(world: SimWorld): NavGrid | undefined;
  /** The companion's lead time and follow pace in a scripted phase (overrides the level's ordinary values). */
  phase?(world: SimWorld): { leadS: number; paceMs: number; paceWithinM: number } | undefined;
  /** A separated companion follows the reverse flow field even when it is close (breach catch-up). */
  flowCatchup?(world: SimWorld): boolean;
  /** Lead (s) when the courier sprints with infected near the dog; undefined = the base lead. */
  leadUnderThreatS?(world: SimWorld): number | undefined;
  /** Lead (s) while the courier moves; undefined = the base lead. */
  leadMovingS?(world: SimWorld): number | undefined;
  /** Route budget for a dog more than 6 m away; undefined = the ordinary budget. */
  farRouteBudget?(world: SimWorld): number | undefined;
  /** Contact yield: the companion yields to bodies whose route it blocks after this many ticks of rejected contact, and
   *  parks beside an escort; undefined = no contact yield. */
  contactYieldTicks?(world: SimWorld): number | undefined;
  /** A catch-up relocation needs a straight line of sight to the courier (railings are scene boundaries). */
  rejoinNeedsSight?(world: SimWorld): boolean;
}

/** Follower and scripted NPC movement decisions (Survivors, defence, Npcs, Allies). */
export interface LevelFollowerHooks {
  /** The level's plan for this survivor follower this tick (slot or formation, pace, reactions); the follower
   * controller computes and walks it. Undefined = the shared survivor formation. */
  plan?(world: SimWorld, e: EntitySnapshot): FollowPlan | undefined;
  /** The level's record of a follower defending itself. */
  defence?(world: SimWorld, e: EntitySnapshot): FollowerDefence | undefined;
  /** A scripted entry goal the follower walks to first (into a shelter). */
  ingress?(world: SimWorld, e: EntitySnapshot): Vec2 | undefined;
  /** The navigation grid an NPC routes on instead of the infected grid. */
  navigation?(world: SimWorld, e: EntitySnapshot): NavGrid | undefined;
  /** A level follower crossing nav-only walkway edges back to its column. */
  crossesNavOnly?(world: SimWorld, e: EntitySnapshot): boolean;
  /** Followers' tracking response carries no individual temperament. */
  sameTemperament?(world: SimWorld): boolean;
  /** A brisk follower walks its slot without sway. */
  briskSkipsSway?(world: SimWorld): boolean;
  /** Armed escort followers fight only inside the shared escort combat state (a distant target alone never takes over their
   *  movement) and stop fleeing once it ends. */
  escortCombat?(world: SimWorld): boolean;
  /** A squad member behind its slot gets at most this much headroom over the courier's pace (m/s); undefined = none. */
  squadCatchUpCapMs?(world: SimWorld): number | undefined;
  /** The retreating squad aims while its feet follow the courier. */
  squadAimsWhileFollowing?(world: SimWorld): boolean;
  /** Braking actors take the default braking response instead of keeping their tracking response. */
  brakesUntracked?(world: SimWorld): boolean;
  /** Followers travel as a hurried party: resting followers neither look around nor set off on a personal beat, and
   *  walking followers do not sway. */
  hurried?(world: SimWorld): boolean;
}

/** Civilian decisions in the outbreak (Outbreak, Npcs). */
export interface LevelCivilianHooks {
  /** Takes a civilian over at a fixed point of its outbreak tick; undefined = the shared routine. */
  step?(world: SimWorld, e: EntitySnapshot, point: CivilianPoint): CivilianTakeover | undefined;
  /** A grabbed evacuee struggles free on its own this tick (true = rescued). */
  strugglesFree?(world: SimWorld, e: EntitySnapshot): boolean;
  /** Pens and enclosures are open (animals stop their enclosure activities). */
  enclosuresOpen?(world: SimWorld): boolean;
  /** A bitten animal turns in place (no collapse and rise) while its fight runs. */
  turnsInPlace?(world: SimWorld, e: EntitySnapshot): boolean;
  /** A civilian ally the level shelters (it covers only people caught among the residents). */
  shelterResident?(world: SimWorld, id: number): boolean;
  /** Extra crowd models an infected civilian may be drawn with. */
  infectedCrowdModels?(world: SimWorld): readonly string[];
  /** Arriving infected in the regular infected model batches keep the native infected renderer (no civilian appearance). */
  nativeInfectedModels?(world: SimWorld): boolean;
  /** A cowering civilian stands up once no threat is near (cleanup phase). */
  clearsStaleCower?(world: SimWorld): boolean;
  /** Refuge doors: door refuges are reached exactly and close behind a sheltering civilian; edge refuges shelter instead of
   *  escaping. */
  refugeDoors?(world: SimWorld): boolean;
  /** Story events (with a position or anchor) the outbreak's infected hear (a blast, screams); asked once as the outbreak
   *  is built. */
  noiseEvents?(world: SimWorld): readonly GameEvent['type'][];
  /** Panic spreads among people who can see a fleeing runner. */
  contagiousPanic?(world: SimWorld): boolean;
  /** Calm civilians pick up a carried weapon (armed survivors). */
  armsSurvivors?(world: SimWorld): boolean;
  /** A knocked-down following survivor waits until it is up again. */
  knockedFollowersWait?(world: SimWorld): boolean;
  /** Monkeys climb, groom and scatter in their enclosure: they climb on arriving at waypoint `climbWaypoint` and face
   *  `climbFacing` while up; undefined = no activities. */
  enclosureActivity?(world: SimWorld): { readonly climbWaypoint: number; readonly climbFacing: Vec2 } | undefined;
}

/** Allied fighter decisions (Allies). */
export interface LevelAllyHooks {
  /** A soldier rescues a grabbed evacuee first (highest target priority). */
  rescueFirst?(world: SimWorld, victimId: number): boolean;
  /** Officers keep finishing their firing-position steps without a target (station phase). */
  officersHoldSteps?(world: SimWorld): boolean;
  /** Allies never shoot at this point (an arena fight zone they wait outside). */
  holdsFireAt?(world: SimWorld, at: Vec2): boolean;
  /** A following officer runs to its order while the courier crosses the covered exit (the army covers the retreat). */
  coversRetreat?(world: SimWorld, e: EntitySnapshot, player: EntitySnapshot): boolean;
  /** Allied rifle stagger on this infected; undefined = the ordinary 0.25. */
  stagger?(world: SimWorld, victim: EntitySnapshot): number | undefined;
  /** Following officers fight as an escort squad: guns stay up while travelling, they engage only within engageM, regroup
   *  past maxM, run with the moving leader at full pace, weight threats near the leader, and a grabbed officer needs a
   *  teammate's rescue. */
  escortSquad?(world: SimWorld): boolean;
  /** Followers track the courier's actual step while calm. */
  tracksCourierStep?(world: SimWorld): boolean;
  /** A narrow resting deck: a slow leader on it spreads the squad over clear spots; undefined = none. */
  restingDeck?(world: SimWorld): { readonly x0: number; readonly x1: number; readonly spots: readonly Vec2[] } | undefined;
  /** Soldiers guard a resting compound east of `minX`: bodies inside it rank `coverM` closer; undefined = none. */
  compound?(world: SimWorld): { readonly minX: number; readonly coverM: number } | undefined;
  /** The defended perimeter: a downed Alpha inside can be finished by a near soldier and Alphas inside rank higher;
   *  undefined = none. */
  perimeter?(world: SimWorld): { readonly x0: number; readonly x1: number; readonly z0: number; readonly z1: number } | undefined;
  /** Armed civilians guard only their own patch or haven. */
  civiliansGuardHaven?(world: SimWorld): boolean;
  /** A fallback run order ends at its post even while firing. */
  releasesRunAtPost?(world: SimWorld): boolean;
  /** A following guard on a run order walks the level's column (its follower plan) while it retreats. */
  columnRetreat?(world: SimWorld): boolean;
  /** Followers run with a moving leader and keep their formation behind its travel direction. */
  runsWithLeader?(world: SimWorld): boolean;
  /** Soldiers rank any infected close to them or the courier above Alphas. */
  closeThreatFirst?(world: SimWorld): boolean;
}

/** Body contact and solid-query decisions (CharacterSeparation, SolidRegistry, Npcs traffic). */
export interface LevelContactHooks {
  /** The party waits in a narrow queue (bodies keep tight radii, the companion holds its spot). */
  queueing?(world: SimWorld): boolean;
  /** The stationary courier yields to her own followers (boarding doors). */
  courierYields?(world: SimWorld): boolean;
  /** A follower whose step the final collision pass rejects at a solid corpse or another follower keeps its resolved motion
   *  (no pushing into the same body again). */
  keepsResolvedMomentum?(world: SimWorld): boolean;
  /** This body is exempt from crowd separation (a timed escort crossing a crowd). */
  separationExempt?(world: SimWorld, e: EntitySnapshot): boolean;
  /** This civilian takes a single separation pass in a large crowd. */
  singleSeparationPass?(world: SimWorld, e: EntitySnapshot): boolean;
  /** Traffic detours round a standing courier's inner combat rings. */
  courierRingDetour?(world: SimWorld): boolean;
  /** The vehicle hull a hidden passenger rides in. */
  passengerHull?(world: SimWorld, e: EntitySnapshot): number | undefined;
  /** false = the point is inside a moving convoy's clearance for this body. */
  clearOfMovingVehicles?(world: SimWorld, at: Vec2, e: EntitySnapshot, radius: number): boolean | undefined;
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
   *  'view' once the view has loaded. Without it the briefing's Start begins it (or `onLoaded`). */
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
  /** Codec of the save's mid-level resume record (`cureResume`): migrate a raw record, validate a checkpoint. A level with a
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
