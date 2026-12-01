/**
 * Per-level values that shared systems read. A level package supplies only the values that differ from
 * `defaultLevelRules` (the behaviour of a world without a level). Shared code reads them through the world's one level
 * binding, `world.rules` (SimWorld.level), or `rulesOf(districts.level)` while the world assembles.
 */
import type { LevelPackage, LevelSimHooks } from './level';
import type { CoverWall } from '../combat/HitQuery';
import { megaProfiles, type MegaProfile } from '../../data/megaAlpha';
import type { AlphaType } from '../../data/alphaTypes';
import type { WeatherKey } from '../../data/weather';
import type { NpcTable } from '../../data/npcs';
import type { GameEvent } from '../world/types';

/** How followers' tracking response is chosen while they follow the courier. */
export type FollowerTracking =
  /** Individual temperament; mission catch-up/boarding uses the shared follower response. */
  | 'temperament'
  /** Companion and brisk followers use the fast party response; calm followers keep their own. */
  | 'brisk-boost'
  /** The shared follower response while the courier moves (> 0.2 m/s); none while she stands. */
  | 'leader-moving'
  /** Only the companion uses the shared follower response. */
  | 'companion-only'
  /** Every follower always uses the shared follower response. */
  | 'always';

/**
 * A follower's speed limit (crowd separation included). Calm followers out of combat may catch up with the moving
 * courier: 'escort' scales her perceived pace by the distance-based escort catch-up; 'courier-pace' allows 1.05x her
 * pace (never below `ms`) and counts combat as an infected within 14 m of the follower or 18 m of the courier in sight.
 */
export interface FollowerSpeedClamp {
  readonly ms: number;
  readonly catchUp: 'escort' | 'courier-pace';
}

export interface LevelRules {
  /** World assembly (SimWorld.loadComposition, DistrictWorld, NPC install). */
  readonly world: {
    /** Actor id offset at the start of the level's actor sequence (from the pre-namespace replay baseline: it keeps the
     *  established AI/RNG phases; fixed per level, never recalculated when dressing changes). */
    readonly actorEpoch: number;
    /** Reserve the ids of survivors carried in from the previous level. */
    readonly reservesCarriedIds: boolean;
    /** Keep the aftermath (props, toys) passed in by the campaign. */
    readonly keepsAftermath: boolean;
    /** The courier's ground support stays active while her locomotion is disabled. */
    readonly playerSupportWhenDisabled: boolean;
    /** No ambient civilian population: quality changes only set the director tier. */
    readonly noAmbientCast: boolean;
    /** The civilian density/cap table row of this level (NPC install); null = no ambient NPC tables. */
    readonly npcTable: NpcTable | null;
    /** A level without ambient NPCs still gets the NPC systems and a safe corgi: 'unarmed' starts with fists only and
     *  spawns the dog; 'carried' brings the previous level's dog (or spawns one); 'restored' lets the level restore it. */
    readonly safeCompanionCast: 'unarmed' | 'carried' | 'restored' | null;
    /** Thickness (m) of the walls sealing the district's outer boundary. */
    readonly districtWallThicknessM: number;
    /** Lamps whose authored anchor names one of these power groups follow that group instead of their placement's. */
    readonly anchorPowerGroups: readonly string[];
  };
  /** Infected perception (Perception). */
  readonly perception: {
    /** Every infected (not only Alphas) hears and smells nearby humans through cover. */
    readonly closeAwarenessAll: boolean;
    /** Radius of the close awareness (m). */
    readonly hearingM: number;
    /** A courier shot alerts infected within this range (m); `los` = only with line of sight. */
    readonly shotAwareness: { readonly rangeM: number; readonly los: boolean };
    /** Close awareness hears a fixed floor radius (`hearingM`) plus the courier's running and shots, instead of
     *  per-target radii from each human's motion. */
    readonly hearingFloor: boolean;
    /** Target choice counts the courier this many metres farther (negative = closer); null = the system's pressure bias. */
    readonly playerPriorityM: number | null;
  };
  /** Spawn director (SpawnDirector). */
  readonly director: {
    /** Living infected cap on the low tier; null = half the level cap. */
    readonly lowTierCap: number | null;
    /** Character caps a rising body must leave room under (low/high tier); null = unbounded. */
    readonly characterCaps: { readonly low: number; readonly high: number } | null;
    /** Spawns keep this guard band (m) outside the camera frame. */
    readonly frameMarginM: number;
    /** Off-screen tests widen the frame to the rocket zoom limit. */
    readonly rocketZoomFrame: boolean;
  };
  /** Followers: survivors, allies following the courier, the companion's route (AgentMotion, groupNature, Npcs). */
  readonly followers: {
    readonly tracking: FollowerTracking;
    /** Braking actors keep their tracking response (false = the default braking response). */
    readonly brakeTracking: boolean;
    /** Follow speed clamp including crowd separation; null = none. */
    readonly speedClamp: FollowerSpeedClamp | null;
    /** Group nature: resting followers look around and fidget, set off on a personal beat and sway while walking. */
    readonly groupNature: boolean;
    /** While this mission step is active, a follower whose step the final collision pass rejects keeps its resolved
     *  motion (no pushing into the same body again); null = never. */
    readonly rejectedMomentumStep: string | null;
    /** Scale of the personal reaction delay before a resting follower sets off. */
    readonly startDelayScale: number;
    /** Followers' tracking response carries individual temperament. */
    readonly temperament: boolean;
    /** Sideways sway amplitude of walking followers (m). */
    readonly swayM: number;
    /** A brisk follower walks its slot without sway. */
    readonly briskSkipsSway: boolean;
    /** Which bodies route on the body-clear corner routing: the companion, also follow-mode survivors, or the squad (allies
     *  following the courier and the companion, who also take the flow waypoint and the squad catch-up cap). */
    readonly routeFollowers: 'none' | 'companion' | 'companion-and-followers' | 'companion-and-squad';
    /** The companion looks further along the reverse flow field. */
    readonly companionFlowWaypoint: boolean;
    /** Armed escort followers fight only inside the shared escort combat state (a distant target alone never takes over
     *  their movement) and stop fleeing once it ends. Bound to the loaded mission. */
    readonly escortCombat: boolean;
    /** Followers keep a swept detour leg round a corpse until reached (recomputing an arc every tick orbits the body). */
    readonly corpseDetour: boolean;
    /** A door approach blocked by a fallen large body searches a bounded local path with the actual solid sweep. */
    readonly corpsePathSearch: boolean;
    /** A body without a crowd-grid cell may take one swept half-metre step to find one. */
    readonly sweptEscapeStep: boolean;
  };
  /** Allies following the courier as a squad (`followers.routeFollowers: 'companion-and-squad'`). */
  readonly squad: {
    /** A squad member behind its slot gets at most this much headroom over the courier's pace (m/s); null = none. */
    readonly catchUpCapMs: number | null;
    /** The retreating squad aims while its feet follow the courier. */
    readonly aimsWhileFollowing: boolean;
  };
  /** The companion (Companion, AgentMotion, Npcs). */
  readonly companion: {
    /** The companion yields to bodies whose route it blocks and parks beside an escort (contact yield). */
    readonly contactYield: boolean;
    /** Ticks of rejected contact before the companion yields. */
    readonly yieldTicks: number;
    /** Lead (s) when the courier sprints with infected near the dog; null = the base lead. */
    readonly leadUnderThreatS: number | null;
    /** Lead (s) while the courier moves; null = the base lead. */
    readonly leadMovingS: number | null;
    /** Minimum follow pace (m/s). */
    readonly minPaceMs: number;
    /** Route budget for a dog more than 6 m away; null = the ordinary budget. */
    readonly farRouteBudget: number | null;
    /** The companion picks a clear resting spot away from loot. */
    readonly clearRestingSpot: boolean;
    /** A catch-up relocation needs a straight line of sight to the courier (railings are scene boundaries). */
    readonly rejoinNeedsSight: boolean;
  };
  /** Body contact and crowd separation (CharacterSeparation). */
  readonly contact: {
    /** Bodies emerging from cover are fixed in separation and keep their spacing (refuge rises). */
    readonly emergingSolid: boolean;
    /** Followers walking in a column behind the moving courier never shove each other backwards. */
    readonly column: boolean;
  };
  /** Weather (WeatherSystem). */
  readonly weather: {
    /** The level's weather keys over time (WeatherSystem); null = clear all level long. */
    readonly timeline: readonly WeatherKey[] | null;
    /** Fog while the courier is within `radiusM` of a mission anchor (story-position weather: no snow/rain inside). */
    readonly fogZones: readonly { readonly anchor: string; readonly radiusM: number }[];
  };
  /** Pushable props and barricades (PropSystem, Barricades). */
  readonly props: {
    /** Level assembly rejects displaced furniture on roads (composition-bound). */
    readonly rejectsDisplacedOnRoads: boolean;
    /** A displaced prop is returned home out of the exit strip in front of this district anchor (composition-bound); null = none. */
    readonly clearExitAnchor: string | null;
    /** A saved pushable whose placement id is unknown (regenerated route dressing) is kept at its saved pose. */
    readonly keepsUnknownPushables: boolean;
    /** Barricade group the infected vault like low wire (with `wireClimbers`); null = none. */
    readonly wireGroup: string | null;
    /** Infected archetypes that climb the wire group. */
    readonly wireClimbers: readonly string[];
    /** The courier may build barricades (worlds without a level always may). */
    readonly playerBarricades: boolean;
    /** Archetype of the level's service gates: a barricade leaf drawn open or shut, braced by low props (a quarter of its
     *  height), attacked by the human brain when it blocks a remembered pursuit; null = none. */
    readonly serviceGate: string | null;
    /** The story event that arms the parked car alarms (they stay dormant until then); null = only `armAlarms()`. */
    readonly alarmsArmOn: GameEvent['type'] | null;
    /** Barricade slots authored on raised ground: the entity stands at `y` and its slab occupies that band. */
    readonly raisedSlots: readonly { readonly slot: string; readonly y: number }[];
  };
  /** Combat (Damage). */
  readonly combat: {
    /** Courier melee base damage: fists, bat and bat finisher (a bat hit with base >= `finisherFromBase`); null = the weapon's own. */
    readonly playerMelee: {
      readonly fists: number;
      readonly bat: number;
      readonly batFinisher: number;
      readonly finisherFromBase: number;
    } | null;
  };
  /** The campaign Mega Alpha (MegaPursuit, AlphaSupportMoves). */
  readonly mega: {
    /** How this level's Mega fights and pursues (`megaProfiles` in src/data/megaAlpha.ts). */
    readonly profile: MegaProfile;
    /** The arena disc (`radiusM` round the mission anchor `anchor`) that holds the Mega in phase 3 and while the courier holds
     *  her position; the mission state `enteredState` records that the Mega has entered it; null = none. */
    readonly arena: { readonly anchor: string; readonly radiusM: number; readonly enteredState: string } | null;
    /** A trail-profile respawn gap shrinks to `gapM` once this mission state is set; null = never. */
    readonly reducedGap: { readonly state: string; readonly gapM: number } | null;
    /** A restore at this checkpoint keeps a living Mega at its captured position (no respawn fairness gap); null = none. */
    readonly keptAtCheckpoint: string | null;
  };
  /** Infected navigation and brains (InfectedSystem and src/sim/ai/infected). */
  readonly infected: {
    /** Walls only the infected respect: builds the admission grid (and the wide grid) with them; null = no admission grid. */
    readonly infectedOnlyWalls: readonly CoverWall[] | null;
    /** Clearance (m) of the admission grid; null = the infected grid's own clearance. */
    readonly admissionClearanceM: number | null;
    /** Clearance (m) of a separate grid for wide bodies; null = none. */
    readonly wideClearanceM: number | null;
    /** Path cost factor inside concealing cover (crops, the `concealedAt` hook); null = cover costs nothing extra. */
    readonly concealedPathCost: number | null;
    /** Archetype sight (m) when the observer or the courier stands in concealing cover (14 m otherwise), and cover between
     *  them blocks sight (the `sightBlocked` hook); null = cover never limits archetype sight. */
    readonly concealedSightM: number | null;
    /** The spawn director starts strict (downed bodies keep their slot). */
    readonly strictDirector: boolean;
    /** A campaign whose infection is cleared cures the infected of this world. */
    readonly clearedInfectionCures: boolean;
    /** A* expansion budget per tick for the infected routes. */
    readonly routeBudget: number;
    /** Every n-th runner/sprinter spawn is a sprinter, the rest runners; null = the requested archetype. */
    readonly sprinterEvery: number | null;
    /** Alpha health factor. */
    readonly alphaHpScale: number;
    /** The level's Alpha mix, in order (each Alpha's type is a stable pick by entity id); null = plain Alphas unless a
     *  spawn names its type. */
    readonly alphaMix: readonly AlphaType[] | null;
    /** Far human crowds keep swept motion every tick but decide on six stable slots (unless the controller suspends it). */
    readonly farCrowdSlots: boolean;
    /** Scripted walkers and breach cohorts finish their authored approach: a defender's hit or the courier's gunfire never
     *  cancels a breach leg, a scripted breach body notices only its assigned target in sight within 3 m and a scripted
     *  walker the courier only in sight, breach approaches back off failed routes, scripted Alphas may fall back from the
     *  wide grid, and a staging point is walked to without attack clearance. */
    readonly authoredApproach: boolean;
    /** The human brain ignores distant shots (unless the campaign tuning lets the infected hear the courier). */
    readonly ignoresDistantShots: boolean;
    /** Infected answer a shot only within this range (m); null = the shot's own radius. */
    readonly shotHearingM: number | null;
    /** The human brain rushes a heard shot only within this range (m); null = anywhere in hearing. */
    readonly shotRushM: number | null;
    /** A press with a 30 m focus bias is a gate-side press: it keeps its courier focus over other noticed people (unless at
     *  grab contact) and through a sighting. */
    readonly gatePress: boolean;
    /** Which press focus a new sighting keeps: 'none', only one on the sighted target ('same-target'), or every one ('always'). */
    readonly sightingKeepsFocus: 'none' | 'same-target' | 'always';
    /** A nearby courier shot re-targets bodies on her (at most once a second). */
    readonly answersCourierShots: boolean;
    /** Alphas use authored sight (they see or lose a target, and investigate gunfire distractions) instead of hearing. */
    readonly alphaAuthoredSight: boolean;
    /** An Alpha that hears a new target out of sight re-targets on it. */
    readonly alphaRetargetsByHearing: boolean;
    /** Arrivals on a complete approach ignore bystanders: 'always', only while pressing the courier ('courier-focus'), only
     *  on a gate-side press at the courier ('gate-press'), or never ('none'). */
    readonly arrivalHold: 'none' | 'always' | 'courier-focus' | 'gate-press';
    /** Arrivals on a complete approach keep their destination through distant gunfire. */
    readonly arrivalsKeepDestination: boolean;
    /** A press also sets the native archetypes' pressure target. */
    readonly pressHoldsTarget: boolean;
    /** An authored assault press makes its arrival charge at once (pressure target, chase, no hearing windup). */
    readonly authoredAssaultCharges: boolean;
    /** A press at someone other than the courier marks a native body as an army approach. */
    readonly pressMarksArmyApproach: boolean;
    /** The human brain on the high tier resolves bite contact reached during its move. */
    readonly contactBiteOnMove: boolean;
    /** Infected chasing a standing courier take ring slots round her. */
    readonly courierRingSlots: boolean;
    /** A body without a visible cell walks out to the nearest open cell before it routes. */
    readonly pocketEscape: boolean;
    /** Every failed route request backs off. */
    readonly yieldsFailedRoutes: boolean;
    /** Human routes start on a full-radius cell, keep that start cell and advance only to a visible next cell. */
    readonly strictHumanRoutes: boolean;
    /** Native archetypes that share the outbreak contact hold on civilians. */
    readonly nativeContactArchetypes: readonly string[];
    /** Pounce telegraph range (m). */
    readonly pounceRangeM: number;
    /** A region chaser the courier has outrun (nobody pressing it) goes back to wandering. */
    readonly releasesOutrunChasers: boolean;
  };
  /** Vehicles (Vehicles). */
  readonly vehicles: {
    /** Off the asphalt of this district a damage-floor vehicle is capped at `topSpeedMs`; null = no cap. */
    readonly offRoad: { readonly district: string; readonly topSpeedMs: number } | null;
  };
  /** Civilians in the outbreak (Outbreak). */
  readonly outbreak: {
    /** Extra crowd models an infected civilian may be drawn with. */
    readonly infectedCrowdModels: readonly string[];
    /** Arriving infected in the regular infected model batches keep the native infected renderer (no civilian appearance). */
    readonly nativeInfectedModels: boolean;
    /** A cowering civilian stands up once no threat is near (cleanup phase). */
    readonly clearsStaleCower: boolean;
    /** Refuge doors: door refuges are reached exactly and close behind a sheltering civilian; edge refuges shelter instead of
     *  escaping. */
    readonly refugeDoors: boolean;
    /** Story events (with a position or anchor) the outbreak's infected hear (a blast, screams). */
    readonly noiseEvents: readonly GameEvent['type'][];
    /** Panic spreads among people who can see a fleeing runner. */
    readonly contagiousPanic: boolean;
    /** A knocked-down following survivor waits until it is up again. */
    readonly knockedFollowersWait: boolean;
    /** Calm civilians pick up a carried weapon (armed survivors). */
    readonly armsSurvivors: boolean;
    /** Monkeys climb, groom and scatter in their enclosure: they climb on arriving at waypoint `climbWaypoint`
     *  and face `climbFacing` while up; null = no activities. */
    readonly animalActivities: { readonly climbWaypoint: number; readonly climbFacing: { readonly x: number; readonly z: number } } | null;
    /** A turn at a full cap never takes a downed body's slot. */
    readonly keepsDownedHorde: boolean;
    /** A turn at a full cap may retire an idle off-screen street infected. */
    readonly retiresFarInfected: boolean;
  };
  /** Allied fighters (Allies). */
  readonly allies: {
    /** Following officers fight as an escort squad: guns stay up while travelling, they engage only within engageM, regroup
     *  past maxM, run with the moving leader at full pace, weight threats near the leader, and a grabbed officer needs a
     *  teammate's rescue. */
    readonly escortSquad: boolean;
    /** Followers run with a moving leader and keep their formation behind its travel direction. */
    readonly runsWithLeader: boolean;
    /** Followers track the courier's actual step while calm. */
    readonly tracksCourierStep: boolean;
    /** A narrow resting deck: a slow leader on it spreads the squad over clear spots; null = none. */
    readonly restingDeck: { readonly x0: number; readonly x1: number; readonly spots: readonly { x: number; z: number }[] } | null;
    /** The defended perimeter: a downed Alpha inside can be finished by a near soldier and Alphas inside rank higher. */
    readonly perimeter: { readonly x0: number; readonly x1: number; readonly z0: number; readonly z1: number } | null;
    /** Armed civilians guard only their own patch or haven. */
    readonly civiliansGuardHaven: boolean;
    /** A fallback run order ends at its post even while firing. */
    readonly releasesRunAtPost: boolean;
    /** Soldiers guard a resting compound east of `minX`: bodies inside it rank `coverM` closer; null = none. */
    readonly compound: { readonly minX: number; readonly coverM: number } | null;
    /** A ally column moves following retreating guards (the controller's columnStep). */
    readonly column: boolean;
    /** Soldiers rank any infected close to them or the courier above Alphas. */
    readonly closeThreatPriority: boolean;
  };
  /** Death and respawn (Respawn, checkpointSeams). */
  readonly respawn: {
    /** Seconds the infected ignore the respawned courier; null = the retry mercy or the default. */
    readonly threatDelayS: number | null;
    /** An infected's focus on the courier survives a respawn. */
    readonly keepsFocus: boolean;
    /** Retry mercy at these checkpoints. */
    readonly retryMercy: {
      readonly checkpoints: readonly string[];
      readonly clearM: number;
      readonly pursueM: number;
      readonly delayS: number;
    } | null;
    /** A killed pursuing Mega stays dead across a death retry. */
    readonly megaKillPersistsAcrossRetry: boolean;
  };
}

export const defaultLevelRules: LevelRules = {
  world: {
    actorEpoch: 0,
    reservesCarriedIds: false,
    keepsAftermath: false,
    playerSupportWhenDisabled: false,
    noAmbientCast: false,
    npcTable: null,
    safeCompanionCast: null,
    districtWallThicknessM: 0.08,
    anchorPowerGroups: [],
  },
  perception: {
    closeAwarenessAll: false,
    hearingM: 2,
    shotAwareness: { rangeM: 12, los: true },
    hearingFloor: false,
    playerPriorityM: null,
  },
  director: { lowTierCap: null, characterCaps: null, frameMarginM: 0, rocketZoomFrame: false },
  followers: {
    tracking: 'temperament',
    brakeTracking: true,
    speedClamp: null,
    groupNature: true,
    rejectedMomentumStep: null,
    startDelayScale: 1,
    temperament: true,
    swayM: 0.28,
    briskSkipsSway: false,
    routeFollowers: 'none',
    companionFlowWaypoint: false,
    escortCombat: false,
    corpseDetour: false,
    corpsePathSearch: false,
    sweptEscapeStep: false,
  },
  squad: { catchUpCapMs: null, aimsWhileFollowing: false },
  companion: {
    contactYield: false,
    yieldTicks: 60,
    leadUnderThreatS: null,
    leadMovingS: null,
    minPaceMs: 4.5,
    farRouteBudget: null,
    clearRestingSpot: false,
    rejoinNeedsSight: false,
  },
  contact: { emergingSolid: false, column: false },
  weather: { timeline: null, fogZones: [] },
  props: {
    rejectsDisplacedOnRoads: false,
    clearExitAnchor: null,
    keepsUnknownPushables: false,
    wireGroup: null,
    wireClimbers: [],
    playerBarricades: false,
    serviceGate: null,
    alarmsArmOn: null,
    raisedSlots: [],
  },
  combat: { playerMelee: null },
  mega: { profile: megaProfiles.roaming, arena: null, reducedGap: null, keptAtCheckpoint: null },
  infected: {
    infectedOnlyWalls: null,
    admissionClearanceM: null,
    wideClearanceM: null,
    concealedPathCost: null,
    concealedSightM: null,
    strictDirector: false,
    clearedInfectionCures: true,
    routeBudget: 2000,
    sprinterEvery: null,
    alphaHpScale: 1,
    alphaMix: null,
    farCrowdSlots: false,
    authoredApproach: false,
    ignoresDistantShots: false,
    shotHearingM: null,
    shotRushM: null,
    gatePress: false,
    sightingKeepsFocus: 'none',
    answersCourierShots: false,
    alphaAuthoredSight: false,
    alphaRetargetsByHearing: true,
    arrivalHold: 'none',
    arrivalsKeepDestination: false,
    pressHoldsTarget: false,
    authoredAssaultCharges: false,
    pressMarksArmyApproach: false,
    contactBiteOnMove: false,
    courierRingSlots: false,
    pocketEscape: false,
    yieldsFailedRoutes: false,
    strictHumanRoutes: false,
    nativeContactArchetypes: [],
    pounceRangeM: 4,
    releasesOutrunChasers: false,
  },
  vehicles: { offRoad: null },
  outbreak: {
    infectedCrowdModels: [],
    nativeInfectedModels: false,
    clearsStaleCower: false,
    refugeDoors: false,
    noiseEvents: [],
    contagiousPanic: false,
    knockedFollowersWait: false,
    armsSurvivors: false,
    animalActivities: null,
    keepsDownedHorde: false,
    retiresFarInfected: false,
  },
  allies: {
    escortSquad: false,
    runsWithLeader: false,
    tracksCourierStep: false,
    restingDeck: null,
    perimeter: null,
    civiliansGuardHaven: false,
    releasesRunAtPost: false,
    compound: null,
    column: false,
    closeThreatPriority: false,
  },
  respawn: { threatDelayS: null, keepsFocus: false, retryMercy: null, megaKillPersistsAcrossRetry: true },
};

type RulesOverrides = { readonly [G in keyof LevelRules]?: Partial<LevelRules[G]> };

/** A level's rules: the defaults with the level's own values (merged per group). */
export function levelRules(overrides: RulesOverrides): LevelRules {
  const rules = { ...defaultLevelRules } as Record<keyof LevelRules, object>;
  for (const group of Object.keys(overrides) as (keyof LevelRules)[]) rules[group] = { ...defaultLevelRules[group], ...overrides[group] };
  return rules as unknown as LevelRules;
}

const noHooks: LevelSimHooks = {};

/** A level's rules, or the defaults without a level. */
export function rulesOf(level: LevelPackage | null | undefined): LevelRules {
  return level?.rules ?? defaultLevelRules;
}

/** A level's decisions, or none without a level. */
export function hooksOf(level: LevelPackage | null | undefined): LevelSimHooks {
  return level?.hooks ?? noHooks;
}
