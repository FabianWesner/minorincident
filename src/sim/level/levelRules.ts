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
    /** Carry the previous town's dynamic aftermath into this world. */
    readonly keepsAftermath: boolean;
    /** Return displaced furniture on roads to its home pose. */
    readonly rejectsDisplacedOnRoads: boolean;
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
    /** Radius of the close awareness (m). */
    readonly hearingM: number;
    /** A courier shot alerts infected within this range (m); `los` = only with line of sight. */
    readonly shotAwareness: { readonly rangeM: number; readonly los: boolean };
    /** Infected answer a shot only within this range (m); null = the shot's own radius. */
    readonly shotHearingM: number | null;
    /** A human infected rushes a heard shot only inside this distance (m); null = anywhere in hearing. */
    readonly shotRushM: number | null;
    /** Every infected (not only Alphas) hears and smells nearby humans through cover. */
    readonly closeAwarenessAll: boolean;
    /** Close awareness hears a fixed floor radius (`rules.perception.hearingM`) plus the courier's running and shots, instead
     *  of per-target radii from each human's motion. */
    readonly hearingFloor: boolean;
    /** Extra target weight (m) for the courier; null = the perception system's pressure bias. */
    readonly courierPriorityM: number | null;
    /** Archetype sight (m) inside concealing cover; null = no cover-specific limit. */
    readonly concealedSightM: number | null;
  };
  /** Spawn director (SpawnDirector). */
  readonly director: {
    /** Character cap a rising body must leave room under; null = unbounded. */
    readonly characterCaps: number | null;
    /** Spawns keep this guard band (m) outside the camera frame. */
    readonly frameMarginM: number;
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
    /** Followers' tracking response carries no individual temperament. */
    readonly sameTemperament: boolean;
    /** A brisk follower walks its slot without sway. */
    readonly briskSkipsSway: boolean;
    /** Armed escort followers fight only inside the shared escort combat state (a distant target alone never takes over their
     *  movement) and stop fleeing once it ends. */
    readonly escortCombat: boolean;
    /** The retreating squad aims while its feet follow the courier. */
    readonly squadAimsWhileFollowing: boolean;
    /** Braking actors take the default braking response instead of keeping their tracking response. */
    readonly brakesUntracked: boolean;
    /** Followers travel as a hurried party: resting followers neither look around nor set off on a personal beat, and
     *  walking followers do not sway. */
    readonly hurried: boolean;
  };
  /** The companion (Companion, AgentMotion, Npcs). */
  readonly companion: {
    /** A catch-up relocation needs a straight line of sight to the courier (railings are scene boundaries). */
    readonly rejoinNeedsSight: boolean;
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
    /** Calm civilians pick up a carried weapon (armed survivors). */
    readonly armsSurvivors: boolean;
    /** Panic spreads among people who can see a fleeing runner. */
    readonly contagiousPanic: boolean;
    /** A cowering civilian stands up once no threat is near (cleanup phase). */
    readonly clearsStaleCower: boolean;
    /** Arriving infected in the regular infected model batches keep the native infected renderer (no civilian appearance). */
    readonly nativeInfectedModels: boolean;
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
    /** Armed civilians guard only their own patch or haven. */
    readonly civiliansGuardHaven: boolean;
    /** A fallback run order ends at its post even while firing. */
    readonly releasesRunAtPost: boolean;
    /** Followers run with a moving leader and keep their formation behind its travel direction. */
    readonly runsWithLeader: boolean;
    /** Soldiers rank any infected close to them or the courier above Alphas. */
    readonly closeThreatFirst: boolean;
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
  };
  /** Infected navigation and brains (InfectedSystem and src/sim/ai/infected). */
  readonly infected: {
    /** Native archetypes sharing outbreak contact holds, rescue and conversion rules; empty means none. */
    readonly nativeContactArchetypes: readonly string[];
    /** Every nth regular spawn is a sprinter; null = preserve the requested archetype. */
    readonly sprinterEvery: number | null;
    /** The human brain resolves a retreat lunge reached during its move. */
    readonly retreatLunge: boolean /** A press with a 30 m focus bias is a gate-side press: it keeps its courier focus over other noticed people (unless at
     *  grab contact) and through a sighting. */;
    readonly gatePress: boolean /** A nearby courier shot re-targets bodies on her (at most once a second). */;
    readonly answersCourierShots: boolean;
    /** Walls only the infected respect: builds the admission grid (and the wide grid) with them; null = no admission grid. */
    readonly infectedOnlyWalls: readonly CoverWall[] | null;
    /** Clearance (m) of the admission grid; null = the infected grid's own clearance. */
    readonly admissionClearanceM: number | null;
    /** Wide-body navigation grid clearance (m); null = no separate grid. */
    readonly wideClearanceM: number | null;
    /** Infected navigation cost inside concealing cover; null = cover adds no path cost. */
    readonly concealedPathCost: number | null;
    /** An Alpha that hears a new target out of sight keeps its current one. */
    readonly alphaKeepsTargetOnHearing: boolean;
    /** An authored assault press makes its arrival charge at once (pressure target, chase, no hearing windup). */
    readonly assaultCharges: boolean;
    /** The human brain on the high tier resolves bite contact reached during its move. */
    readonly contactBiteOnMove: boolean;
    /** Infected chasing a standing courier take ring slots round her. */
    readonly courierRingSlots: boolean;
    /** A turn at a full cap never takes a downed body's slot. */
    readonly keepsDownedHorde: boolean;
    /** This world's infected stay infected when the campaign's infection is cleared. */
    readonly outliveClearedInfection: boolean;
    /** A press at someone other than the courier marks a native body as an army approach. */
    readonly pressMarksArmyApproach: boolean;
    /** A region chaser the courier has outrun (nobody pressing it) goes back to wandering. */
    readonly releasesOutrunChasers: boolean;
    /** A turn at a full cap may retire an idle off-screen street infected. */
    readonly retiresFarInfected: boolean;
    /** Off-screen tests widen the frame to the rocket zoom limit. */
    readonly rocketZoomFrame: boolean;
    /** The spawn director starts strict (downed bodies keep their slot). */
    readonly strictDirector: boolean;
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
  /** Death and respawn (Respawn, checkpointSeams). */
  readonly respawn: {
    /** An infected's focus on the courier survives a respawn. */ readonly keepsFocus: boolean;
    /** Seconds the infected ignore the respawned courier; null = the retry mercy or the default. */
    readonly threatDelayS: number | null;
  };
  readonly damage: {
    /** Authored courier melee base damage; null uses each weapon's own values. */
    readonly courierMelee: CourierMelee | null;
  };
}

export const defaultLevelRules: LevelRules = {
  world: {
    keepsAftermath: false,
    rejectsDisplacedOnRoads: false,
    clearExitAnchor: null,
    anchorPowerGroups: [],
    reservesCarriedIds: false,
    npcTable: null,
    safeCompanionCast: null,
    districtWallThicknessM: 0.08,
  },
  perception: {
    hearingM: 2,
    shotAwareness: { rangeM: 12, los: true },
    shotHearingM: null,
    shotRushM: null,
    closeAwarenessAll: false,
    hearingFloor: false,
    courierPriorityM: null,
    concealedSightM: null,
  },
  director: { characterCaps: null, frameMarginM: 0 },
  followers: {
    tracking: { companion: 'own', brisk: 'shared', calm: 'temperament' },
    speedClamp: null,
    startDelayScale: 1,
    swayM: 0.28,
    routeFollowers: 'none',
    trail: { stepM: 0.5, resetM: 6, cap: 800 },
    squadCatchUpCapMs: null,
    sameTemperament: false,
    briskSkipsSway: false,
    escortCombat: false,
    squadAimsWhileFollowing: false,
    brakesUntracked: false,
    hurried: false,
  },
  companion: {
    rejoinNeedsSight: false,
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
    armsSurvivors: false,
    contagiousPanic: false,
    clearsStaleCower: false,
    nativeInfectedModels: false,
    refugeDoors: false,
  },
  allies: {
    restingDeck: null,
    escortSquad: false,
    tracksCourierStep: false,
    columnRetreat: false,
    civiliansGuardHaven: false,
    releasesRunAtPost: false,
    runsWithLeader: false,
    closeThreatFirst: false,
  },
  weather: { timeline: null, fogZones: [] },
  props: { alarmsArmOn: null, wire: null, raisedSlots: {}, serviceGate: null, keepsUnknownPushables: false, playerBarricades: false },
  mega: { arena: null, profile: megaProfiles.roaming },
  infected: {
    nativeContactArchetypes: [],
    sprinterEvery: null,
    retreatLunge: false,
    gatePress: false,
    answersCourierShots: false,
    infectedOnlyWalls: null,
    admissionClearanceM: null,
    wideClearanceM: null,
    concealedPathCost: null,
    alphaKeepsTargetOnHearing: false,
    assaultCharges: false,
    contactBiteOnMove: false,
    courierRingSlots: false,
    keepsDownedHorde: false,
    outliveClearedInfection: false,
    pressMarksArmyApproach: false,
    releasesOutrunChasers: false,
    retiresFarInfected: false,
    rocketZoomFrame: false,
    strictDirector: false,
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
  respawn: { keepsFocus: false, threatDelayS: null },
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
