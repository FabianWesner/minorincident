/** Static level view settings and their shared defaults, merged with each level's presentation. */
import type { MissionState } from '../sim/missions/types';
import type { GameEvent } from '../sim/world/types';
import type { PaletteToken } from '../data/palette';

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
  /** Evacuations can put calm, scripted actors in danger before their AI reacts. */
  readonly civilianAlarm?: (mission: Readonly<MissionState>) => boolean;
  /** Actors visible down the street before they reach the usual crowd range. */
  readonly distantAlpha?: (mission: Readonly<MissionState>, id: number) => boolean;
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
  /** The Mega's looks over the story: he wears the first whose mission state is set, or that names none (register them in
   * `castRoles`). Without them he wears his first one. */
  readonly megaLooks?: readonly { readonly look: string; readonly state?: string }[];
  /** The high tier prepares the close tier (LOD0) of every cast model while loading. */
  readonly heroTiers: boolean;
  /** Batches the loading card waits for although no actor of them exists yet (opening shot), as [model, LOD]. */
  readonly loadingBatches: readonly (readonly [string, CrowdTier])[];
  /** Models the loading draw prepares for an encounter that starts right after Begin. */
  readonly openingModels: readonly string[];
  /** The level opens in a fight: every planned tier of the nearby infected models joins the loading draw. */
  readonly fullLoadingTiers: boolean;
  /** Maximum planned batches started by the background stream; on-demand batches are unaffected. */
  readonly backgroundBatchBudget: number;
  /** Maximum crowd batches warmed before the background stream starts. */
  readonly preStreamWarmBudget: number;
  /** Warm the static corpse pages of every new batch (no corpse graph link at the first kill). On in every level since
   * g-shader-warm: a streamed Alpha's corpse page otherwise built in the frame of its first death (L4). */
  readonly warmCorpsePages: boolean;
  /** CPU time in milliseconds available to each crowd bake slice. */
  readonly bakeSliceMs: number;
  /** Maximum milliseconds to wait for a shipped crowd bake before falling back to the normal loading gate. */
  readonly bakeDeliveryWaitMs: number;
  /** Species whose healthy and infected forms share the animated animal surface and loading plan. */
  readonly pairedAnimalSpecies: readonly string[];
  /** Textured human infected share one surface graph per layout. */
  readonly sharedHumanSurface: boolean;
  /** Alpha looks share their surface graph: on the intermediate band only, or on every LOD (the LOD2 batch then
   * waits for the LOD0 corpse surface). */
  readonly sharedAlphaSurface?: 'intermediate' | 'every-lod';
  /** Maximum distinct night-fill variants per shared surface graph. */
  readonly nightFillVariantBudget: number;
  /** Human bodies keep their close detail: near corpse pages, LOD1 for recoverable downed bodies, full-pixel LOD
   * bands for the dead and settled-body detail on LOW too. */
  /** Maximum near fallen human figures retained at enhanced corpse detail on LOW. */
  readonly humanCorpseDetailBudget: number;
  /** Distance beyond which LOW may hold a distant moving body's pose. */
  readonly lowPoseHoldDistanceM: number;
  /** Maximum off-screen muzzle solves between LOW render updates. */
  readonly lowOffscreenMuzzleBudget: number;
  /** Runner gait: lurch scale and the body lean limit while moving (degrees); undefined = the default gait. */
  readonly runnerGait?: { readonly lurchScale: number; readonly maxLeanDeg: number };
  /** Maximum frames between crowd membership refreshes; entity revisions always refresh immediately. */
  readonly castRefreshFrames: number;
  /** Visible cast size at which the middle tier switches to contact shadows and shared stride cadence. */
  readonly fullRateCastLimit?: number;
  /** Pose rows per civilian model by tier (the level's population bound). */
  readonly civilianCapacity: { readonly low: number; readonly high: number };
  /** The tier settled civilian bodies freeze in, by tier. */
  readonly civilianCorpseLod: { readonly low: 'lod1' | 'lod2'; readonly high: 'lod0' | 'lod1' | 'lod2' };
  /** Civilian models of an unstaged load: the level's list, or 'resident' (the models of the loaded entities). */
  readonly civilianModels?: readonly string[] | 'resident';
  /** Civilian models the staged loading card prepares besides the nearby ones. */
  readonly stagedModels: readonly string[];
  /** Civilian models whose configured corpse tier the loading card prepares. */
  readonly corpseTierModels: readonly string[];
  /** Civilian models loaded behind the loading card (a later story actor). */
  readonly loadingModels: readonly string[];
  /** A film cut may bring a speaker straight into close-up with no approach frames. */
  readonly filmModels?: readonly string[];
  /** People whom the level's own code, not its data, brings in after loading: whoever draws people ahead must know them. */
  readonly laterModels?: readonly string[];
  /** Close-tier civilian models every unstaged load prepares. */
  readonly heroModels: readonly string[];
  /** Maximum nearby civilian models whose tiers join the loading barrier. */
  readonly initialNearbyModelBudget: number;
  /** Maximum distinct survivor models whose close tier is prepared at load. */
  readonly survivorHeroModelBudget: number;
  /** Maximum distinct living civilian models whose close tier is prepared at load. */
  readonly livingHeroModelBudget: number;
  /** Idle people at rest play the waiting idles (keyed by the time-of-day preset, else the scenario). */
  readonly waitingIdles: boolean;
  /** Radians of muzzle elevation for an unengaged soldier's long gun. */
  readonly idleSoldierAimPitch: number;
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

/** Audio choices of a level (AudioService): banks, score behaviour, beds and alarms. Keyed by scenario. */
export interface AudioViewConfig {
  /** Banks that load with the level before play (first actions and tells must not decode on demand). */
  readonly levelBanks: readonly string[];
  /** Shared cues the level plays from its own views (a cue may live in another level's bank); their banks load with
   * `levelBanks`. */
  readonly levelCues?: readonly string[];
  /** Maximum audio preparation tasks started while the view loads. */
  readonly prefetchTaskBudget: number;
  /** Ambient one-shots and radio dialogue play this many dB quieter; undefined = full level. */
  readonly quietDb?: number;
  /** Hearing range of the survivors' signs of life (metres; keyed by scenario or mission). */
  readonly signOfLifeRangeM?: number;
  /** Ambience beds instead of the tier's beds. */
  readonly beds?: readonly string[];
  /** Cues of the `scare` stinger (one picked per second of sim time). */
  readonly scareCues?: readonly string[];
  /** Stinger of the level's extraction (keyed by the event's mission id). */
  readonly extractionStinger?: string;
  /** Diegetic loops that play warped (slower, detuned) in this level (keyed by the event's level). */
  readonly warpedDiegetics: readonly string[];
  /** The base alarm at the first turn. */
  readonly baseAlarm?: BaseAlarmTuning;
  /** A second, later loudspeaker alarm with its own trigger and sweep (a slow air-raid wail: the courier sounds it herself). */
  readonly siren?: BaseAlarmTuning;
}

/** View config a level sets: any part of each concept. */
export type LevelViewSettings = { readonly [G in keyof LevelViewConfig]?: Partial<LevelViewConfig[G]> };

/** Loading and warm-up: shader warm-up, paced and cooperative loading, route LOD preparation, prewarms. */
export interface LoadingViewConfig {
  /** Full shader warm-up of the level's surface graph at load (keyed by scenario). */
  readonly fullShaderWarmUp: boolean;
  /** Paced asset loading on HIGH from the first playable frame. */
  readonly pacedLoadHigh: boolean;
  /** LOD cap of district views prepared on the route while loading. */
  readonly routeLodCap: number;
  /** Maximum distance in metres prepared by the background district stream. */
  readonly streamingPrepareRadiusM: number;
  /** Route radius prepared on HIGH during load, by rendering backend. */
  readonly initialRouteRadiusM: { readonly webgl: number; readonly webgpu: number };
  /** Radius whose LOD0 and LOD1 assets are prefetched on HIGH during load. */
  readonly initialLodPrefetchRadiusM: number;
  /** The pre-render warms its own district only. */
  readonly soloPreRender: boolean;
  /** Maximum corpse pages per shared layout drawn alone during WebGL warm-up. */
  readonly soloCorpsePagesPerLayout: number;
  /** Prewarm medkit pickups. */
  readonly prewarmMedkits: boolean;
  /** Maximum number of district destruction objects prepared during loading. */
  readonly destructionPrewarmBudget: number;
  /** Maximum scene leaves drawn in each load-warm-up slice while the live frame is frozen. */
  readonly cooperativeLoadChunkBudget: number;
  /** Seconds of play before background tier swaps are admitted. */
  readonly tierSwapDelayS: number;
  /** Foreground compile lanes by backend; undefined = the default. */
  readonly compileLanes?: { readonly webgpu: number; readonly webgl: number };
  /** A pickup that appears with the opening encounter: its held and ground models load with the level. */
  readonly openingPickup?: string;
}

/** District drawing: instancing, decay variants and references, shadows, boundaries, ground features. */
export interface BoundaryRail {
  readonly token: PaletteToken;
  readonly heightScale: number;
  readonly heightOffset: number;
  readonly centerScale: number;
  readonly centerOffset: number;
  readonly widthExtra: number;
  readonly depthExtra: number;
}
/**
 * Rendered cross section of a raised threshold with a positive-Z approach.
 * The lip and landing are higher than the paving in front. All dimensions in metres.
 */
export interface SurfaceStep {
  readonly x: number;
  readonly halfWidth: number;
  readonly height: number;
  readonly landingZ: number;
  readonly lipZ: number;
  readonly edgeZ: number;
  readonly pavingZ: number;
  readonly apronEndZ: number;
}
/** Rooms under a roof, sawn open for the view from above (src/render/SectionCut.ts). World metres. */
export interface SectionPlan {
  /** The lowest floor, and the stairs up from it: where they begin and end along x, and how far they rise. */
  readonly floor: number;
  readonly stair: { readonly x: readonly [number, number]; readonly rise: number };
  /** Height over the floor up to which everything stays. */
  readonly over: number;
  /** Walls between the lens and a room, [x0, x1, z0, z1], stay only this high. */
  readonly near: readonly (readonly [number, number, number, number])[];
  readonly nearOver: number;
  /** Beyond this x the sky is open and nothing is cut. */
  readonly openX: number;
}
export interface DistrictViewConfig {
  /** The level plays under a roof that is sawn open from above. */
  readonly section?: SectionPlan;
  /** World-scale ceramic relief on close architectural faces. */
  readonly tiledWalls?: readonly string[];
  readonly courierLettering?: string;
  /** Render asset by layout id. Markers, physics, lamps and animation still use the placed id. */
  readonly modelAssets?: Readonly<Record<string, string>>;
  /** Static wreck placement ids to roll onto the passenger side, centred over their original footprints. */
  readonly vehiclesOnSide?: readonly string[];
  /** District-local scenery beyond playable bounds, keyed by district/placement. */
  readonly backdropParking?: Readonly<Record<string, readonly [x: number, z: number, yaw: number]>>;
  /** Visual offsets in metres. An atGrade offset applies only to placements authored at y = 0. */
  readonly modelBaseOffsetsM?: Readonly<Record<string, number | { readonly atGrade: number }>>;
  /** Leaf radius multiplier by district/placement key. Does not scale the trunk or move sockets. */
  readonly crownRadiusScale?: Readonly<Record<string, number>>;
  /** Visual support for soles where a walkable pad extends past the stonework. */
  readonly steps?: readonly SurfaceStep[];
  /** Top of a raised platform drawn by the level outside the baked street mesh. */
  readonly platform?: { x: number; z: number; halfX: number; halfZ: number; topM: number };
  /** Natural stone courses in place of luminous step markings. */
  readonly copingStone?: PaletteToken;
  /** Grove instancing, spawn focus, prepared district views and route preparation of the outbreak-town districts. */
  readonly townInstancing: boolean;
  /** Every decay placement gets its own reference node (keyed by composition). */
  readonly decayReferences: boolean;
  /** Models replaced by district dressing at individual actor anchors. */
  readonly dressedPlacements?: readonly string[];
  /** LOW instanced batches cast no shadows (keyed by composition). */
  readonly lowBatchShadowsOff: boolean;
  /** Maximum merged slab shadow casters on LOW. */
  readonly lowMergedShadowBudget: number;
  /** Rail geometry and colors drawn along each boundary collider. */
  readonly boundaryRails: readonly BoundaryRail[];
  /** Id prefix of the level's runtime frontage edits, drawn on top of the baked district markers (keyed by composition);
   *  undefined = none. */
  readonly runtimeFrontageEdits?: string;
  /** LOW ash and snow track mask width and height in pixels. */
  readonly lowTrackResolution: number;
}

/** Lighting and post: the lighting rig, the indoor grade, the light-field focus, depth of field. */
export interface LightingViewConfig {
  /** Cellar colour grade (PostFx flag and the cellar bounds). */
  readonly indoorGrade: boolean;
  /** Depth-neighbour pairs for contact shadows, HIGH and LOW. Zero omits the pass. */
  readonly contactSamples: { readonly high: number; readonly low: number };
}

/** Camera reveal configuration. */
export interface CameraViewConfig {
  /** Radius around the courier whose living infected the reveal disc clears. */
  readonly revealRadiusM: number;
}

/** A head-mounted model and its measured fits on the courier's body variants. */
export interface HeadAccessory {
  readonly id: string;
  readonly name: string;
  readonly materialKey: string;
  readonly fits: Readonly<
    Record<
      'female' | 'male' | 'texturedFemale',
      {
        readonly position: readonly [number, number, number];
        readonly scale: readonly [number, number, number];
      }
    >
  >;
}

/** The courier model: variant, headlamp, story prop. */
export interface CourierViewConfig {
  /** Wardrobe worn by either playable survivor. */
  readonly outfit: 'courier' | 'survivor';
  /** Maximum character variants prepared during foreground and background loading. */
  readonly characterVariantBudget: { readonly foreground: number; readonly background: number };
  /** Head-mounted models available to the courier. */
  readonly headAccessories: readonly HeadAccessory[];
  /** Asset id of a story prop the courier model can carry on her backpack. */
  readonly storyProp?: string;
}

/** HUD, objective tracker, minimap, onboarding and retry texts. */
export interface HudViewConfig {
  /** With no active step the tracker shows the last completed one with a tick (keyed by mission). */
  /** Player-facing labels of the level's retry checkpoints, by checkpoint id (a short phrase after "Retry from"). */
  readonly checkpointNames: Readonly<Record<string, string>>;
  /** Onboarding lesson range [first, last) shown in this level; undefined = none. */
  readonly onboardingLessons?: readonly [number, number];
}

/** NPC, passenger, escort and corpse staging. */
export interface ActorViewConfig {
  /** Visual replacements for scripted actors. Passengers and gameplay retain the source asset key. */
  readonly modelAssets?: Readonly<Record<string, string>>;
  /** A handoff object carried between both grips, in world metres. */
  readonly twoHandedProp?: import('../sim/npc/types').CivilianProp;
  /** Interactable archetypes drawn by a level view of their own: the shared interaction view gives them no body (keyed by scenario). */
  readonly bodilessArchetypes: readonly string[];
  /** Pet models to load and warm for walkers that can appear later. */
  readonly futurePetModels: readonly string[];
  /** Escort models prepared even when no corresponding actor is present yet. */
  readonly initialEscortModels: readonly string[];
  /** Companion figure fill at night (moon bounce) and its own material key; undefined = none. */
  readonly companionFill?: number;
  /** Coat and harness fitted to the companion. */
  readonly companionModel: 'corgi' | 'companion';
}

/** Render-only persistent fire (Blasts flame cards, smoke, embers and a flickering pool). */
export interface AccentFire {
  /** Fill a column up to this age on first sight, within the shared puff budget. */
  readonly preburnS?: number;
  /** Relative brightness of the fire cards and their light on nearby surfaces. */
  readonly radiance?: number;
  x: number;
  z: number;
  radius: number;
  car: boolean;
  /** Road-life dressing fire (barrel, verge car): sits just outside the 6 m clearance, not in the scar/corridor bands. */ life?: boolean;
}

/** Effects: melee splash, missile trails, smoke plumes, ground fog, flock landings. */
export interface EffectsViewConfig {
  /** Fraction of the settled ash that remains visible on exposed surfaces. */
  readonly ashOpacity: number;
  /** Burning props for a particular visit to a district that has several missions. */
  readonly ambientFires?: readonly AccentFire[];
  /** Minimum radius of an infected melee telegraph, in metres. */
  readonly meleeTellMinRadius: number;
  /** Persistent smoke columns east of `fromX` (authored plumes chosen by their projected stems). */
  readonly smokePlumes?: { readonly fromX: number; readonly plumes: readonly SmokePlume[] };
  /** Low ground-fog sources near the courier until the cure is released. */
  readonly groundFog: readonly (readonly [number, number])[];
}

/** Static render/UI/audio switches of a level, by concept. `defaultViewConfig` is the value of a world without a level. */
export interface LevelViewConfig {
  /** Loading and warm-up: shader warm-up, paced and cooperative loading, route LOD preparation, prewarms. */
  readonly loading: LoadingViewConfig;
  /** District drawing: instancing, decay variants and references, shadows, boundaries, ground features. */
  readonly district: DistrictViewConfig;
  /** Lighting and post: the lighting rig, the indoor grade, the light-field focus, depth of field. */
  readonly lighting: LightingViewConfig;
  /** Camera reveal configuration. */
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
  backgroundBatchBudget: Infinity,
  preStreamWarmBudget: 0,
  warmCorpsePages: true,
  bakeSliceMs: Infinity,
  bakeDeliveryWaitMs: 0,
  pairedAnimalSpecies: [],
  sharedHumanSurface: false,
  nightFillVariantBudget: 1,
  humanCorpseDetailBudget: 16,
  lowPoseHoldDistanceM: Infinity,
  lowOffscreenMuzzleBudget: Infinity,
  castRefreshFrames: 1,
  civilianCapacity: { low: 350, high: 350 },
  civilianCorpseLod: { low: 'lod1', high: 'lod1' },
  stagedModels: [],
  corpseTierModels: [],
  loadingModels: [],
  heroModels: [],
  initialNearbyModelBudget: 0,
  survivorHeroModelBudget: Infinity,
  livingHeroModelBudget: 0,
  waitingIdles: false,
  idleSoldierAimPitch: -0.18,
};

export const defaultAudioConfig: AudioViewConfig = {
  levelBanks: [],
  prefetchTaskBudget: 0,
  warpedDiegetics: [],
};

export const defaultViewConfig: LevelViewConfig = {
  loading: {
    fullShaderWarmUp: false,
    pacedLoadHigh: false,
    routeLodCap: Infinity,
    streamingPrepareRadiusM: Infinity,
    initialRouteRadiusM: { webgl: 8, webgpu: 0 },
    initialLodPrefetchRadiusM: 0,
    soloPreRender: false,
    soloCorpsePagesPerLayout: Infinity,
    prewarmMedkits: false,
    destructionPrewarmBudget: 0,
    cooperativeLoadChunkBudget: 16,
    tierSwapDelayS: 4,
  },
  district: {
    townInstancing: false,
    decayReferences: false,
    lowBatchShadowsOff: false,
    lowMergedShadowBudget: Infinity,
    boundaryRails: [
      { token: 'picketWhite', heightScale: 0, heightOffset: 0.15, centerScale: 0, centerOffset: 0.35, widthExtra: 0, depthExtra: 0 },
      { token: 'picketWhite', heightScale: 0, heightOffset: 0.15, centerScale: 1, centerOffset: -0.25, widthExtra: 0, depthExtra: 0 },
    ],
    lowTrackResolution: 1024,
  },
  lighting: {
    indoorGrade: false,
    contactSamples: { high: 0, low: 0 },
  },
  camera: {
    revealRadiusM: 3.2,
  },
  courier: {
    outfit: 'survivor',
    characterVariantBudget: { foreground: 2, background: 2 },
    headAccessories: [],
  },
  hud: {
    checkpointNames: {},
  },
  actors: {
    companionModel: 'companion',
    bodilessArchetypes: [],
    futurePetModels: [],
    initialEscortModels: ['npc.civilian-man-a'],
  },
  effects: {
    ashOpacity: 1,
    meleeTellMinRadius: 2,
    groundFog: [],
  },
  crowd: defaultCrowdConfig,
  audio: defaultAudioConfig,
};
