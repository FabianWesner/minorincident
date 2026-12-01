/**
 * Per-level values and hooks that shared systems read. A level package supplies only the values that differ from
 * `defaultLevelRules` (the behaviour of a world without a level) and only the hooks it needs. Read through `worldRules` /
 * `worldHooks` (keyed by the loaded scenario, recomputed per call so fixtures that override `world.scenario` still work)
 * or `missionRules` / `missionHooks` (keyed by the loaded mission); each call site keeps the binding it had before the
 * values were extracted from it.
 */
import type { SimWorld } from '../world/SimWorld';
import type { LevelSimHooks } from './level';
import type { CoverWall } from '../combat/HitQuery';
import { levelPackage } from './levelRegistry';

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
    /** Reserve the ids of survivors carried in from the previous level. */
    readonly reservesCarriedIds: boolean;
    /** Keep the L1 aftermath (props, toys) passed in by the campaign. */
    readonly keepsAftermath: boolean;
    /** The courier's ground support stays active while her locomotion is disabled. */
    readonly playerSupportWhenDisabled: boolean;
    /** No ambient civilian population: quality changes only set the director tier. */
    readonly noAmbientCast: boolean;
    /** Level number of the civilian density/cap tables (NPC install); null = no ambient NPC tables. */
    readonly npcTableLevel: number | null;
    /** A level without ambient NPCs still gets the NPC systems and a safe corgi: 'unarmed' starts with fists only and
     *  spawns the dog; 'carried' brings the previous level's dog (or spawns one); 'restored' lets the level restore it. */
    readonly safeCompanionCast: 'unarmed' | 'carried' | 'restored' | null;
    /** Thickness (m) of the walls sealing the district's outer boundary. */
    readonly districtWallThicknessM: number;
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
    /** Follow speed clamp including crowd separation, bound to the loaded mission (wins over `speedClamp`); null = none. */
    readonly missionSpeedClamp: FollowerSpeedClamp | null;
    /** Follow speed clamp including crowd separation, bound to the loaded scenario; null = none. */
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
    /** Which bodies route on the body-clear corner routing ('companion' or also follow-mode survivors); bound to the scenario. */
    readonly routeFollowers: 'none' | 'companion' | 'companion-and-followers';
    /** The companion looks further along the reverse flow field (scenario-bound). */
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
  /** Mission-bound follower rules (bound to the loaded mission). */
  readonly squad: {
    /** Allies following the courier and the companion use the body-clear route and flow waypoint, and the squad catch-up cap. */
    readonly routesSquad: boolean;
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
    /** Bodies emerging from cover are fixed in separation and keep their spacing (L4 refuge rises). */
    readonly emergingSolid: boolean;
    /** Followers walking in a column behind the moving courier never shove each other backwards. */
    readonly column: boolean;
  };
  /** Weather (WeatherSystem). */
  readonly weather: {
    /** Fog within 20 m of the 'night-exit' anchor (the exterior is story-position based: no snow/rain in the tunnel). */
    readonly nightExitFog: boolean;
  };
  /** Pushable props and barricades (PropSystem, Barricades). */
  readonly props: {
    /** Level assembly rejects displaced furniture on roads (composition-bound). */
    readonly rejectsDisplacedOnRoads: boolean;
    /** A displaced prop is returned out of the 'garage-door' exit strip (composition-bound). */
    readonly clearsGarageExit: boolean;
    /** A saved pushable whose placement id is unknown (regenerated route dressing) is kept at its saved pose. */
    readonly keepsUnknownPushables: boolean;
    /** Barricade group the infected vault like low wire (with `wireClimbers`); null = none. */
    readonly wireGroup: string | null;
    /** Infected archetypes that climb the wire group. */
    readonly wireClimbers: readonly string[];
    /** The courier may build barricades (mission-bound; worlds without a level always may). */
    readonly playerBarricades: boolean;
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
    /** The Mega's phase-2 armour reduces all damage but from behind during its weak window. */
    readonly megaArmour: boolean;
    /** The mounted gun's shield and deck protect the gunner. */
    readonly mountedGunShield: boolean;
    /** Every damaging hit staggers the Mega. */
    readonly megaAlwaysStaggers: boolean;
    /** Minimum Mega stagger (ticks). */
    readonly megaStaggerFloorTicks: number;
  };
  /** The campaign Mega Alpha (MegaPursuit, AlphaSupportMoves). */
  readonly mega: {
    /** The finale pursuit: a first-sighting surge, the courier's progression speed, entry from clear off-screen ground
     *  behind her on the trail, a rage phase, and a 500 m respawn gap (300 m once the cure is installed). */
    readonly finalePursuit: boolean;
    /** Radius (m) of the arena disc round the mission's 'cure-console' anchor that holds the Mega in phase 3; null = none. */
    readonly arenaLeashM: number | null;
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
    /** A campaign whose infection is cleared cures the infected of this world (scenario- and mission-bound). */
    readonly clearedInfectionCures: boolean;
    /** A* expansion budget per tick for the infected routes. */
    readonly routeBudget: number;
    /** Every n-th runner/sprinter spawn is a sprinter, the rest runners; null = the requested archetype. */
    readonly sprinterEvery: number | null;
    /** Alpha health factor. */
    readonly alphaHpScale: number;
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
    /** Infected chasing a standing courier take ring slots round her (mission-bound). */
    readonly courierRingSlots: boolean;
    /** A body without a visible cell walks out to the nearest open cell before it routes. */
    readonly pocketEscape: boolean;
    /** Every failed route request backs off. */
    readonly yieldsFailedRoutes: boolean;
    /** Human routes start on a full-radius cell, keep that start cell and advance only to a visible next cell. */
    readonly strictHumanRoutes: boolean;
    /** Barricade archetype the human brain attacks when it stands between it and a remembered pursuit (mission-bound). */
    readonly gateBreaker: string | null;
    /** Native archetypes that share the outbreak contact hold on civilians. */
    readonly nativeContactArchetypes: readonly string[];
    /** Pounce telegraph range (m). */
    readonly pounceRangeM: number;
    /** A region chaser the courier has outrun (nobody pressing it) goes back to wandering. */
    readonly releasesOutrunChasers: boolean;
  };
  /** Vehicles (Vehicles). */
  readonly vehicles: {
    /** Off the asphalt of this district a damage-floor vehicle is capped at `topSpeedMs` (scenario-bound); null = no cap. */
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
     *  escaping (mission-bound for the edge rule). */
    readonly refugeDoors: boolean;
    /** Panic spreads among people who can see a fleeing runner. */
    readonly contagiousPanic: boolean;
    /** A knocked-down following survivor waits until it is up again. */
    readonly knockedFollowersWait: boolean;
    /** Calm civilians pick up a carried weapon (armed survivors). */
    readonly armsSurvivors: boolean;
    /** Monkeys climb, groom and scatter in their enclosure (mission-bound): they climb on arriving at waypoint `climbWaypoint`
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
     *  teammate's rescue (mission-bound). */
    readonly escortSquad: boolean;
    /** Followers run with a moving leader and keep their formation behind its travel direction (scenario-bound). */
    readonly runsWithLeader: boolean;
    /** Followers track the courier's actual step while calm (scenario-bound). */
    readonly tracksCourierStep: boolean;
    /** A narrow resting deck: a slow leader on it spreads the squad over clear spots (scenario-bound); null = none. */
    readonly restingDeck: { readonly x0: number; readonly x1: number; readonly spots: readonly { x: number; z: number }[] } | null;
    /** The defended perimeter: a downed Alpha inside can be finished by a near soldier and Alphas inside rank higher (mission-bound). */
    readonly perimeter: { readonly x0: number; readonly x1: number; readonly z0: number; readonly z1: number } | null;
    /** Armed civilians guard only their own patch or haven (mission-bound). */
    readonly civiliansGuardHaven: boolean;
    /** A fallback run order ends at its post even while firing (mission-bound). */
    readonly releasesRunAtPost: boolean;
    /** Soldiers guard a resting compound east of `minX`: bodies inside it rank `coverM` closer (mission-bound); null = none. */
    readonly compound: { readonly minX: number; readonly coverM: number } | null;
    /** A ally column moves following retreating guards (the controller's columnStep; mission-bound). */
    readonly column: boolean;
    /** Soldiers rank any infected close to them or the courier above Alphas (scenario-bound). */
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
    reservesCarriedIds: false,
    keepsAftermath: false,
    playerSupportWhenDisabled: false,
    noAmbientCast: false,
    npcTableLevel: null,
    safeCompanionCast: null,
    districtWallThicknessM: 0.08,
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
    missionSpeedClamp: null,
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
  squad: { routesSquad: false, catchUpCapMs: null, aimsWhileFollowing: false },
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
  weather: { nightExitFog: false },
  props: {
    rejectsDisplacedOnRoads: false,
    clearsGarageExit: false,
    keepsUnknownPushables: false,
    wireGroup: null,
    wireClimbers: [],
    playerBarricades: false,
  },
  combat: { playerMelee: null, megaArmour: false, mountedGunShield: false, megaAlwaysStaggers: false, megaStaggerFloorTicks: 1 },
  mega: { finalePursuit: false, arenaLeashM: null },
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
    gateBreaker: null,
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

/** Rules of the loaded scenario (`world.scenario`). */
export function worldRules(world: SimWorld): LevelRules {
  return levelPackage(world.scenario)?.rules ?? defaultLevelRules;
}

/** Rules of the loaded mission (`world.missions.def.id`). */
export function missionRules(world: SimWorld): LevelRules {
  return levelPackage(world.missions?.def.id)?.rules ?? defaultLevelRules;
}

const noHooks: LevelSimHooks = {};

/** Rules of a level composition while the world assembles (keyed by `composition.id`). */
export function compositionRules(id: string | null | undefined): LevelRules {
  return levelPackage(id)?.rules ?? defaultLevelRules;
}

/** Hooks of a level composition while the world assembles (keyed by `composition.id`). */
export function compositionHooks(id: string | null | undefined): LevelSimHooks {
  return levelPackage(id)?.hooks ?? noHooks;
}

/** Hooks of the loaded scenario (`world.scenario`). */
export function worldHooks(world: SimWorld): LevelSimHooks {
  return levelPackage(world.scenario)?.hooks ?? noHooks;
}

/** The mission's hooks, then the scenario's when they belong to another level (a fixture that loads level services
 *  without that level's mission); a hook is never called twice. */
export function levelHooks(world: SimWorld): readonly LevelSimHooks[] {
  const mission = missionHooks(world),
    scenario = worldHooks(world);
  return mission === scenario ? [mission] : [mission, scenario];
}

/** Hooks of the loaded mission (`world.missions.def.id`). */
export function missionHooks(world: SimWorld): LevelSimHooks {
  return levelPackage(world.missions?.def.id)?.hooks ?? noHooks;
}
