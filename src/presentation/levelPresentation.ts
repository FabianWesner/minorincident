/**
 * Level presentation contract: what shared views (src/render, src/ui, src/audio) may ask about the loaded level, grouped
 * by concept (camera, courier, lighting, district, story, objective, HUD, story vehicle, effects, audio), plus the static
 * switches of `LevelViewConfig` (loading, district, lighting, camera, courier, HUD, actors, effects, crowd, audio). Each
 * level package implements it in src/levels/LN/presentation.ts; the views never read `state.lN`, `missions.lN`, the
 * L7/L10 world services or a level id themselves. It is headless: every member reads sim state only, so unit tests can
 * call it. Views resolve it through the world's one level binding, `world.level` (`presentationOf`, `viewConfigOf`).
 */
import type { SimWorld } from '../sim/world/SimWorld';
import type { EntitySnapshot, GameEvent } from '../sim/world/types';
import type { Anchor } from '../sim/missions/types';
import type { Mission } from '../sim/missions/Mission';
import type { LevelPackage } from '../sim/missions/level';
import type { LightAnchor } from '../data/lights';

type Point = { x: number; z: number };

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
  readonly k9Vest: boolean;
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
  /** The score waits for the story (`LevelPresentation.musicReady`): no stems, no intensity, quiet stingers. */
  readonly storyGatedScore: boolean;
  /** Ambient one-shots and radio dialogue play this many dB quieter; undefined = full level. */
  readonly quietDb?: number;
  /** Hearing range of the survivors' signs of life (metres; keyed by scenario or mission). */
  readonly signOfLifeRangeM?: number;
  /** Ambience beds instead of the tier's beds. */
  readonly beds?: readonly string[];
  /** The hunter score: the finale recording, the heartbeat under danger and the hunt's own floors and ramps. */
  readonly pursuitScore: boolean;
  /** The looping heartbeat cue of the hunter score. */
  readonly pursuitHeartbeat?: string;
  /** Cues of the `scare` stinger (one picked per second of sim time). */
  readonly scareCues?: readonly string[];
  /** The cure hymn plays over the spreading cure. */
  readonly tideHymn: boolean;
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
  /** The pre-render passes the departure flag (keeps the departure batches in the full warm-up). */
  readonly departurePreRender: boolean;
  /** Prewarm medkit pickups. */
  readonly prewarmMedkits: boolean;
  /** Prewarm service gates and start the metro on main power at load. */
  readonly prewarmServiceGates: boolean;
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
  /** Departure lighting rig and its own district resource key. */
  readonly departureLighting: boolean;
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
  /** The courier model carries the cure props (keyed by mission state id). */
  readonly storyPropModel?: boolean;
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
  /** The HUD tracker prefixes the deadline countdown (keyed by mission). */
  readonly trackerDeadline: boolean;
  /** Console steps (install, hold, release) get a finale action and explicit press prompts (keyed by mission). */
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

/** Effects: melee splash, missile trails, the lab accident, smoke plumes, ground fog, flock landings. */
export interface EffectsViewConfig {
  /** Infected melee splash uses the short 1 m reach (keyed by mission). */
  readonly closeMeleeVfx: boolean;
  /** Thrown bodies of Alpha missiles draw trails (keyed by scenario). */
  readonly livingMissileTrails: boolean;
  /** Lab accident timing (flicker to blast and the blast shake, seconds); undefined = no lab accident effects. */
  readonly labAccident?: {
    readonly flickerS: number;
    readonly blastShakeS: number;
    /** The story events that drive the FX: light flicker, blast, smoke, infected exit. */
    readonly events: {
      readonly flicker: GameEvent['type'];
      readonly blast: GameEvent['type'];
      readonly smoke: GameEvent['type'];
      readonly exit: GameEvent['type'];
    };
  };
  /** Persistent smoke columns east of `fromX` (authored plumes chosen by their projected stems). */
  readonly smokePlumes?: { readonly fromX: number; readonly plumes: readonly SmokePlume[] };
  /** Low ground-fog sources near the courier until the cure is released. */
  readonly groundFog: readonly (readonly [number, number])[];
  /** The flock boss's landing pad of an arena slot (the flight descends toward it; keyed by scenario or mission). */
  readonly flockLanding?: (slot: number) => Point;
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
  /** Effects: melee splash, missile trails, the lab accident, smoke plumes, ground fog, flock landings. */
  readonly effects: EffectsViewConfig;
  /** Crowd choices (CrowdView, CivilianCrowd). */
  readonly crowd: CrowdViewConfig;
  /** Audio choices (AudioService). */
  readonly audio: AudioViewConfig;
}

/** An authored smoke column: base position and size. */
export interface SmokePlume {
  readonly x: number;
  readonly z: number;
  readonly baseY: number;
  readonly size: number;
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
  k9Vest: false,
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
  storyGatedScore: false,
  pursuitScore: false,
  tideHymn: false,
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
    departurePreRender: false,
    prewarmMedkits: false,
    prewarmServiceGates: false,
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
    departureLighting: false,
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
    trackerDeadline: false,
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

/** A story bubble over its speaker (id 0: centred caption). */
export interface StoryBubble {
  readonly id: number;
  readonly text: string;
  readonly at: number;
  readonly until: number;
}

/** A follower alarm (a survivor attacked, lost or waiting), shown at its source. */
export interface AlarmCue {
  readonly key: string;
  readonly id: number;
  readonly x: number;
  readonly z: number;
  readonly text: string;
  readonly until: number;
  readonly kind: string;
}

/** A sign-of-life ping the HUD shows near its source while it is heard. */
export interface PingCue {
  readonly cue: { readonly key: string; readonly x: number; readonly z: number; readonly text: string; readonly until: number } | undefined;
  /** The ping shows only within this range of the courier. */
  readonly rangeM: number;
  /** Ping window in seconds (fades in and out over it). */
  readonly pingS: number;
}

/** A point the objective guidance uses (anchor with optional height and trigger radius). */
export interface MarkerPoint {
  readonly x: number;
  readonly z: number;
  readonly y?: number;
  readonly radius?: number;
}

/** The HUD survivor line and cue pin of a level that escorts or searches for people. */
export type SurvivorPanel =
  /** A persistent cue to one person (regroup, a straggler); `keepPin` leaves the cue pin as it was. */
  | { readonly kind: 'wait'; readonly target: EntitySnapshot | undefined; readonly keepPin?: boolean }
  /** A boarding count with the next person to find and who is still waiting. */
  | {
      readonly kind: 'boarding';
      readonly count: string;
      readonly target?: { readonly id: number; readonly x: number; readonly z: number; readonly name: string };
      readonly waiting?: string;
    }
  /** Nothing to show; `clear` also empties the texts. */
  | { readonly kind: 'none'; readonly clear?: boolean }
  /** The search: found count, the heard ping and the prompt of a hiding place in reach. */
  | {
      readonly kind: 'search';
      readonly visible: boolean;
      readonly countHidden: boolean;
      readonly count: string;
      readonly cue: { readonly key: string; readonly x: number; readonly z: number; readonly until: number } | undefined;
      readonly prompt: string;
    };

/** Occlusion exceptions near the camera target; undefined fields are left as they are. */
export interface LevelOcclusion {
  wholeBuildings?: boolean;
  keepWhole?: string | null;
  keepRoof?: string | null;
  /** An objective point the courier reveal must clear. */
  reveal?: Point;
}

/** A camera shot the level takes over (position and target in world metres). */
export interface ShotPose {
  readonly position: [number, number, number];
  readonly target: [number, number, number];
}

/** A light the level adds to the light field this frame (an authored light anchor in world space). */
export type LevelLight = Pick<LightAnchor, 'type' | 'color' | 'intensity' | 'range' | 'angle' | 'flicker' | 'strobe'> &
  Partial<Pick<LightAnchor, 'shadow'>> & { position: [number, number, number]; direction: [number, number, number] };

/** Camera and story framing (GameView). */
export interface CameraPresentation {
  /** The courier rides as a passenger in a scripted vehicle (the camera widens like driving). */
  ridesAsPassenger?(world: SimWorld): boolean;
  /** A shot that takes the camera (departure bus, zoo escape, crash). */
  shot?(world: SimWorld): ShotPose | null;
  /** A story beat the camera eases onto while the story lock holds. */
  storyBeat?(world: SimWorld): { fx: number; fz: number } | null;
  /** An authored mission cinematic that keeps its angle but frames the courier wherever she stopped. */
  cinematicFollowsCourier?(world: SimWorld, cinematicId: string): boolean;
  /** Camera framing by position (scale and FOV), with an optional QA override of the wide framing. */
  framing?(
    world: SimWorld,
    wide?: { scale?: number; fovDeg?: number },
  ): ((x: number, z: number) => { scale: number; fovDeg: number }) | null;
  /** Occlusion exceptions near the courier. */
  occlusion?(world: SimWorld, at: Point): LevelOcclusion | undefined;
  /** The arena whose canopy thins while the courier stands inside it. */
  canopyThinning?(world: SimWorld, at: Point): { x: number; z: number; radius: number } | undefined;
  /** A level cinematic that hides the HUD, markers and bars. */
  cinematic?(world: SimWorld): boolean;
  /** The courier's seat in the closing shot. */
  closingSeat?(world: SimWorld): { x: number; z: number; y: number; yaw: number } | undefined;
  /** A cast member's staged pose in the closing shot. */
  closingPose?(world: SimWorld, e: EntitySnapshot): EntitySnapshot['transform'] | undefined;
}

/** The courier figure: seat, carried prop, enclosure, scripted dismount and crash, weapons, lights. */
export interface CourierPresentation {
  /** The courier sits in the scripted story vehicle (her seated copy keeps its foreground slice). */
  seated?(world: SimWorld): boolean;
  /** The courier carries the level's story prop in her hands (the courier model shows it). */
  carriesStoryProp?(world: SimWorld): boolean;
  /** The courier stands behind the closed fire-station shutter. */
  enclosed?(world: SimWorld): boolean;
  /** The courier climbs down from the story vehicle (x-ray her through its hull). */
  dismounting?(world: SimWorld, courier: EntitySnapshot | undefined): boolean;
  /** The courier's view is a scripted crash ending: weapons stowed; `downed`: she lies on the ground. */
  crash?(world: SimWorld): { stowed: boolean; downed: boolean } | undefined;
  /** Weapons issued by the story without a pickup (loaded and warmed at load). */
  issuedWeapons?(world: SimWorld): readonly string[];
  /** The held rifle carries a lit torch. */
  weaponTorch?(world: SimWorld): boolean;
  /** The courier wears a headlamp: whether it is on (undefined = no headlamp in this level). */
  headlamp?(world: SimWorld): boolean | undefined;
}

/** Lighting and grade. */
export interface LightingPresentation {
  /** The courier is inside the cellar (indoor grade). */
  indoor?(world: SimWorld): boolean;
  /** Story gloom target of the sunset grade (1 = none). */
  gloom?(world: SimWorld): number | undefined;
  /** Extra lights pushed into the light field (lighting preset given). */
  lights?(world: SimWorld, preset: string): readonly LevelLight[];
  /** Distant backdrop haze 0..1. */
  backdropHaze?(world: SimWorld): number;
}

/** District placements the level state poses (shared assets the shared district view animates). */
export interface DistrictPresentation {
  /** The army barrier boom (1 = open, 0 = closed). */
  barrierBoom?(world: SimWorld): number | undefined;
  /** The market doors and the rescue cutaway of the market interior. */
  doors?(world: SimWorld): { open: boolean; rescueCutaway: boolean } | undefined;
  /** The metro exit gate (int.metro-exit) is closed; undefined = the level leaves it alone. */
  exitGateClosed?(world: SimWorld): boolean | undefined;
}

/** Story bubbles, captions and speaking actors (HUD, NPC and crowd views). */
export interface StoryPresentation {
  /** The story bubble. */
  bubble?(world: SimWorld): StoryBubble | null | undefined;
  /** The story bubble already captions this speaker's bark. */
  captionsBark?(world: SimWorld, speakerId: number): boolean;
  /** A subtitle's caption text (the bus driver's live line). */
  caption?(world: SimWorld, id: string, text: string): string | undefined;
  /** The actor speaks the current in-person subtitle line (called only while a subtitle runs). */
  speaking?(world: SimWorld, id: number): boolean;
  /** The gate guard staged while the opening briefing is visible. */
  gateGuard?(world: SimWorld, id: number): boolean;
  /** A member of a scripted cast that keeps its own staging. */
  castMember?(world: SimWorld, id: number): boolean;
  /** The actor walks over to join a scripted conversation. */
  joiningConversation?(world: SimWorld, id: number): boolean;
  /** A briefing officer walks up during the narrated opening before his line. */
  approachingBriefing?(world: SimWorld, id: number): boolean;
  /** The speaker of the current line keeps its authored story clip instead of the talk loop (CivilianCrowd). */
  holdsStoryClip?(world: SimWorld, e: EntitySnapshot): boolean;
  /** Talking speakers point (the `npc-gesture` clip) during this part of the current line and turn their gaze toward
   *  world yaw 0 by the returned blend (0..1); undefined = no pointing. */
  pointing?(world: SimWorld): number | undefined;
  /** Props a speaker steps aside from (keeps 2.2 m clear of) while talking to the courier; undefined = none. */
  clearOf?(world: SimWorld, id: number): readonly Point[] | undefined;
  /** A calm cast member who takes short steps to a nearby work spot and back. */
  workSpot?(world: SimWorld, id: number): boolean;
}

/** Objective guidance, markers and the retry/result cards (mission-bound members take the mission). */
export interface ObjectivePresentation {
  /** The objective line for the active step (fallback = the step text); undefined = the step text. */
  text?(mission: Mission, fallback: string): string | undefined;
  /** The courier rests at a staging point: the tracker shows no distance. */
  resting?(mission: Mission): boolean;
  /** The destination marker; undefined = the default (the anchor the mission marker names). */
  marker?(mission: Mission): MarkerPoint | null | undefined;
  /** The point the tracker measures its distance to; undefined = the marker. */
  distanceAnchor?(mission: Mission, active: { anchor: string }): MarkerPoint | null | undefined;
  /** The courier regroups with a straggler: the tracker shows no distance. */
  regroupTarget?(mission: Mission): EntitySnapshot | undefined;
  /** The world ring: its own anchor and the reached colour (undefined = the marker anchor). */
  ring?(mission: Mission): { anchor: MarkerPoint | undefined; reached: boolean } | undefined;
  /** The ring draws through walls (a destination inside a shell). */
  ringThroughWalls?(mission: Mission, anchor: MarkerPoint): boolean;
  /** The marker is done for the level (the ending runs). */
  markerDone?(mission: Mission): boolean;
  /** Failure line of the retry card. */
  failureText?(mission: Mission, failure: string): string | undefined;
  /** The result card. `campaignEnd`: the detail becomes the campaign summary and the button 'Credits' when no level follows. */
  resultCard?(mission: Mission): { title: string; detail: string; button: string; campaignEnd?: boolean } | undefined;
  /** A roadside checkpoint toast names the checkpoint. */
  checkpointToast?(world: SimWorld, id: string): string | undefined;
  /** Onboarding lessons the level completes from its own steps (pickup/interact/evade). */
  completedLessons?(world: SimWorld): readonly string[];
  /** The onboarding death card: where the courier returns to. */
  respawnPlace?(world: SimWorld): string | undefined;
  /** Skip the credits of the epilogue. */
  skipCredits?(world: SimWorld): void;
}

/** HUD bars, cues, the minimap and interaction prompts. */
export interface HudPresentation {
  /** A follower alarm. */
  alarm?(world: SimWorld): AlarmCue | null | undefined;
  /** The survivor line and cue pin; undefined: the level shows none of it (and leaves the panel). */
  survivorPanel?(world: SimWorld, at: Point): SurvivorPanel | undefined;
  /** The sign-of-life ping (outside the cellar). */
  pingCue?(world: SimWorld): PingCue | undefined;
  /** Survivors found so far (layout signature of the cue). */
  survivorsFound?(world: SimWorld): number | undefined;
  /** Health card row of a named survivor. */
  survivorCard?(world: SimWorld, key: string): { readonly id: number; readonly status: string } | undefined;
  /** The boss whose own bar shows (once it can be hurt). */
  bossBar?(world: SimWorld): EntitySnapshot | null | undefined;
  /** The pursuit boss whose weak spot marker shows. */
  pursuitBoss?(world: SimWorld): EntitySnapshot | null | undefined;
  /** Boss bars stay hidden (the boss cannot be hurt yet). */
  bossBarsLocked?(world: SimWorld): boolean;
  /** Allies that use the follower bars. */
  allyBarIds?(world: SimWorld): readonly number[] | undefined;
  /** The escape vehicle whose armour shows before boarding. */
  escapeVehicle?(world: SimWorld): EntitySnapshot | undefined;
  /** The courier drives the story vehicle in a phase where E only climbs out of an open hatch. */
  drivingHold?(world: SimWorld, carId: number | null): boolean;
  /** The arena zone in progress: the minimap outlines it and shows only its threats. */
  arenaZone?(world: SimWorld): { x0: number; z0: number; x1: number; z1: number } | undefined;
  /** Threat pins show only inside the arena zone. */
  threatPinsInArena?(world: SimWorld): boolean;
  /** Gate ids the minimap and prompts treat as roadblocks. */
  roadblockGates?(world: SimWorld): readonly number[];
  /** A vehicle telegraphs a ram the HUD warns about. */
  vehicleRamWarning?(world: SimWorld, vehicleId: number): boolean;
  /** A service gate the courier closes: closed, where she stands to close it and its status line (asked while current). */
  serviceGate?(world: SimWorld, id: number): { closed: boolean; stand: Point; progress: number; status(): string | undefined } | undefined;
  /** The entity draws as a crate stack (convoy cargo). */
  drawsAsCrates?(world: SimWorld, id: number): boolean;
}

/** Story vehicles (VehicleView, EntityAssets). */
export interface VehiclePresentation {
  /** The scripted story truck: its crew ride outside the vehicle roster; `seated`: the courier rides in it. */
  storyVehicle?(world: SimWorld): { id: number; crewIds: readonly number[]; seated: boolean } | undefined;
  /** The mission's escape vehicle (prewarmed with its passengers). */
  escapeId?(world: SimWorld): number | undefined;
  /** The vehicle whose wreck variant is loaded before driving. */
  crashId?(world: SimWorld): number | undefined;
  /** Whether the driver's door of this vehicle can be used (false while the escape is not ready). */
  driverDoorOpen?(world: SimWorld, carId: number): boolean;
  /** Story actors seated in a scripted coach (`prewarm`: everyone who may board); undefined: not a story coach. */
  coachRoster?(world: SimWorld, coachId: number, prewarm: boolean): readonly number[] | undefined;
  /** The scripted (non-drivable) vehicle the courier is seated in. */
  seatVehicle?(world: SimWorld): number | undefined;
  /** Assets of set-piece vehicles that enter later (their models and reveal materials are prepared at load). */
  futureAssets?(world: SimWorld): readonly string[];
}

/** A spreading tide and the closing pull-out (corpses, mist). */
export interface EffectsPresentation {
  /** The cure front is spreading over the level (corpses stay off the cured ground). */
  tideSpreading?(world: SimWorld): boolean;
  /** The released cure has reached this point. */
  tideReached?(world: SimWorld, at: Point): boolean;
  /** The epilogue pull-out 0..1 (the cure mist widens with it). */
  pullOut?(world: SimWorld): number | undefined;
}

/** Score and ambience (AudioService). */
export interface AudioPresentation {
  /** The story lets the score play (with `audio.storyGatedScore`). */
  scoreReady?(world: SimWorld): boolean;
  /** The courier stands in a sanctuary: the score calms and threats are ignored. */
  sanctuary?(world: SimWorld): boolean;
  /** The convoy bus radio: playing, the courier seated in the bus, and the bus entity. */
  vehicleRadio?(world: SimWorld): { on: boolean; seated: boolean; busId: number | undefined } | undefined;
  /** The tick the cellar door was barred (the battle pulse counts from it). */
  siegeSince?(world: SimWorld): number | undefined;
  /** Underground: no ambient one-shots; `shelterRadio`: the shelter's radio murmurs. */
  underground?(world: SimWorld): { shelterRadio: boolean } | undefined;
  /** A calm ambience bed around the courier. */
  calmBed?(world: SimWorld): { cue: string; gain: number } | undefined;
}

/** What shared views may ask about the loaded level, by concept. Every member is optional and takes the world (or the
 * mission); a level supplies only what it presents. */
export interface LevelPresentation {
  /** Static switches (LevelViewConfig, merged over the defaults). */
  readonly config?: LevelViewSettings;
  readonly camera?: CameraPresentation;
  readonly courier?: CourierPresentation;
  readonly lighting?: LightingPresentation;
  readonly district?: DistrictPresentation;
  readonly story?: StoryPresentation;
  readonly objective?: ObjectivePresentation;
  readonly hud?: HudPresentation;
  readonly vehicle?: VehiclePresentation;
  readonly effects?: EffectsPresentation;
  readonly audio?: AudioPresentation;
}

const none: LevelPresentation = {};

/** Anything bound to a level: a SimWorld or a DistrictWorld (`level`), or a mission (`world.level`). */
type LevelBound = { readonly level: LevelPackage | null } | null | undefined;

/** The presentation of the world's level (`world.level`); an empty presentation without a level. */
export function presentationOf(world: LevelBound): LevelPresentation {
  return world?.level?.presentation ?? none;
}

const configs = new Map<LevelPackage, LevelViewConfig>();
/** The view config of a level package, merged over the defaults; the defaults without a package. */
export function levelConfig(pkg: LevelPackage | null | undefined): LevelViewConfig {
  if (!pkg) return defaultViewConfig;
  let config = configs.get(pkg);
  if (!config) {
    const set = pkg.presentation?.config;
    config = Object.fromEntries(
      Object.entries(defaultViewConfig).map(([group, defaults]) => [group, { ...defaults, ...set?.[group as keyof LevelViewConfig] }]),
    ) as unknown as LevelViewConfig;
    configs.set(pkg, config);
  }
  return config;
}

/** The view config of the world's level (`world.level`). */
export function viewConfigOf(world: LevelBound): LevelViewConfig {
  return levelConfig(world?.level);
}

/** Resolves a checkpoint of a level into a short phrase suitable after "Retry from". */
export function checkpointName(level: LevelPackage | null | undefined, checkpoint: string | null): string {
  return levelConfig(level).hud.checkpointNames[checkpoint ?? 'start'] ?? 'the last checkpoint';
}

export type { Anchor, EntitySnapshot, Mission, Point };
