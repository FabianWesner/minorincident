/** Static level view settings and their shared defaults, merged with each level's presentation. */
import type { GameEvent } from '../sim/world/types';

type Point = { x: number; z: number };

/** An authored smoke column: base position and size. */
export interface SmokePlume {
  readonly x: number;
  readonly z: number;
  readonly baseY: number;
  readonly size: number;
}

type CrowdTier = 'lod0' | 'lod1' | 'lod2';

/**
 * Crowd choices of a level (CrowdView draws the infected, CivilianCrowd the people): which cast registers and loads
 * when, how many pose rows a model gets, and which detail/budget trade-offs the level makes. Keyed by scenario.
 */
export interface CrowdViewConfig {
  /** Only the level's cast registers with the infected crowd (worlds without a level register every definition). */
  readonly castOnly: boolean;
  /** The infected crowd registers the runner, the mission actors and the cast below, never the civilian roles. */
  readonly infectedOnlyCast: boolean;
  /** The ordinary infected looks (regularInfectedModels) join the cast. */
  readonly regularInfectedCast: boolean;
  /** Infected roles that enter after loading (later waves, scripted packs, encounters), by tier. */
  readonly castRoles?: (tier: 'low' | 'high') => readonly string[];
  /** Looks the level dresses its infected in: each joins the cast, and `npc.*` looks load as crowd models. */
  readonly castLooks: readonly string[];
  /** Alphas arrive during play: their looks join the cast and their LOD0 bodies bake while loading. */
  readonly futureAlphas: boolean;
  /** The high tier prepares the close tier (LOD0) of every cast model while loading. */
  readonly heroTiers: boolean;
  /** Batches the loading card waits for although no actor of them exists yet (opening shot), as [model, LOD]. */
  readonly loadingBatches: readonly (readonly [string, CrowdTier])[];
  /** Models the loading draw prepares for an encounter that starts right after Begin. */
  readonly openingModels: readonly string[];
  /** The level opens in a fight: every planned tier of the nearby infected models joins the loading draw. */
  readonly fullLoadingTiers: boolean;
  /** The background stream does not bake the planned tiers; actors stream their tiers as they approach. */
  readonly streamOnApproach: boolean;
  /** Encounter models can be demanded before the background stream starts: warm each new batch at once. */
  readonly warmBeforeStreaming: boolean;
  /** Warm the static corpse pages of every new batch (no corpse graph link at the first kill). */
  readonly warmCorpsePages: boolean;
  /** Bakes yield to the frame between their steps (a large animal cast loads while the level plays). */
  readonly yieldingBakes: boolean;
  /** Pre-baked skinned crowd deliveries are used for the level's batches. */
  readonly bakedDelivery: boolean;
  /** Zoo animals: LOD0 for both forms while loading and one shared zoo surface graph. */
  readonly animalCast: boolean;
  /** Police dogs wear the K9 vest (and use the dog rig). */
  readonly dogVests: boolean;
  /** Textured human infected share one surface graph per layout. */
  readonly sharedHumanSurface: boolean;
  /** Alpha looks share their surface graph: on the intermediate band only, or on every LOD (the LOD2 batch then
   * waits for the LOD0 corpse surface). */
  readonly sharedAlphaSurface?: 'intermediate' | 'every-lod';
  /** Shared surface keys carry the heavy looks' night fill. */
  readonly nightFillKey: boolean;
  /** Human bodies keep their close detail: near corpse pages, LOD1 for recoverable downed bodies, full-pixel LOD
   * bands for the dead and settled-body detail on LOW too. */
  readonly humanCorpseDetail: boolean;
  /** LOW holds distant poses, solves feet only for the closest bodies and skips off-screen shooters. */
  readonly lowCrowdBudget: boolean;
  /** Runner gait: lurch scale and the body lean limit while moving (degrees); undefined = the default gait. */
  readonly runnerGait?: { readonly lurchScale: number; readonly maxLeanDeg: number };
  /** The people's cast keeps its models through infection: membership changes only with the entity revision. */
  readonly fixedCast: boolean;
  /** Pose rows per civilian model by tier (the level's population bound). */
  readonly civilianCapacity: { readonly low: number; readonly high: number };
  /** The tier settled civilian bodies freeze in, by tier. */
  readonly civilianCorpseLod: { readonly low: 'lod1' | 'lod2'; readonly high: 'lod1' | 'lod2' };
  /** Civilian models of an unstaged load: the level's list, or 'resident' (the models of the loaded entities). */
  readonly civilianModels?: readonly string[] | 'resident';
  /** Civilian models the staged loading card prepares besides the nearby ones. */
  readonly stagedModels: readonly string[];
  /** Civilian models whose far corpse tier the loading card prepares (the whole cast freezes there). */
  readonly corpseTierModels: readonly string[];
  /** Civilian models loaded behind the loading card (a later story actor). */
  readonly loadingModels: readonly string[];
  /** Close-tier civilian models every unstaged load prepares. */
  readonly heroModels: readonly string[];
  /** The nearby civilian cast loads all tiers behind the loading card (the level opens in a fight). */
  readonly nearbyCastAtLoad: boolean;
  /** Survivors get their close tier at load (else only the visible hero slots do). */
  readonly heroSurvivors: boolean;
  /** Every living cast member gets its close tier at load (a small fixed cast). */
  readonly heroWholeCast: boolean;
  /** Idle people at rest play the waiting idles (keyed by the time-of-day preset, else the scenario). */
  readonly waitingIdles: boolean;
  /** Armed allies show their gun before any routine prop. */
  readonly alliesShowGuns: boolean;
  /** Off-duty soldiers carry the rifle muzzle down (keyed by mission). */
  readonly relaxedSoldiers: boolean;
}

/** The base alarm a level sounds at its first turn (synthesised klaxon, positional loudspeakers plus a bed). */
export interface BaseAlarmTuning {
  /** The event that starts it. */
  readonly trigger: GameEvent['type'];
  readonly holdS: number;
  readonly fadeS: number;
  readonly periodS: number;
  readonly lowHz: number;
  readonly highHz: number;
  readonly speakerGain: number;
  readonly bedGain: number;
  readonly speakers: readonly (readonly [number, number])[];
}

/** A diegetic vehicle radio (filtered recording) and how it trims the score. */
export interface RadioTuning {
  readonly gain: number;
  readonly cabHz: number;
  readonly openHz: number;
  readonly rangeM: number;
  readonly fadeS: number;
  readonly scoreTrim: number;
}

/** Audio choices of a level (AudioService): banks, score behaviour, beds and alarms. Keyed by scenario. */
export interface AudioViewConfig {
  /** Banks that load with the level before play (first actions and tells must not decode on demand). */
  readonly levelBanks: readonly string[];
  /** The level's banks start decoding while the view loads (prefetchLevelBanks). */
  readonly prefetchBanks: boolean;
  /** Ambient one-shots and radio dialogue play this many dB quieter; undefined = full level. */
  readonly quietDb?: number;
  /** Hearing range of the survivors' signs of life (metres; keyed by scenario or mission). */
  readonly signOfLifeRangeM?: number;
  /** Ambience beds instead of the tier's beds. */
  readonly beds?: readonly string[];
  /** Cues of the `scare` stinger (one picked per second of sim time). */
  readonly scareCues?: readonly string[];
  /** A distant siren on a stretch of road (x range with a quiet gap), at most every `everyTicks`. */
  readonly sirenRoad?: {
    readonly fromX: number;
    readonly toX: number;
    readonly quiet: readonly [number, number];
    readonly everyTicks: number;
  };
  /** Stinger of the level's extraction (keyed by the event's mission id). */
  readonly extractionStinger?: string;
  /** Diegetic loops that play warped (slower, detuned) in this level (keyed by the event's level). */
  readonly warpedDiegetics: readonly string[];
  /** The base alarm at the first turn. */
  readonly baseAlarm?: BaseAlarmTuning;
  /** The convoy bus radio. */
  readonly vehicleRadio?: RadioTuning;
}

/** View config a level sets: any part of each concept. */
export type LevelViewSettings = { readonly [G in keyof LevelViewConfig]?: Partial<LevelViewConfig[G]> };

/** Loading and warm-up: shader warm-up, paced and cooperative loading, route LOD preparation, prewarms. */
export interface LoadingViewConfig {
  /** Full shader warm-up of the level's surface graph at load (keyed by scenario). */
  readonly fullShaderWarmUp: boolean;
  /** Full shader warm-up when the level's mission is loaded (keyed by mission). */
  readonly missionShaderWarmUp: boolean;
  /** Paced asset loading on HIGH from the first playable frame. */
  readonly pacedLoadHigh: boolean;
  /** LOD cap of district views prepared on the route while loading. */
  readonly routeLodCap: number;
  /** Streaming preparation stops at the LOD2 distance. */
  readonly streamingLod2Cap: boolean;
  /** Prepare the route LODs while loading on every tier (else only on LOW). */
  readonly routeLodPrepare: boolean;
  /** The pre-render warms its own district only. */
  readonly soloPreRender: boolean;
  /** The pre-render draws one solo corpse page per shared palette layout (the first already specialises the program). */
  readonly sharedCorpseSolo: boolean;
  /** Prewarm medkit pickups. */
  readonly prewarmMedkits: boolean;
  /** Prewarm service gates and start the metro on main power at load. */
  readonly prewarmGates: boolean;
  /** Prewarm the district destruction geometry. */
  readonly prewarmDestruction: boolean;
  /** Scripted vehicles prewarm their reveal graph even without a vehicle view. */
  readonly revealPrewarm: boolean;
  /** One crowd registry shared by the healthy and infected views. */
  readonly sharedCrowdRegistry: boolean;
  /** Start the crowd streaming plan before the loading draw. */
  readonly crowdStreamAtLoad: boolean;
  /** Cooperative loading while the frame is frozen (live handover). */
  readonly cooperativeLoad: boolean;
  /** Tier swaps are admitted at once (no startup admission delay). */
  readonly skipPlayWarmup: boolean;
  /** Foreground compile lanes by backend; undefined = the default. */
  readonly compileLanes?: { readonly webgpu: number; readonly webgl: number };
  /** The cloud and fog branches compile at load (a scripted exterior fog outside the weather timeline; keyed by scenario). */
  readonly scriptedCloudFog: boolean;
  /** A pickup that appears with the opening encounter: its held and ground models load with the level. */
  readonly openingPickup?: string;
}

/** District drawing: instancing, decay variants and references, shadows, boundaries, ground features. */
export interface DistrictViewConfig {
  /** Grove instancing, spawn focus, prepared district views and route preparation of the outbreak-town districts. */
  readonly townInstancing: boolean;
  /** Prepared decay variants of the district load with the level and swap on objective transitions. */
  readonly decayVariants: boolean;
  /** Every decay placement gets its own reference node (keyed by composition). */
  readonly decayReferences: boolean;
  /** LOW instanced batches cast no shadows (keyed by composition). */
  readonly lowBatchShadowsOff: boolean;
  /** Merged rail/fence slabs drop their low-tier shadow submission (keyed by composition). */
  readonly mergedSlabShadows: boolean;
  /** The slice boundaries draw as military concrete barricades on the terrace (keyed by composition). */
  readonly concreteBoundaries: boolean;
  /** Id prefix of the level's runtime frontage edits, drawn on top of the baked district markers (keyed by composition);
   *  undefined = none. */
  readonly runtimeFrontageEdits?: string;
  /** Rail-crossing kits are widened to the crossing roads (keyed by scenario). */
  readonly wideRailCrossings: boolean;
  /** The corn field bends around movers (keyed by scenario). */
  readonly cornField: boolean;
  /** LOW uses a quarter-size ash/snow track mask (keyed by scenario). */
  readonly smallSnowTracks: boolean;
}

/** Lighting and post: the lighting rig, the indoor grade, the light-field focus, depth of field. */
export interface LightingViewConfig {
  /** The skyline backdrop: far ground haze and sky meet in one colour for low shots (and its own district resource key). */
  readonly skylineBackdrop: boolean;
  /** Cellar colour grade (PostFx flag and the cellar bounds). */
  readonly indoorGrade: boolean;
  /** The light field follows the ground height under the focus. */
  readonly groundFocus: boolean;
  /** Depth of field post effect (keyed by composition id). */
  readonly dof: boolean;
}

/** Camera: the courier reveal radius, the marker in story shots, full-frame cinematics. */
export interface CameraViewConfig {
  /** Radius around the courier whose living infected the reveal disc clears. */
  readonly revealRadiusM: number;
  /** The objective marker stays in story shots and scales with the encounter framing. */
  readonly markerInStoryShots: boolean;
  /** Mission cinematics keep the full battlefield frame (keyed by mission). */
  readonly fullFrameCinematics: boolean;
}

/** The courier model: variant, headlamp, story prop. */
export interface CourierViewConfig {
  /** The courier variant comes from the campaign survivor (hidden while the mission UI is hidden). */
  readonly variantFromSurvivor: boolean;
  /** The courier wears a headlamp. */
  readonly headlamp: boolean;
  /** Asset id of the story prop the courier model carries on her backpack (courier.carriesStoryProp shows it). */
  readonly storyProp?: string;
}

/** HUD, objective tracker, minimap, onboarding and retry texts. */
export interface HudViewConfig {
  /** The progression panel stays hidden (keyed by mission). */
  readonly hidesProgressionPanel: boolean;
  /** Tracker and map hide while no objective is active (keyed by mission). */
  readonly hidesTrackerWithoutObjective: boolean;
  /** New-objective toasts announce the plain step text (keyed by mission). */
  readonly announcesStepText: boolean;
  /** The minimap has no home pin (keyed by mission). */
  readonly hidesHomePin: boolean;
  /** The weapon panel shows before the courier carries a weapon (keyed by mission). */
  readonly showsEmptyWeaponPanel: boolean;
  /** With no active step the tracker shows the last completed one with a tick (keyed by mission). */
  readonly showsLastCompletedStep: boolean;
  /** Console steps (objective.consoleAction) get a finale action and explicit press prompts (keyed by mission). */
  readonly consoleSteps: boolean;
  /** The minimap marks optional discoveries (keyed by scenario). */
  readonly minimapDiscoveries: boolean;
  /** Follower bars draw as evacuees (keyed by scenario). */
  readonly followersAreEvacuees: boolean;
  /** Player-facing labels of the level's retry checkpoints, by checkpoint id (a short phrase after "Retry from"). */
  readonly checkpointNames: Readonly<Record<string, string>>;
  /** Onboarding lesson range [first, last) shown in this level; undefined = none. */
  readonly onboardingLessons?: readonly [number, number];
  /** The guided first level: lessons complete from its steps and each prompt times out (keyed by mission). */
  readonly guidedOnboarding: boolean;
}

/** NPC, passenger, escort and corpse staging. */
export interface ActorViewConfig {
  /** Seated passengers re-pose every frame and speak their lines toward the driver seat (keyed by scenario). */
  readonly talkingPassengers: boolean;
  /** Interactable archetypes drawn by a level view of their own: the shared interaction view gives them no body (keyed by scenario). */
  readonly bodilessArchetypes: readonly string[];
  /** Entering the story vehicle starts with a walk to the door (keyed by mission state id). */
  readonly walkToStoryVehicle: boolean;
  /** NPC group matrices are updated by hand (keyed by scenario). */
  readonly staticNpcMatrices: boolean;
  /** Ambient walkers can bring dogs of any coat after loading (keyed by scenario). */
  readonly ambientDogsAnyCoat: boolean;
  /** The adult escort model loads only when an adult escort exists (keyed by scenario). */
  readonly adultEscortOnDemand: boolean;
  /** Melee weapon models stay as prototypes for the story props (keyed by scenario). */
  readonly meleePrototypes: boolean;
  /** Companion figure fill at night (moon bounce) and its own material key; undefined = none. */
  readonly companionFill?: number;
  /** Corpse piles prefer free ground over stacking (keyed by scenario). */
  readonly flatCorpsePiles: boolean;
}

/** Effects: melee splash, missile trails, smoke plumes, ground fog, flock landings. */
export interface EffectsViewConfig {
  /** Infected melee splash uses the short 1 m reach (keyed by mission). */
  readonly closeMeleeVfx: boolean;
  /** Thrown bodies of Alpha missiles draw trails (keyed by scenario). */
  readonly livingMissileTrails: boolean;
  /** Persistent smoke columns east of `fromX` (authored plumes chosen by their projected stems). */
  readonly smokePlumes?: { readonly fromX: number; readonly plumes: readonly SmokePlume[] };
  /** Low ground-fog sources near the courier until the cure is released. */
  readonly groundFog: readonly (readonly [number, number])[];
  /** The flock boss's landing pad of an arena slot (the flight descends toward it; keyed by scenario or mission). */
  readonly bossLanding?: (slot: number) => Point;
}

/** Static render/UI/audio switches of a level, by concept. `defaultViewConfig` is the value of a world without a level. */
export interface LevelViewConfig {
  /** Loading and warm-up: shader warm-up, paced and cooperative loading, route LOD preparation, prewarms. */
  readonly loading: LoadingViewConfig;
  /** District drawing: instancing, decay variants and references, shadows, boundaries, ground features. */
  readonly district: DistrictViewConfig;
  /** Lighting and post: the lighting rig, the indoor grade, the light-field focus, depth of field. */
  readonly lighting: LightingViewConfig;
  /** Camera: the courier reveal radius, the marker in story shots, full-frame cinematics. */
  readonly camera: CameraViewConfig;
  /** The courier model: variant, headlamp, story prop. */
  readonly courier: CourierViewConfig;
  /** HUD, objective tracker, minimap, onboarding and retry texts. */
  readonly hud: HudViewConfig;
  /** NPC, passenger, escort and corpse staging. */
  readonly actors: ActorViewConfig;
  /** Effects: melee splash, missile trails, smoke plumes, ground fog, flock landings. */
  readonly effects: EffectsViewConfig;
  /** Crowd choices (CrowdView, CivilianCrowd). */
  readonly crowd: CrowdViewConfig;
  /** Audio choices (AudioService). */
  readonly audio: AudioViewConfig;
}

export const defaultCrowdConfig: CrowdViewConfig = {
  castOnly: false,
  infectedOnlyCast: false,
  regularInfectedCast: false,
  castLooks: [],
  futureAlphas: false,
  heroTiers: false,
  loadingBatches: [],
  openingModels: [],
  fullLoadingTiers: false,
  streamOnApproach: false,
  warmBeforeStreaming: false,
  warmCorpsePages: false,
  yieldingBakes: false,
  bakedDelivery: false,
  animalCast: false,
  dogVests: false,
  sharedHumanSurface: false,
  nightFillKey: false,
  humanCorpseDetail: false,
  lowCrowdBudget: false,
  fixedCast: false,
  civilianCapacity: { low: 350, high: 350 },
  civilianCorpseLod: { low: 'lod1', high: 'lod1' },
  stagedModels: [],
  corpseTierModels: [],
  loadingModels: [],
  heroModels: [],
  nearbyCastAtLoad: false,
  heroSurvivors: true,
  heroWholeCast: false,
  waitingIdles: false,
  alliesShowGuns: false,
  relaxedSoldiers: false,
};

export const defaultAudioConfig: AudioViewConfig = {
  levelBanks: [],
  prefetchBanks: false,
  warpedDiegetics: [],
};

export const defaultViewConfig: LevelViewConfig = {
  loading: {
    fullShaderWarmUp: false,
    missionShaderWarmUp: false,
    pacedLoadHigh: false,
    routeLodCap: Infinity,
    streamingLod2Cap: false,
    routeLodPrepare: false,
    soloPreRender: false,
    sharedCorpseSolo: false,
    prewarmMedkits: false,
    prewarmGates: false,
    prewarmDestruction: false,
    revealPrewarm: false,
    sharedCrowdRegistry: false,
    crowdStreamAtLoad: false,
    cooperativeLoad: false,
    skipPlayWarmup: false,
    scriptedCloudFog: false,
  },
  district: {
    townInstancing: false,
    decayVariants: false,
    decayReferences: false,
    lowBatchShadowsOff: false,
    mergedSlabShadows: false,
    concreteBoundaries: false,
    wideRailCrossings: false,
    cornField: false,
    smallSnowTracks: false,
  },
  lighting: {
    skylineBackdrop: false,
    indoorGrade: false,
    groundFocus: false,
    dof: false,
  },
  camera: {
    revealRadiusM: 3.2,
    markerInStoryShots: false,
    fullFrameCinematics: false,
  },
  courier: {
    variantFromSurvivor: false,
    headlamp: false,
  },
  hud: {
    hidesProgressionPanel: false,
    hidesTrackerWithoutObjective: false,
    announcesStepText: false,
    hidesHomePin: false,
    showsEmptyWeaponPanel: false,
    showsLastCompletedStep: false,
    consoleSteps: false,
    minimapDiscoveries: false,
    followersAreEvacuees: false,
    checkpointNames: {},
    guidedOnboarding: false,
  },
  actors: {
    talkingPassengers: false,
    bodilessArchetypes: [],
    walkToStoryVehicle: false,
    staticNpcMatrices: false,
    ambientDogsAnyCoat: false,
    adultEscortOnDemand: false,
    meleePrototypes: false,
    flatCorpsePiles: false,
  },
  effects: {
    closeMeleeVfx: false,
    livingMissileTrails: false,
    groundFog: [],
  },
  crowd: defaultCrowdConfig,
  audio: defaultAudioConfig,
};
