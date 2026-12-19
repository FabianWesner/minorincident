import type { respond } from '../../core/MotionResponse';
import type { GameEvent } from '../world/types';
/**
 * Per-level values that shared systems read. A level package supplies only the values that differ from
 * `defaultLevelRules` (the behaviour of a world without a level). Shared code reads them through the world's one level
 * binding, `world.rules` (SimWorld.level), or `rulesOf(districts.level)` while the world assembles.
 */
import type { LevelPackage, LevelSimHooks } from './level';
import type { CoverWall } from '../combat/HitQuery';
import type { AlphaType } from '../../data/alphaTypes';
import type { WeatherKey } from '../../data/weather';
import type { PlacementExclusion } from '../district/placementExclusions';
import type { NpcTable } from '../../data/npcs';

/** A follower's maximum travel speed (m/s), including crowd separation. Catch-up is supplied by its travel strategy. */
export interface FollowerSpeedClamp {
  readonly ms: number;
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
    /** Maximum shot answering radius (m), capped by the shot's own audible radius. */
    readonly shotHearingM: number;
    /** Maximum distance (m) at which a human infected rushes a heard shot. */
    readonly shotRushM: number;
    /** Extra target weight (m) added to the courier's perception score; the shared default uses the system's pressure bias. */
    readonly courierPriorityM: number | null;
    /** Archetype sight (m) inside concealing cover, compared against the shot's audible range. */
    readonly concealedSightM: number;
    /** Sight cap outside cover (m). */
    readonly openSightM: number;
    /** Hearing radius (m) of a courier running through concealing cover (the stalks rustle); walking or standing
     * there is heard only within `concealedSightM`. Gunfire keeps its full radius. Infinity leaves hearing unchanged. */
    readonly concealedRustleM: number;
  };
  /** Spawn director (SpawnDirector). */
  readonly director: {
    /** Regional quotas for authored spawn rosters; null leaves admission to the shared population budget. */
    readonly spawnQuotas: {
      readonly archetypes: readonly string[];
      readonly exemptVariants: readonly string[];
      readonly regions: Readonly<Record<string, { readonly total: number; readonly recovering: number }>>;
    } | null;
    /** Character cap a rising body must leave room under; the shared population budget falls back to no cap. */
    readonly characterCaps: number | null;
    /** Spawns keep this guard band (m) outside the camera frame. */
    readonly frameMarginM: number;
    /** Minimum camera radius (m) protected by off-screen tests, plus scale before camera position is known. */
    readonly frameRadiusM: number;
    readonly fallbackFrameScale: number;
  };
  /** Followers: survivors, allies following the courier, the companion's route (AgentMotion, groupNature, Npcs). */
  readonly followers: {
    /** Follow speed clamp including crowd separation; null = none. */
    readonly speedClamp: FollowerSpeedClamp | null;
    /** Scale of the personal reaction delay before a resting follower sets off. */
    readonly startDelayScale: number;
    /** Sideways sway amplitude of walking followers (m). */
    readonly swayM: number;
    /** The courier's walked trail (Followers.trail): a point every `stepM`, cleared after a `resetM` jump, at most `cap`. */
    readonly trail: { readonly stepM: number; readonly resetM: number; readonly cap: number };
    /** Sway amplitude (m) while tracking briskly; null uses swayM. */
    readonly briskSwayM: number | null;
  };
  /** The companion (Companion, AgentMotion, Npcs). */
  readonly companion: {
    /** Braking acceleration and jerk response for the companion. */
    readonly brakeResponse: NonNullable<Parameters<typeof respond>[3]>;
    /** Minimum follow pace (m/s). */
    readonly minPaceMs: number;
    /** The companion picks a clear resting spot away from loot. */
    readonly clearRestingSpot: boolean;
    /** Moving lead time (s) for the companion. */
    readonly leadMovingS: number | null;
    /** Route budget for a dog more than 6 m away; undefined = the ordinary budget. */
    readonly farRouteBudget: number | null;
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
    /** Maximum ground-weapon pickup distance for following survivors (m); 0 reaches only an item underfoot. */
    readonly survivorPickupM: number;
    /** Native model roster whose arriving infected keep their original renderer instead of a civilian appearance. */
    readonly nativeInfectedModels: readonly string[];
  };
  readonly allies: {
    /** A narrow resting deck, where a stopped squad settles at clear authored spots; null = ordinary street band. */
    readonly restingDeck: { readonly x0: number; readonly x1: number; readonly spots: readonly { x: number; z: number }[] } | null;
    /** Moving squad pace multipliers and lead distances for following a moving slot. */
    readonly squadPace: {
      readonly sidestepScale: number;
      readonly regroupScale: number;
      readonly leadBaseM: number;
      readonly leadDivisor: number;
      readonly leadMaxM: number;
      /** Pace multiplier of a calm officer at or beyond the outer edge of the follow band. */
      readonly catchUpScale: number;
      /** Depth behind the leader and side offset (m) of the calm second formation row. */
      readonly calmSecondRow: { readonly behindM: number; readonly laneM: number };
    };
    /** Extra distance (m) beyond the follow band that ends a remote fight while the leader moves. */
    readonly regroupBeyondMaxM: number;
    /** Civilian guard engagement radius (m) around the guard or its haven; shared defence compares distances. */
    readonly civilianGuardM: number;
    /** Leader speed (m/s) above which followers run and orient behind its travel direction. */
    readonly leaderRunFromMs: number;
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
    /** World heights (m) of barricade slots on raised ground, keyed by slot id. */
    readonly raisedSlots: Readonly<Record<string, number>>;
    /** The courier may build barricades (worlds without a level always may). */
    readonly playerBarricades: boolean;
  };
  /** Infected navigation and brains (InfectedSystem and src/sim/ai/infected). */
  readonly infected: {
    /** Native archetypes sharing outbreak contact holds, rescue and conversion rules; empty means none. */
    readonly nativeContactArchetypes: readonly string[];
    /** Distance (m) inside which another noticed person interrupts a directed approach; shared reactions compare it. */
    readonly pressInterruptM: number;
    /** Walls only the infected respect: builds the admission grid (and the wide grid) with them; null = no admission grid. */
    readonly infectedOnlyWalls: readonly CoverWall[] | null;
    /** Clearance (m) of the admission grid; null = the infected grid's own clearance. */
    readonly admissionClearanceM: number | null;
    /** Infected navigation cost multiplier inside concealing cover; 1 is ordinary ground cost. */
    readonly concealedPathCost: number;
    /** Ring-slot radius (m) compared with the chaser distance by the shared human brain; the default admits no slots. */
    readonly courierRingMaxM: number;
    /** Forward gap (m) compared with the chaser-to-courier distance before a region chaser releases its target. */
    readonly outrunGapM: number;
    /** Minimum courier distance (m) compared when retiring an idle off-screen infected to free a slot. */
    readonly retirementDistanceM: number;

    /** A* expansion budget per tick for the infected routes. */
    readonly routeBudget: number;
    /** Alpha health factor. Ordinary infected are the same in every level; Alphas are a level-design lever. */
    readonly alphaHpScale: number;
    /** The level's Alpha mix, in order (each Alpha's type is a stable pick by agent key); null = plain Alphas unless a
     *  spawn names its type. */
    readonly alphaMix: readonly AlphaType[] | null;
    /** The human brain ignores distant shots (unless the campaign tuning lets the infected hear the courier). */
    readonly ignoresDistantShots: boolean;
    /** Alphas use authored sight (they see or lose a target, and investigate gunfire distractions) instead of hearing. */
    readonly alphaAuthoredSight: boolean;
    /** Arrivals on a complete approach keep their destination through distant gunfire. */
    readonly arrivalsKeepDestination: boolean;
    /** Focus retention after a sighting: 'never' drops it; 'authored-or-same-target' keeps authored assignments, the
     *  same target, or completed approaches. */
    readonly focusRetention: 'never' | 'authored-or-same-target';
    /** A press also sets the native archetypes' pressure target. */
    readonly pressHoldsTarget: boolean;
  };
  /** Damage-floor vehicle speed caps by authored surface; an empty table imposes no terrain cap. */
  readonly vehicles: {
    readonly surfaceCaps: readonly { readonly district: string; readonly capMs: number; readonly exemptSurfaces: readonly string[] }[];
  };
  /** Death and respawn (Respawn, checkpointSeams). */
  readonly respawn: {
    /** Seconds the infected ignore the respawned courier; the shared respawn clock falls back to the retry mercy delay. */
    readonly threatDelayS: number | null;
    /** Checkpoint-specific retry clear radius, pursuit radius, delay and optional invulnerable grace seconds. Missing entries use the ordinary retry values. */
    readonly mercy: Readonly<
      Record<string, { readonly clearM: number; readonly pursueM: number; readonly delayS: number; readonly graceS?: number }>
    >;
  };
}

/** Calm squad rows stand this far behind one another (m). At 0.6 m the second row walked on the first row's heels in
 * the same lane; 1.4 m keeps both rows inside a 3-6 m band (3.8 m and 5.2 m back) with room to step. */
const squadRowM = 1.4;
export const defaultLevelRules: LevelRules = {
  world: {
    walkableAreas: [],
    replacedPlacements: {},
    clearExitAnchor: null,
    anchorPowerGroups: [],
    reservesCarriedIds: false,
    npcTable: null,
    districtWallThicknessM: 0.08,
  },
  perception: {
    concealingAreas: [],
    hearingM: 2,
    shotHearingM: Infinity,
    shotRushM: Infinity,
    courierPriorityM: null,
    concealedSightM: Infinity,
    openSightM: Infinity,
    concealedRustleM: Infinity,
  },
  director: { spawnQuotas: null, characterCaps: null, frameMarginM: 0, frameRadiusM: 0, fallbackFrameScale: 1 },
  followers: {
    speedClamp: null,
    startDelayScale: 1,
    swayM: 0.28,
    trail: { stepM: 0.5, resetM: 6, cap: 800 },
    briskSwayM: null,
  },
  companion: {
    brakeResponse: { acceleration: 6, jerk: 48 },
    minPaceMs: 4.5,
    clearRestingSpot: false,
    leadMovingS: null,
    farRouteBudget: null,
    leadUnderThreatS: null,
  },
  civilians: {
    infectedCrowdModels: [],
    noiseEvents: [],
    enclosureActivity: null,
    survivorPickupM: 0,
    nativeInfectedModels: [],
  },
  allies: {
    restingDeck: null,
    squadPace: {
      sidestepScale: 0.6,
      regroupScale: 0.9,
      leadBaseM: 0,
      leadDivisor: 12,
      leadMaxM: 0,
      catchUpScale: 1,
      calmSecondRow: { behindM: 3.8 + squadRowM, laneM: 1.8 },
    },
    regroupBeyondMaxM: Infinity,
    civilianGuardM: Infinity,
    leaderRunFromMs: Infinity,
    finishAreas: [],
  },
  weather: { timeline: null, fogZones: [] },
  props: {
    displacedExclusions: [],
    raisedSlots: {},
    playerBarricades: false,
  },
  infected: {
    nativeContactArchetypes: [],
    pressInterruptM: Infinity,
    infectedOnlyWalls: null,
    admissionClearanceM: null,
    concealedPathCost: 1,
    courierRingMaxM: 0,
    outrunGapM: Infinity,
    retirementDistanceM: Infinity,
    routeBudget: 2000,
    alphaHpScale: 1,
    alphaMix: null,
    ignoresDistantShots: false,
    alphaAuthoredSight: false,
    arrivalsKeepDestination: false,
    focusRetention: 'never',
    pressHoldsTarget: false,
  },
  vehicles: { surfaceCaps: [] },
  respawn: { threatDelayS: null, mercy: {} },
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
