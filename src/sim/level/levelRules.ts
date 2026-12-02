import type { respond } from '../../core/MotionResponse';
import type { GameEvent } from '../world/types';
/**
 * Per-level values that shared systems read. A level package supplies only the values that differ from
 * `defaultLevelRules` (the behaviour of a world without a level). Shared code reads them through the world's one level
 * binding, `world.rules` (SimWorld.level), or `rulesOf(districts.level)` while the world assembles.
 */
import type { LevelPackage, LevelSimHooks, CourierMelee, MegaArena } from './level';
import type { CoverWall } from '../combat/HitQuery';
import { megaProfiles, type MegaProfile } from '../../data/megaAlpha';
import type { AlphaType } from '../../data/alphaTypes';
import type { WeatherKey } from '../../data/weather';
import type { PlacementExclusion } from '../district/placementExclusions';
import type { NpcTable } from '../../data/npcs';

/** A follower's steering response: 'own' = the actor's ordinary response; 'shared' = the follower response; 'brisk' =
 * the fast party response; 'temperament' = the ordinary response scaled by the follower's temperament;
 * 'leader-moving' = the follower response while the courier moves (> 0.2 m/s), else its own. */
export type TrackingResponse = 'own' | 'shared' | 'brisk' | 'temperament' | 'leader-moving';

/** Tracking response per follower kind: the companion, a brisk survivor follower (calm travel tracking the courier's
 * pace this tick) and a calm survivor follower. */
export interface FollowerTracking {
  readonly companion: TrackingResponse;
  readonly brisk: TrackingResponse;
  readonly calm: TrackingResponse;
}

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
    /** Authored local walkable rectangles; empty uses each district's bounds polygon. */
    readonly walkableAreas: readonly { readonly min: readonly [number, number]; readonly max: readonly [number, number] }[];
    /** Static placements replaced by dynamic geometry, keyed by district; missing entries retain every placement. */
    readonly replacedPlacements: Readonly<Record<string, readonly string[]>>;
    /** Keep this district exit anchor clear of displaced props; null = none. */
    readonly clearExitAnchor: string | null;
    /** Lamp anchors in these circuits follow their anchor power group instead of the placement group. */
    readonly anchorPowerGroups: readonly string[];
    /** Reserve the ids of survivors carried in from the previous level. */
    readonly reservesCarriedIds: boolean;
    /** The civilian density/cap table row of this level (NPC install); null = no ambient NPC tables. */
    readonly npcTable: NpcTable | null;
    /** A level without ambient NPCs still gets the NPC systems and a safe corgi: 'unarmed' starts with fists only and
     *  spawns the dog; 'carried' brings the previous level's dog (or spawns one); 'restored' lets the level restore it. */
    readonly safeCompanionCast: 'unarmed' | 'carried' | 'restored' | null;
    /** Thickness (m) of the walls sealing the district's outer boundary. */
    readonly districtWallThicknessM: number;
  };
  /** Infected perception (Perception). */
  readonly perception: {
    /** Placement models providing concealing cover in authored world-space strips; empty adds none. */
    readonly concealingAreas: readonly {
      readonly district: string;
      readonly models: readonly string[];
      readonly minX: number;
      readonly maxX: number;
    }[];
    /** Radius of the close awareness (m). */
    readonly hearingM: number;
    /** Courier-shot awareness radii (m) in sight and through cover; 0 disables the respective radius. */
    readonly shotAwareness: { readonly visibleM: number; readonly occludedM: number };
    /** Infected answer a shot only within this range (m); null = the shot's own radius. */
    readonly shotHearingM: number | null;
    /** A human infected rushes a heard shot only inside this distance (m); null = anywhere in hearing. */
    readonly shotRushM: number | null;
    /** Radius used for all infected close awareness; 0 limits this behavior to Alphas. */
    readonly closeAwarenessM: number;
    /** Fixed close-awareness radius plus courier running and shots; null uses per-target motion radii. */
    readonly hearingFloorM: number | null;
    /** Extra target weight (m) for the courier; null = the perception system's pressure bias. */
    readonly courierPriorityM: number | null;
    /** Archetype sight (m) inside concealing cover; null = no cover-specific limit. */
    readonly concealedSightM: number | null;
  };
  /** Spawn director (SpawnDirector). */
  readonly director: {
    /** Regional quotas for authored spawn rosters; null leaves admission to the shared population budget. */
    readonly spawnQuotas: {
      readonly archetypes: readonly string[];
      readonly exemptVariants: readonly string[];
      readonly regions: Readonly<Record<string, { readonly total: number; readonly recovering: number }>>;
    } | null;
    /** Character cap a rising body must leave room under; null = unbounded. */
    readonly characterCaps: number | null;
    /** Spawns keep this guard band (m) outside the camera frame. */
    readonly frameMarginM: number;
    /** Minimum camera radius (m) protected by off-screen tests, plus scale before camera position is known. */
    readonly frameRadiusM: number;
    readonly fallbackFrameScale: number;
  };
  /** Followers: survivors, allies following the courier, the companion's route (AgentMotion, groupNature, Npcs). */
  readonly followers: {
    readonly tracking: FollowerTracking;
    /** Follow speed clamp including crowd separation; null = none. */
    readonly speedClamp: FollowerSpeedClamp | null;
    /** Scale of the personal reaction delay before a resting follower sets off. */
    readonly startDelayScale: number;
    /** Sideways sway amplitude of walking followers (m). */
    readonly swayM: number;
    /** Which bodies route on the body-clear corner routing: the companion, also follow-mode survivors, or the squad (allies
     *  following the courier and the companion, who also take the flow waypoint and the squad catch-up cap). */
    readonly routeFollowers: 'none' | 'companion' | 'companion-and-followers' | 'companion-and-squad';
    /** The courier's walked trail (Followers.trail): a point every `stepM`, cleared after a `resetM` jump, at most `cap`. */
    readonly trail: { readonly stepM: number; readonly resetM: number; readonly cap: number };
    /** Squad combat catch-up speed headroom over the courier (m/s); null = no extra headroom. */
    readonly squadCatchUpCapMs: number | null;
    /** Sway amplitude (m) while tracking briskly; null uses swayM. */
    readonly briskSwayM: number | null;
    /** Armed escort followers fight only inside the shared escort combat state (a distant target alone never takes over their
     *  movement) and stop fleeing once it ends. */
    readonly escortCombat: boolean;
    /** Aim hold while following (ticks), before the ordinary travel-facing rest; Infinity holds continuously. */
    readonly followAimTicks: number;
    /** Maximum resting follower glance speed (rad/s); 0 disables idle glances and their rest tracking. */
    readonly idleTurnRadS: number;
  };
  /** The companion (Companion, AgentMotion, Npcs). */
  readonly companion: {
    /** Braking acceleration/jerk response; null retains the companion's tracking response. */
    readonly brakeResponse: NonNullable<Parameters<typeof respond>[3]> | null;
    /** A* expansion budget for catch-up relocations without direct sight; 0 requires a visible destination. */
    readonly rejoinPathBudget: number;
    /** Minimum follow pace (m/s). */
    readonly minPaceMs: number;
    /** The companion picks a clear resting spot away from loot. */
    readonly clearRestingSpot: boolean;
    /** Moving lead time (s), far route budget, and contact yield delay for the companion. */
    readonly leadMovingS: number | null;
    /** Route budget for a dog more than 6 m away; undefined = the ordinary budget. */
    readonly farRouteBudget: number | null;
    /** Contact yield: the companion yields to bodies whose route it blocks after this many ticks of rejected contact, and
     *  parks beside an escort; undefined = no contact yield. */
    readonly contactYieldTicks: number | null;
    /** Lead (s) when the courier sprints with infected near the dog; undefined = the base lead. */
    readonly leadUnderThreatS: number | null;
  };
  /** Shared outbreak, ally and infected policies with neutral defaults. */
  readonly civilians: {
    /** Extra civilian conversion models; an empty list adds none. */
    readonly infectedCrowdModels: readonly string[];
    /** Story events with a position or anchor that infected hear, subscribed at outbreak construction. */
    readonly noiseEvents: readonly GameEvent['type'][];
    /** Primate climb waypoint and facing; null disables authored enclosure activities. */
    readonly enclosureActivity: { readonly climbWaypoint: number; readonly climbFacing: { x: number; z: number } } | null;
    /** A knocked-down following survivor waits until it is up again. */ readonly knockedFollowersWait: boolean;
    /** Maximum ground-weapon pickup distance for following survivors (m); 0 disables scavenging. */
    readonly survivorPickupM: number;
    /** Maximum distance for a visible fleeing runner to spread panic (m); 0 disables contagion. */
    readonly panicSpreadM: number;
    /** A cowering civilian stands up once no threat is near (cleanup phase). */
    readonly clearsStaleCower: boolean;
    /** Native model roster whose arriving infected keep their original renderer instead of a civilian appearance. */
    readonly nativeInfectedModels: readonly string[];
    /** Refuge doors: door refuges are reached exactly and close behind a sheltering civilian; edge refuges shelter instead of
     *  escaping. */
    readonly refugeDoors: boolean;
  };
  readonly allies: {
    /** A narrow resting deck, where a stopped squad settles at clear authored spots; null = ordinary street band. */
    readonly restingDeck: { readonly x0: number; readonly x1: number; readonly spots: readonly { x: number; z: number }[] } | null;
    /** Following officers fight as an escort squad: guns stay up while travelling, they engage only within engageM, regroup
     *  past maxM, run with the moving leader at full pace, weight threats near the leader, and a grabbed officer needs a
     *  teammate's rescue. */
    readonly escortSquad: boolean /** Followers track the courier's actual step while calm. */;
    readonly tracksCourierStep: boolean /** A following guard on a run order walks the level's column (its follower plan) while it retreats. */;
    readonly columnRetreat: boolean;
    /** Civilian guard engagement radius around the guard or its haven (m); Infinity is unrestricted. */
    readonly civilianGuardM: number;
    /** Distance from a run post that releases the order while firing (m); 0 leaves it active. */
    readonly runReleaseM: number;
    /** Leader speed (m/s) above which followers run and orient behind its travel direction; Infinity keeps ordinary formation. */
    readonly leaderRunFromMs: number;
    /** Soldiers prioritize threats within these radii of themselves or their leader (m); 0 disables the respective radius. */
    readonly closeThreatM: { readonly self: number; readonly leader: number };
    /** Areas where armed soldiers may finish a recovering Alpha; an empty roster leaves them to recover. */
    readonly finishAreas: readonly {
      readonly x0: number;
      readonly x1: number;
      readonly z0: number;
      readonly z1: number;
      readonly reachM: number;
    }[];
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
    /** Reserved set-piece boxes and route corridors excluded from carried displacement; empty keeps every location. */
    readonly displacedExclusions: readonly PlacementExclusion[];
    /** Story event that arms parked car alarms; null leaves them dormant until armAlarms(). */
    readonly alarmsArmOn: GameEvent['type'] | null;
    /** Low-wire barricade group and the native archetypes that vault it; null means none. */
    readonly wire: { readonly group: string; readonly climbers: readonly string[] } | null;
    /** World heights (m) of barricade slots on raised ground, keyed by slot id. */
    readonly raisedSlots: Readonly<Record<string, number>>;
    /** Archetype of a service gate attacked and braced by shared gate mechanics; null = none. */
    readonly serviceGate: string | null;
    /** A saved pushable whose placement id is unknown (regenerated route dressing) is kept at its saved pose (PropSystem). */
    readonly keepsUnknownPushables: boolean;
    /** The courier may build barricades (worlds without a level always may). */
    readonly playerBarricades: boolean;
  };
  /** The campaign Mega Alpha (MegaPursuit, AlphaSupportMoves). */
  readonly mega: {
    /** Arena disc and mission-state binding for the campaign pursuer; null means no arena. */
    readonly arena: MegaArena | null;
    /** How this level's Mega fights and pursues (`megaProfiles` in src/data/megaAlpha.ts). */
    readonly profile: MegaProfile;
    /** Fairness gaps (m) activated by mission states, in priority order; empty uses the profile gap. */
    readonly trailGaps: readonly { readonly state: string; readonly gapM: number }[];
  };
  /** Infected navigation and brains (InfectedSystem and src/sim/ai/infected). */
  readonly infected: {
    /** Native archetypes sharing outbreak contact holds, rescue and conversion rules; empty means none. */
    readonly nativeContactArchetypes: readonly string[];
    /** Every nth regular spawn is a sprinter; null = preserve the requested archetype. */
    readonly sprinterEvery: number | null;
    /** Maximum post-move retreat-lunge reach (m), capped by the attack reach; 0 disables post-move lunges. */
    readonly retreatLungeLimitM: number;
    /** Other noticed people interrupt a directed approach only inside this distance (m); Infinity allows every notice. */
    readonly pressInterruptM: number;
    /** Authored focus-bias value (m) retained through sightings; Infinity matches no finite press. */
    readonly retainedFocusBiasM: number;
    /** Minimum ticks between retargeting on courier shots; null disables it. */
    readonly shotRetargetTicks: number | null;
    /** Walls only the infected respect: builds the admission grid (and the wide grid) with them; null = no admission grid. */
    readonly infectedOnlyWalls: readonly CoverWall[] | null;
    /** Clearance (m) of the admission grid; null = the infected grid's own clearance. */
    readonly admissionClearanceM: number | null;
    /** Wide-body navigation grid clearance (m); null = no separate grid. */
    readonly wideClearanceM: number | null;
    /** Infected navigation cost inside concealing cover; null = cover adds no path cost. */
    readonly concealedPathCost: number | null;
    /** Maximum distance for an Alpha to switch pursuit on hearing another target (m); 0 keeps the current pursuit. */
    readonly alphaHearingRetargetM: number;
    /** Maximum bite contact reach during movement (m), capped by contact reach; 0 disables moving bites. */
    readonly movingBiteLimitM: number;
    /** Maximum radius for a ring slot around a standing courier (m); 0 disables the ring. */
    readonly courierRingMaxM: number;
    /** This world's infected stay infected when the campaign's infection is cleared. */
    readonly outliveClearedInfection: boolean;
    /** A press at someone other than the courier marks a native body as an army approach. */
    readonly pressMarksArmyApproach: boolean;
    /** Forward gap beyond which an unpressured region chaser releases its target (m); Infinity retains it. */
    readonly outrunGapM: number;
    /** Minimum courier distance for retiring an idle off-screen infected to free a slot (m); Infinity retains every body. */
    readonly retirementDistanceM: number;

    /** A* expansion budget per tick for the infected routes. */
    readonly routeBudget: number;
    /** Alpha health factor. */
    readonly alphaHpScale: number;
    /** The level's Alpha mix, in order (each Alpha's type is a stable pick by entity id); null = plain Alphas unless a
     *  spawn names its type. */
    readonly alphaMix: readonly AlphaType[] | null;
    /** Scripted walkers and breach cohorts finish their authored approach: a defender's hit or the courier's gunfire never
     *  cancels a breach leg, a scripted breach body notices only its assigned target in sight within 3 m and a scripted
     *  walker the courier only in sight, breach approaches back off failed routes, scripted Alphas may fall back from the
     *  wide grid, and a staging point is walked to without attack clearance. */
    readonly authoredApproach: boolean;
    /** The human brain ignores distant shots (unless the campaign tuning lets the infected hear the courier). */
    readonly ignoresDistantShots: boolean;
    /** Which press focus a new sighting keeps: 'none', only one on the sighted target ('same-target'), or every one ('always'). */
    readonly sightingKeepsFocus: 'none' | 'same-target' | 'always';
    /** Alphas use authored sight (they see or lose a target, and investigate gunfire distractions) instead of hearing. */
    readonly alphaAuthoredSight: boolean;
    /** Arrivals on a complete approach ignore bystanders: 'always', only while pressing the courier ('courier-focus'), only
     *  on a gate-side press at the courier ('gate-press'), or never ('none'). */
    readonly arrivalHold: 'none' | 'always' | 'courier-focus' | 'gate-press';
    /** Arrivals on a complete approach keep their destination through distant gunfire. */
    readonly arrivalsKeepDestination: boolean;
    /** A press also sets the native archetypes' pressure target. */
    readonly pressHoldsTarget: boolean;
    /** Pounce telegraph range (m). */
    readonly pounceRangeM: number;
  };
  /** Damage-floor vehicle speed caps by authored surface; an empty table imposes no terrain cap. */
  readonly vehicles: {
    readonly surfaceCaps: readonly { readonly district: string; readonly capMs: number; readonly exemptSurfaces: readonly string[] }[];
  };
  /** Death and respawn (Respawn, checkpointSeams). */
  readonly respawn: {
    /** Distance (m) from a retry anchor within which an arrival keeps its courier focus; 0 clears every focus. */
    readonly retainFocusWithinM: number;
    /** Seconds the infected ignore the respawned courier; null = the retry mercy or the default. */
    readonly threatDelayS: number | null;
    /** Checkpoint-specific retry clear radius, pursuit radius and delay. Missing entries use the ordinary retry values. */
    readonly mercy: Readonly<Record<string, { readonly clearM: number; readonly pursueM: number; readonly delayS: number }>>;
  };
  readonly damage: {
    /** Authored courier melee base damage; null uses each weapon's own values. */
    readonly courierMelee: CourierMelee | null;
  };
}

export const defaultLevelRules: LevelRules = {
  world: {
    walkableAreas: [],
    replacedPlacements: {},
    clearExitAnchor: null,
    anchorPowerGroups: [],
    reservesCarriedIds: false,
    npcTable: null,
    safeCompanionCast: null,
    districtWallThicknessM: 0.08,
  },
  perception: {
    concealingAreas: [],
    hearingM: 2,
    shotAwareness: { visibleM: 12, occludedM: 0 },
    shotHearingM: null,
    shotRushM: null,
    closeAwarenessM: 0,
    hearingFloorM: null,
    courierPriorityM: null,
    concealedSightM: null,
  },
  director: { spawnQuotas: null, characterCaps: null, frameMarginM: 0, frameRadiusM: 0, fallbackFrameScale: 1 },
  followers: {
    tracking: { companion: 'own', brisk: 'shared', calm: 'temperament' },
    speedClamp: null,
    startDelayScale: 1,
    swayM: 0.28,
    routeFollowers: 'none',
    trail: { stepM: 0.5, resetM: 6, cap: 800 },
    squadCatchUpCapMs: null,
    briskSwayM: null,
    escortCombat: false,
    followAimTicks: 120,
    idleTurnRadS: 1.8,
  },
  companion: {
    brakeResponse: null,
    rejoinPathBudget: 16000,
    minPaceMs: 4.5,
    clearRestingSpot: false,
    leadMovingS: null,
    farRouteBudget: null,
    contactYieldTicks: null,
    leadUnderThreatS: null,
  },
  civilians: {
    infectedCrowdModels: [],
    noiseEvents: [],
    enclosureActivity: null,
    knockedFollowersWait: false,
    survivorPickupM: 0,
    panicSpreadM: 0,
    clearsStaleCower: false,
    nativeInfectedModels: [],
    refugeDoors: false,
  },
  allies: {
    restingDeck: null,
    escortSquad: false,
    tracksCourierStep: false,
    columnRetreat: false,
    civilianGuardM: Infinity,
    runReleaseM: 0,
    leaderRunFromMs: Infinity,
    closeThreatM: { self: 0, leader: 0 },
    finishAreas: [],
  },
  weather: { timeline: null, fogZones: [] },
  props: {
    displacedExclusions: [],
    alarmsArmOn: null,
    wire: null,
    raisedSlots: {},
    serviceGate: null,
    keepsUnknownPushables: false,
    playerBarricades: false,
  },
  mega: { arena: null, profile: megaProfiles.roaming, trailGaps: [] },
  infected: {
    nativeContactArchetypes: [],
    sprinterEvery: null,
    retreatLungeLimitM: 0,
    pressInterruptM: Infinity,
    retainedFocusBiasM: Infinity,
    shotRetargetTicks: null,
    infectedOnlyWalls: null,
    admissionClearanceM: null,
    wideClearanceM: null,
    concealedPathCost: null,
    alphaHearingRetargetM: Infinity,
    movingBiteLimitM: 0,
    courierRingMaxM: 0,
    outliveClearedInfection: false,
    pressMarksArmyApproach: false,
    outrunGapM: Infinity,
    retirementDistanceM: Infinity,
    routeBudget: 2000,
    alphaHpScale: 1,
    alphaMix: null,
    authoredApproach: false,
    ignoresDistantShots: false,
    sightingKeepsFocus: 'none',
    alphaAuthoredSight: false,
    arrivalHold: 'none',
    arrivalsKeepDestination: false,
    pressHoldsTarget: false,
    pounceRangeM: 4,
  },
  vehicles: { surfaceCaps: [] },
  respawn: { retainFocusWithinM: 0, threatDelayS: null, mercy: {} },
  damage: { courierMelee: null },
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
