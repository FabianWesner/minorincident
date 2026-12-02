import { lookOf } from '../sim/world/AgentKeys';
import { livingStencil } from './characters/figureStencil';
import { K9Vest } from './characters/K9Vest';
import { paintedSkinMask } from './characters/paintedSkin';
import { crowdRegionOf, crowdRegionSkin, crowdRegionTint } from './characters/crowdRegions';
import { crowdLimbParts } from '../assets/crowdParts';
import { crowdTexture, crowdTextureForDraw, interleaveTexturedCrowd, crowdSurfaceBindings } from './characters/crowdTexture';
import { shareDogCoatPalette } from './characters/shareDogCoatPalette';
import { dogCoats, dogCoat } from '../data/dogAppearance';
import { isMega } from '../data/megaPresentation';
import { regularInfectedModels } from '../data/crowdAppearance';
import { type CrowdViewConfig, viewConfigOf } from '../presentation/levelPresentation';
import {
  resolveCrowdAppearance,
  crowdAppearanceColor,
  crowdShirt,
  markCrowdAppearance,
  writeCrowdAppearance,
  renderedCrowdLook,
  crowdVertexLayout,
  crowdHeadwearVisibility,
} from './characters/CrowdAppearance';
import type { CrowdAccessories } from './characters/CrowdAccessories';
import { ashPosition, corpseLayout, corpsePose, corpsePoses } from './characters/CorpseLayout';
import { infectedContactDistance } from '../sim/ai/CharacterSeparation';
import { deinterleaveGeometry } from 'three/addons/utils/BufferGeometryUtils.js';
import { CrowdVisibility } from './CrowdVisibility';
import { crowdModelKey, isCrowdVariant, registerCrowdModel } from './crowdModels';
import { compactCrowdGeometry } from './characters/compactCrowdGeometry';
import { cloneCrowdGeometry } from './characters/cloneCrowdGeometry';
import { crowdLod, canHoldCrowdPose, crowdStandingLodHeight } from './lodPolicy';
import { StaticCorpses } from './characters/StaticCorpses';
import { repairDeathPoses, deathReach } from './characters/deathPose';
import { CrowdFootwork, CrowdLocomotion } from './characters/CrowdLocomotion';
import { AnimalMoves, animalSpecies } from './characters/AnimalMoves';
import { InfectedMoves, getUpSpan } from './characters/InfectedMoves';
import { GaitPhase } from './characters/GaitPhase';
import { CrowdFigureProbe } from './characters/CrowdFigureProbe';
import { contactShadowMaterial } from './ContactShadows';
import { qualityBudgets, type QualityTier } from '../core/Quality';
// Adapted from Bruno Simon InstancedGroup.js (MIT, 41046b5), using E17 GPU crowdMatrix/clipTexture.
import {
  BoxGeometry,
  BufferGeometry,
  Float32BufferAttribute,
  IcosahedronGeometry,
  CapsuleGeometry,
  PlaneGeometry,
  Color,
  DoubleSide,
  FrontSide,
  Group,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshLambertNodeMaterial,
  MeshBasicNodeMaterial,
  Frustum,
  Sphere,
  Vector3,
  StreamDrawUsage,
} from 'three/webgpu';
import {
  varying,
  mix,
  attribute,
  mat4,
  normalGeometry,
  vec3,
  positionGeometry,
  vec4,
  float,
  uint,
  uniform,
  cameraViewMatrix,
  luminance,
  screenCoordinate,
  frontFacing,
  texture as sampleTexture,
  uv,
} from 'three/tsl';
import { packCrowdParts, poseTexture } from '../assets/crowd';
import type { Materials } from './Materials';
import { PaletteMaterial } from './PaletteMaterial';
import { AssetRegistry } from '../assets/registry';
import manifest from '../assets/manifest.json' with { type: 'json' };
import { civilianRoles } from '../data/npcs';
import { humanInfected, infectedDefinitions, infectedTraits } from '../data/infected';
import { assetView } from '../assets/viewTraits';
import type { EntitySnapshot } from '../sim/world/types';
import { isOutbreakDistrict } from '../content/districts/types';
import type { SimWorld } from '../sim/world/SimWorld';
import type { View } from './View';
import { bakeInfected, bakeInfectedAsync, framesPerClip, infectedClips } from './characters/bakeInfected';
import { alphaCrowdClips } from './characters/crowdClipNames';
import { AlphaMoves, alphaSilhouette } from './characters/AlphaMoves';
import { alphaTypes } from '../data/alphaTypes';
import { loadGate } from '../assets/loadGate';
import { authoredClips, strides } from './characters/clips';
import { CrowdPosePalette } from './characters/CrowdPosePalette';
import { MotionPresentation, crowdTurnRate } from './characters/MotionPresentation';
import { MotionPhase } from './characters/MotionPhase';
import { loadMeasure } from '../assets/loadTiming';
import { keepsLook } from '../sim/outbreak/appearance';
import { alphaLook, alphaLooks, alphaLookAssets } from '../data/alphaLooks';
import { mergeCrowdVertices } from './characters/mergeCrowdVertices';
import { skinnedCrowdMatrix, skinnedWoundNormal } from './characters/skinnedCrowd';
import { loadSkinnedCrowdBake } from '../assets/civilianBake';
import type { Node as TslNode } from 'three/webgpu';
import { EntityCache } from './EntityCache';
interface Batch {
  asset: string;
  animal: boolean;
  locomotion: CrowdLocomotion;
  probe: CrowdFigureProbe;
  poses: CrowdPosePalette;
  mesh: InstancedMesh;
  state: InterleavedBufferAttribute;
  tint: InterleavedBufferAttribute;
  shirt: Color;
  strideScale: number;
  windup: number;
  texture: import('three').DataTexture;
  count: number;
  lod: string;
  role: string;
}
type CrowdDef = { id: string; asset: string; windup: number; decay?: string; zoo?: true };
type CrowdLod = 'lod0' | 'lod1' | 'lod2';
/** Simulation ticks a hit flash may last at most (Vfx pulses for 0.1 s = 6 ticks at 60 Hz). */
export const hitFlashTicks = 8;
/** Arena boss flash/flinch: 0.18 s of render time (Vfx), capped in sim ticks for the same paused-stepping reason. */
export const bossHitFlashTicks = 12;
/** Active infected at which far bodies drop to the flat LOD2 (draw budget). */
export const denseCrowdLod2 = 100;
/** In such a dense crowd (high tier) the nearest bodies big enough for LOD1 keep it. At 100+ active every body, also the ring
 * around the courier or the APC, used to fall to LOD2: flat, rim-lit, blue "ghosts". 40 x ~1.7k triangles is within the budget. */
export const denseNearLod1 = 40;
/** One instanced, skinned GPU batch per archetype. Scene graph size never grows with infected population. */
/** E19 §5.4: the speed tier must read from the silhouette. Prefer the sim's tier,
 * else the brain's jittered run speed (frail 4.7, average 5.1, athletic 5.6 m/s). */
/** Upright human archetypes: their LOD band uses at least the standing height (crawlers stay low to the ground). */
const standingHumans = new Set(humanInfected.filter(def => !def.view?.crawls).map(def => def.id));
/** The dog rig: its LOD1 coats share one batch and differ only in vertex colours. */
const dogDef = infectedDefinitions.find(def => def.dogLook)!;
const dogAsset = dogDef.asset,
  creamDogAsset = `${dogAsset}.cream`;
/** The base Alpha look (other Alpha looks are seeded per body). */
const alphaAsset = infectedDefinitions.find(def => def.alpha)!.asset;
const megaCycleRate = 2.2;
function tierGait(b: { speed?: number; tier?: string; human?: { tier: string } }): 'infected-frail' | 'infected-lurch' | 'infected-sprint' {
  const tier = b.human?.tier ?? b.tier,
    speed = b.speed ?? 5;
  if (tier === 'frail' || tier === 'athletic' || tier === 'average')
    return tier === 'frail' ? 'infected-frail' : tier === 'athletic' ? 'infected-sprint' : 'infected-lurch';
  return speed >= 5.35 ? 'infected-sprint' : speed >= 4.4 && speed < 4.92 ? 'infected-frail' : 'infected-lurch';
}
type BakedBatch = ReturnType<typeof bakeInfected>;
type PreparedBatch = BakedBatch & { corpse: BufferGeometry | null; corpseClip?: BakedBatch['clip'] };
/** Finished crowd batch geometry per model/LOD/tier, reused across levels (CPU data only; every scene draws a clone).
 * Bounded like the bake cache; the eviction order is least recently used. */
const preparedBatches = new Map<string, PreparedBatch>();
const preparedBatchLimit = 48;
/** A clone with its own userData object: per-level LOD tags must not reach the cached copy. */
const cloneBatchGeometry = cloneCrowdGeometry;
function ashGeometry(): BufferGeometry {
  const geometry = new IcosahedronGeometry(0.5, 0),
    normals = geometry.getAttribute('normal'),
    colors: number[] = [];
  for (let i = 0; i < normals.count; i++) {
    const shade = 0.6 + 0.4 * Math.max(0, normals.getY(i));
    colors.push(shade, shade, shade);
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return geometry;
}

/** Every crowd-skinned definition this view may draw: dog coats, healthy zoo animals, cast NPC models, the infected
 * roster, Patient Zero and the catalog's crowd variants. */
function crowdDefinitions(models: Set<string>, animals: string[]) {
  const nativeAssets = new Set(infectedDefinitions.map(d => d.asset));
  const variants = manifest.filter(a => isCrowdVariant(a, nativeAssets));
  const healthyDefinitions = animals.map(species => ({
    ...infectedDefinitions.find(d => d.id === `infected.${species}`)!,
    id: `healthy.${species}`,
    asset: `amb.${species}`,
  }));
  // Healthy amb.* assets are catalog props, so register their real rigs explicitly as animated crowds.
  const dogDefinitions = dogCoats.slice(1).map(coat => ({ ...dogDef, id: `${dogAsset}.${coat}`, decay: coat }));
  return [
    ...dogDefinitions,
    ...healthyDefinitions,
    ...[...models].map(model => ({ ...infectedDefinitions[0], id: model, asset: model })),
    ...infectedDefinitions,
    { ...infectedDefinitions[0], id: 'infected.patient-zero', asset: 'npc.patient-zero-courier' },
    ...variants.map(a => ({ ...infectedDefinitions[0], id: a.id, asset: a.id })),
  ].filter(def => manifest.find(asset => asset.id === def.asset)?.crowdSkin);
}
export class CrowdView extends Group {
  private readonly registry: AssetRegistry;
  private readonly definitions = new Map<string, CrowdDef>();
  private readonly plannedLods = new Map<string, CrowdLod[]>();
  private streaming = false;
  private streamingReady?: Promise<void>;
  private streamRevision = -1;
  private streamX = Infinity;
  private streamZ = Infinity;
  private get staged(): boolean {
    return /^L(?:[1-9]|10)$/.test(this.world.scenario ?? '') && !!this.world.missions;
  }
  warmBatch?: (batch: import('three').Object3D) => Promise<void>;
  /** Restore epoch for the per-id caches below (EntityCache). */
  private readonly epoch = (): number => this.world.entities.restoreEpoch;
  private readonly modelAliases = new Map<string, string>();
  private readonly pending = new Map<string, Promise<void>>();
  private readonly heroSlots = new Map<string, InstancedMesh>();
  private readonly visibility = new CrowdVisibility(this.epoch);
  private readonly heroIds = new Set<number>();
  private readonly previousHeroes = new Set<number>();
  private readonly nearest: { id: number; distance: number; role: string }[] = [];
  private readonly nearBodies: { id: number; distance: number }[] = [];
  private readonly nearIds = new Set<number>();
  private readonly heroBands = new EntityCache<boolean>(this.epoch);
  private readonly rolePixels = new Map<string, number>();
  private readonly roleLods = new Map<string, 'lod1' | 'lod2'>();
  private readonly frustum = new Frustum();
  private readonly projection = new Matrix4();
  private readonly arenaScale = new Vector3(1.4, 1.4, 1.4);
  private readonly flinchScale = new Vector3();
  private readonly shadowMatrix = new Matrix4();
  private readonly bounds = new Sphere(new Vector3(), 1);
  private disposed = false;
  private readonly batches = new Map<string, Batch>();
  private readonly sharedSkinMaterials = new Map<
    string,
    { material: MeshLambertNodeMaterial; pose: ReturnType<typeof poseTexture>; atlas: ReturnType<typeof sampleTexture> }
  >();
  private readonly transform = new Matrix4();
  /** Displayed turn rate cap (rad/s): sim facing snaps become stepped turns. */
  private readonly presentation = new MotionPresentation(crowdTurnRate, this.epoch);
  private readonly motion = new MotionPhase(this.epoch);
  private readonly gait = new GaitPhase(this.epoch);
  /** Courier footwork for the infected inside the close pixel band (budgeted per frame; phones solve fewer). */
  private readonly footwork = new CrowdFootwork(40, this.epoch);
  private readonly footBands = new EntityCache<'lod1' | 'lod2'>(this.epoch);
  private readonly moves = new InfectedMoves(this.epoch);
  private readonly alphaMoves = new AlphaMoves(this.epoch);
  private readonly silhouette = new Vector3();
  private readonly animalMoves = new AnimalMoves(this.epoch, slot => viewConfigOf(this.world).effects.bossLanding?.(slot));
  /** Corpses persist until a level/checkpoint resets their sim IDs. */
  private get corpseTicks(): number {
    return Infinity;
  }
  private readonly staticCorpses = new StaticCorpses();
  private sharedDogCoats = false;
  private readonly dogCoatTints = [new Color(0, 0, 0), new Color(1, 0, 0)];
  private readonly ashTint = new Color('#171713');
  private readonly ashSwatch = new Color();
  private readonly charAsh = new Color('#302d29');
  private readonly corpseGeometry = new Map<string, BufferGeometry>();
  private readonly corpseClips = new Map<string, BakedBatch['clip']>();
  private entityRevision = -1;
  private frozenRevision = -1;
  private readonly figures: EntitySnapshot[] = [];
  private k9Vest?: K9Vest;
  private readonly shadows: InstancedMesh;
  private readonly feedback = new EntityCache<{ mask: number; strength: number; at: number }>(this.epoch);
  private readonly caps = new InstancedMesh(new BoxGeometry(0.18, 0.06, 0.18), new MeshBasicNodeMaterial({ color: '#b3121f' }), 1750);
  /** A metal nail beside the planted foot for each currently pinned infected. */
  private readonly nails = new InstancedMesh(new BoxGeometry(0.07, 0.38, 0.07), new MeshBasicNodeMaterial({ color: '#c4c8c5' }), 350);
  private ashHeaps: InstancedMesh<BufferGeometry, MeshLambertNodeMaterial> = new InstancedMesh(
    ashGeometry(),
    new MeshLambertNodeMaterial({ color: '#ffffff', vertexColors: true }),
    2800,
  );
  private ashBones: InstancedMesh<BufferGeometry, MeshLambertNodeMaterial> = new InstancedMesh(
    new CapsuleGeometry(0.025, 0.24, 2, 6).rotateZ(Math.PI / 2),
    new MeshLambertNodeMaterial({ color: '#423a32' }),
    700,
  );
  private goreEnabled = true;
  private texturedCaps = 0;
  private cullDistance = 60;
  setQuality(tier: QualityTier): void {
    this.cullDistance = qualityBudgets[tier].cullDistance;
    this.low = tier === 'low';
    this.footwork.cap = this.low ? 12 : 40;
    this.registry.setTextureTier(tier);
  }
  private readonly logs: { id: string; reason: string }[] = [];
  constructor(
    private readonly world: SimWorld,
    private low = false,
    private readonly shading?: Materials,
    private readonly accessories?: CrowdAccessories,
    private readonly sharedRegistry?: AssetRegistry,
  ) {
    super();
    this.name = 'infected-crowd';
    this.add(this.staticCorpses);
    // Figures carry world-space instance matrices. These identity roots
    // must not force every permanent corpse page's world matrix each frame.
    if (viewConfigOf(world).actors.staticNpcMatrices) {
      this.matrixAutoUpdate = this.matrixWorldAutoUpdate = false;
      this.staticCorpses.matrixAutoUpdate = this.staticCorpses.matrixWorldAutoUpdate = false;
    }
    this.caps.frustumCulled = false;
    this.caps.count = 0;
    this.add(this.caps);
    this.nails.frustumCulled = false;
    this.nails.count = 0;
    this.add(this.nails);
    // Allocate the colour attribute before shader compilation, including warm-up draws.
    this.ashHeaps.setColorAt(0, this.ashSwatch.set('#77746d'));
    for (const mesh of [this.ashHeaps, this.ashBones]) {
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.add(mesh);
    }
    this.registry =
      sharedRegistry ?? new AssetRegistry(event => this.logs.push(event), { materials: this.shading, textureSize: this.low ? 512 : 1024 });
    const shadow = new PlaneGeometry(1.2, 1.2);
    shadow.rotateX(-Math.PI / 2);
    this.shadows = new InstancedMesh(shadow, contactShadowMaterial(), 350);
    this.shadows.frustumCulled = false;
    this.shadows.count = 0;
    this.add(this.shadows);
  }
  private get crowd(): CrowdViewConfig {
    return viewConfigOf(this.world).crowd;
  }
  async init(view?: View): Promise<void> {
    const started = performance.now(),
      crowd = this.crowd;
    const models = new Set(
      [...this.world.entities.iterate()].flatMap(e =>
        e.civilian?.schedule && !e.civilian.pet && e.civilian.model ? [e.civilian.model] : [],
      ),
    );
    for (const model of crowd.castLooks) if (model.startsWith('npc.')) models.add(model);
    const animals = [
      ...new Set([...this.world.entities.iterate()].flatMap(e => (e.civilian?.enclosureAnimal ? [e.civilian.enclosureAnimal] : []))),
    ];
    const allDefinitions = crowdDefinitions(models, animals);
    // Every infected is a pedestrian that keeps its look and is drawn by the civilian crowd (lane D); this view
    // only needs the plain runner fallback plus scripted infected actors. Without the outbreak layer keep the old set.
    const perfHorde = !!this.world.scenario?.startsWith('perf-horde-'),
      regularCrowd = crowd.regularInfectedCast || perfHorde;
    const roles = this.castRoles(models, animals, allDefinitions, regularCrowd);
    const definitions =
      crowd.castOnly || regularCrowd ? allDefinitions.filter(def => roles.has(def.id) || roles.has(def.asset)) : allDefinitions;
    this.registerDefinitions(definitions);
    if (crowd.dogVests) {
      this.modelAliases.set('inf.dog-k9', this.modelAliases.get('infected.dog')!);
      this.k9Vest = new K9Vest();
      this.add(this.k9Vest);
      await this.k9Vest.init(this.registry, this.shading);
    }
    await this.planBatches(definitions);
    if (crowd.loadingBatches.length) {
      // An opening shot cannot wait for first-visibility streaming.
      await Promise.all(crowd.loadingBatches.map(([id, lod]) => this.requestBatch(this.definitions.get(this.modelAliases.get(id)!)!, lod)));
    }
    const dog = this.batches.get('inf.dog:lod1'),
      cream = this.batches.get('inf.dog.cream:lod1');
    if (dog && cream && !dog.mesh.geometry.hasAttribute('uv'))
      this.sharedDogCoats = shareDogCoatPalette(dog.mesh.geometry, cream.mesh.geometry, dog.poses.clip, cream.poses.clip);
    loadMeasure('view:infected-crowd', started);
    if (this.staged) await this.loadOpeningBatches(view);
    this.update(view);
    if (this.staged) {
      await this.ready();
      this.update(view);
    }
  }
  /** Ids and assets this level's crowd view must register (the cast filter for castOnly / regular-crowd levels). */
  private castRoles(
    models: Set<string>,
    animals: string[],
    allDefinitions: ReturnType<typeof crowdDefinitions>,
    regularCrowd: boolean,
  ): Set<string> {
    const crowd = this.crowd;
    const roles = new Set<string>(
      regularCrowd ||
      crowd.infectedOnlyCast ||
      this.world.npcs?.civilians.outbreak ||
      this.world.districts?.districts.some(d => isOutbreakDistrict(d.id))
        ? ['infected.runner']
        : ['infected.runner', ...civilianRoles.map(role => role.variant), ...models],
    );
    if (regularCrowd) for (const model of regularInfectedModels) roles.add(model);
    // Roles that enter after loading (waves, scripted packs, encounters) and the level's looks register now,
    // rather than galloping a runner fallback.
    for (const role of crowd.castRoles?.(this.low ? 'low' : 'high') ?? []) roles.add(role);
    for (const look of crowd.castLooks) roles.add(look);
    // Ordinary and turned pedestrians keep their CivilianCrowd batches (keepsLook
    // below). Only explicit infected model overrides need this view's NPC assets.
    for (const species of animals) {
      roles.add(`healthy.${species}`);
      roles.add(`infected.${species}`);
    }
    for (const entity of this.world.entities.iterate()) {
      // A future pet turn or another seeded spawn may use any coat of the same dog rig.
      if (infectedTraits(entity.archetype)?.dogLook || entity.civilian?.pet === 'dog') roles.add(dogAsset);
      if (!entity.infected) continue;
      roles.add(entity.archetype);
      const model = entity.infected.model ?? entity.infected.variant;
      if (model) roles.add(model);
    }
    // Register future Alpha looks before their encounters become resident.
    if (crowd.futureAlphas) for (const def of allDefinitions) if (alphaLooks['inf.alpha'].includes(def.asset)) roles.add(def.id);
    return roles;
  }
  /** Registers each definition under its crowd model key and, on high, an empty hero slot. */
  private registerDefinitions(definitions: ReturnType<typeof crowdDefinitions>): void {
    for (const def of definitions) {
      // Registrations must not remove the asset spelling used by model overrides.
      const independent = def.id.startsWith('healthy.') || dogCoat(def.id);
      const key = independent ? def.id : registerCrowdModel(this.modelAliases, def);
      if (independent) this.modelAliases.set(def.id, key);
      this.definitions.set(key, def);
      if (!this.low) {
        const mesh = new InstancedMesh(new BufferGeometry(), this.shading?.shaded(vec3(1)) ?? new MeshBasicNodeMaterial(), 350);
        mesh.count = 0;
        mesh.visible = false;
        this.heroSlots.set(key, mesh);
        this.add(mesh);
      }
    }
  }
  /** Records each model's LOD prewarm plan; unstaged loads request all of it now. */
  private async planBatches(definitions: ReturnType<typeof crowdDefinitions>): Promise<void> {
    const crowd = this.crowd,
      grove = crowd.heroTiers,
      alphaLevel = crowd.futureAlphas;
    // Both tiers need a clean near silhouette; Alpha bodies and corpses retain the authored model.
    const lods: ('lod0' | 'lod1' | 'lod2')[] = !this.low && grove ? ['lod0', 'lod1', 'lod2'] : ['lod1', 'lod2'];
    // Preserve the full prewarm plan for each model. Campaign startup requests
    // only the selected visible tiers; the rest follow after Begin.
    const residents = new Set<string>();
    for (const entity of this.world.entities.iterate()) {
      const role = entity.civilian?.enclosureAnimal ? `healthy.${entity.civilian.enclosureAnimal}` : entity.archetype;
      const variant = entity.appearance?.asset ?? entity.infected?.model ?? entity.infected?.variant;
      const key = (variant && this.modelAliases.get(variant)) || this.modelAliases.get(role);
      if (key) residents.add(key);
    }
    await Promise.all(
      definitions.flatMap(def => {
        const warmHero = !this.low && !grove && residents.has(this.modelAliases.get(def.id)!);
        // A zoo turn can put the infected body in the close band immediately.
        // Prepare both forms behind the loading card, including their LOD0 material.
        const zooHero =
          !this.low && crowd.animalCast && /^(infected|healthy)\.(lion|gorilla|elephant|zebra|flamingo|monkey|lioness)$/.test(def.id);
        // perf-w6: Alpha bodies draw LOD0 (heroes, and their corpses on both tiers). The Alphas arrive during play
        // (the waves); the first death baked that batch synchronously (~200 ms at low/4x CPU). Bake it while loading there too.
        const alpha =
          (alphaLooks['inf.alpha'].includes(def.asset) || alphaLooks['inf.mega-alpha'].includes(def.asset)) &&
          (residents.has(this.modelAliases.get(def.id)!) || alphaLevel);
        const planned = [...new Set(warmHero || zooHero || alpha ? ['lod0' as const, ...lods] : lods)];
        const key = crowdModelKey(def);
        this.plannedLods.set(key, planned);
        return this.staged ? [] : planned.map(lod => this.requestBatch(def, lod));
      }),
    );
  }
  /** Staged loads: the batches the opening view needs before Begin. */
  private async loadOpeningBatches(view?: View): Promise<void> {
    const crowd = this.crowd;
    // A nearby actor can die before its living LOD changes. Keep its settled
    // body tier in the loading barrier, including the director's runner
    // fallback when the opening camera contains no infected yet.
    const needed = this.neededModels(view);
    // The crash encounter appears immediately after Begin, before its entities
    // exist during loading. Prepare its regular looks and crawler as well as
    // the runner fallback so their living draws join the loading warm-up.
    for (const id of crowd.openingModels) {
      const key = this.modelAliases.get(id);
      if (key) needed.add(key);
    }
    await Promise.all(
      [...needed].map(key => {
        const def = this.definitions.get(key)!;
        // A level starts in a fight. All nearby living/death tiers belong to the
        // loading draw, rather than the first pickup/shot's background queue.
        const lods: CrowdLod[] = crowd.fullLoadingTiers
          ? this.plannedLods.get(key)!
          : [alphaLookAssets.includes(def.asset) ? 'lod0' : 'lod2'];
        return Promise.all(lods.map(lod => this.requestBatch(def, lod)));
      }),
    );
  }
  /** Same authored tiers, prepared after the first gameplay frames. Visible
   * arrivals can join these deduplicated requests ahead of the background queue. */
  startStreaming(): void {
    if (this.streaming || !this.staged) return;
    this.streaming = true;
    // update() already requests every tier as actors approach. Do not bake
    // the whole city's future Alpha wardrobe during the opening combat.
    if (this.crowd.streamOnApproach) return;
    this.streamingReady = (async () => {
      for (const [key, lods] of this.plannedLods) {
        if (this.disposed) return;
        await Promise.all(lods.map(lod => this.requestBatch(this.definitions.get(key)!, lod)));
      }
    })().catch(error => {
      if (!this.disposed) console.error(error);
    });
  }
  private requestBatch(def: CrowdDef, lod: CrowdLod): Promise<void> {
    const key = `${crowdModelKey(def)}:${lod}`;
    if (this.batches.has(key)) return Promise.resolve();
    const previous = this.pending.get(key);
    if (previous) return previous;
    const pending = this.loadBatch(def, lod).finally(() => this.pending.delete(key));
    this.pending.set(key, pending);
    return pending;
  }
  private neededModels(view?: View, radius = 64): Set<string> {
    const needed = new Set<string>(),
      player = this.world.entities.get(1)?.transform;
    const fallback = this.modelAliases.get('infected.runner');
    if (fallback) needed.add(fallback);
    this.visibility.begin(view?.camera, typeof innerHeight === 'number' ? innerHeight : 900, view?.lodCamera);
    for (const e of this.world.entities.iterate()) {
      if (
        (!e.infected && !e.civilian?.enclosureAnimal) ||
        e.hidden ||
        e.infected?.hidden ||
        (keepsLook(e) && !assetView(e.appearance?.asset)?.roleModel)
      )
        continue;
      const nearby = !player || Math.hypot(e.transform.x - player.x, e.transform.z - player.z) <= radius;
      if (!nearby && view && !this.visibility.visible(e.transform.x, e.transform.y + 0.2, e.transform.z, 3)) continue;
      const role = e.civilian?.enclosureAnimal ? `healthy.${e.civilian.enclosureAnimal}` : e.archetype;
      const variant = e.appearance?.asset ?? e.infected?.model ?? e.infected?.variant;
      const key = (variant && this.modelAliases.get(variant)) || this.modelAliases.get(role);
      if (!key) continue;
      needed.add(key);
      // alphaKey draws a typed Alpha with its own type look; the Mega keeps its id-chosen sibling.
      const look = this.alphaKey(key, e);
      if (this.definitions.has(look)) needed.add(look);
    }
    return needed;
  }
  private async loadBatch(
    def: { id: string; asset: string; windup: number; decay?: string; zoo?: true },
    lod: 'lod0' | 'lod1' | 'lod2',
  ): Promise<void> {
    const key = crowdModelKey(def),
      crowd = this.crowd;
    const role = dogCoat(def.id) ? 'dog' : def.id.startsWith('infected.') ? def.id.slice(9) : 'runner',
      asset = def.asset;
    const cpuKey = `${def.id}|${asset}|${def.decay ?? ''}|${lod}|${this.low ? 'low' : 'high'}`;
    // The retained far surface of an ordinary body is LOD2. The zebra's LOD2 (647 triangles of thin leg and flank strips, hooves
    // cut loose) read as a pile of striped shards once frozen; its permanent corpse is the 1.7k-triangle LOD1.
    const corpseLod: CrowdLod = role === 'zebra' ? 'lod1' : 'lod2';
    // Keep the selected CPU data across the async model load. The zoo can
    // evict it from the bounded cache meanwhile; a second lookup then used
    // neither the cached body nor a delivery and rebaked every Alpha.
    const prepared = preparedBatches.get(cpuKey);
    const prebuilt = !prepared ? loadSkinnedCrowdBake(asset, lod) : undefined;
    const [loaded, delivered] = await Promise.all([
      this.registry.loadAsset(asset, lod, def.decay) as Promise<Group>,
      crowd.bakedDelivery ? prebuilt : undefined,
    ]);
    await loadGate.foreground();
    // Delivered skin batches are already baked. They need foreground admission,
    // but no extra render-frame wait for CPU baking at each new horde LOD.
    if (!delivered) await loadGate.wait();
    if (this.disposed) return;
    if (loaded.userData.placeholder) throw new Error(`${asset} is required for the skinned crowd`);
    const model = loaded;
    const atlas = model.userData.assetTextureMode === 'baseColor' ? crowdTexture(model) : undefined;
    const healthy = def.id.startsWith('healthy.'),
      human = !dogCoat(def.id) && !/^(infected|healthy)\.(dog|cat|crow|lion|gorilla|elephant|zebra|flamingo|monkey|lioness)$/.test(def.id);
    const alpha = alphaLookAssets.includes(asset),
      regularAlpha = alphaLooks['inf.alpha'].includes(asset) || alphaLooks['inf.mega-alpha'].includes(asset),
      capacity = role === 'crow' ? 800 : 350;
    // Animal bosses are dark coats too: the full night figure fill turned the gorilla into a flat pale-blue blob; same Alpha value as the Mega.
    const zooBoss = !healthy && !!def.zoo;
    // The retained Alpha corpse is LOD0. Establish its own atlas binding before
    // a far batch prepares pages from that source, regardless of arrival order.
    if (crowd.sharedAlphaSurface === 'every-lod' && alpha && lod === 'lod2') {
      await this.requestBatch(def, 'lod0');
      if (this.disposed) return;
    }
    if (corpseLod === 'lod1' && lod === 'lod2') {
      await this.requestBatch(def, 'lod1');
      if (this.disposed) return;
    }
    // Level handover (10-20): the finished batch geometry (baked, merged, simplified, packed, appearance-marked) is
    // immutable CPU data that depends only on the model, LOD and tier. Reusing it across levels skips ~1 s of main-thread
    // work per level at 1x (bake + mergeVertices + marking), four times that on a throttled CPU; the scene gets clones.
    const textured = model.userData.assetTextureMode === 'baseColor';
    const infectedAtlas = textured && human && !healthy;
    const look: BatchLook = {
      def,
      lod,
      key,
      role,
      asset,
      crowd,
      atlas,
      healthy,
      human,
      alpha,
      regularAlpha,
      capacity,
      zooBoss,
      textured,
      infectedAtlas,
      corpseLod,
      model,
    };
    // Texture ownership stays with this view's registry, never the CPU geometry cache.
    const preparedKey = cpuKey;
    const baked = prepared ? this.reusePrepared(look, prepared, preparedKey) : await this.bakeBatch(look, preparedKey, delivered, prebuilt);
    if (!baked) return;
    baked.geometry.userData.crowdLod = lod;
    const { locomotion, probe } = this.batchLocomotion(model, baked, lod, asset);
    if (!baked.clip.binds || !baked.geometry.hasAttribute('_skin')) throw new Error(`${asset} is missing the v2 skinned crowd contract`);
    this.accessories?.registerSkull(asset, baked.geometry);
    const poses = new CrowdPosePalette(baked.clip, capacity, undefined, this.epoch),
      texture = poses.texture;
    const spec = this.batchSurface(look, baked, poses);
    const { tint, state } = spec;
    const { material, sharedSkin } = this.batchMaterial(look, spec, baked, poses);
    const mesh = this.batchMesh(look, spec, baked, poses, material, sharedSkin);
    Object.defineProperty(mesh, 'isInstancedMesh', { value: false, writable: true });
    mesh.userData.staticInstanceAttributes = true;
    mesh.userData.staticInstancePosition = material.positionNode;
    mesh.onAfterRender = () => probe.draw();
    this.batches.set(`${key}:${lod}`, {
      animal: !!model.getObjectByName('legFL'),
      locomotion,
      probe,
      poses,
      lod,
      role: key,
      mesh,
      state,
      tint,
      shirt: baked.shirtColor ?? new Color(1, 1, 1),
      strideScale: baked.strideScale,
      windup: def.windup,
      asset,
      texture,
      count: 0,
    });
    // Encounter models can be demanded before the background stream starts.
    // The owner skips these calls until the initial scene is prepared.
    if (this.streaming || crowd.warmBeforeStreaming) await this.warmBatch?.(mesh);
    if (this.disposed) return;
    this.add(mesh);
    await this.prepareCorpsePages(look, baked, mesh, material);
  }
  /** The batch's foot locomotion and its figure probe (animal soles for quadrupeds and the Mega). */
  private batchLocomotion(model: Group, baked: BakedBatch, lod: CrowdLod, asset: string) {
    const locomotion = new CrowdLocomotion(model, baked.clip, this.footwork);
    const probe = new CrowdFigureProbe();
    probe.lod = lod;
    probe.sole = locomotion.sole;
    if (
      model.getObjectByName('legFL') ||
      model.getObjectByName('root')?.userData.crowdQuadruped === true ||
      !!model.getObjectByName('root')?.userData.animalSoles ||
      alphaLooks['inf.mega-alpha'].includes(asset)
    )
      probe.animal(model);
    return { locomotion, probe };
  }
  /** A prepared CPU batch from an earlier level: refresh its cache slot, add the clip joints and clone its geometry. */
  private reusePrepared(look: BatchLook, prepared: PreparedBatch, preparedKey: string): BakedBatch {
    const { key, atlas, model } = look;
    if (preparedBatches.get(preparedKey) === prepared) {
      preparedBatches.delete(preparedKey);
      preparedBatches.set(preparedKey, prepared);
    }
    // The bake adds every clip part the model lacks as an empty joint at the origin; the locomotion rig expects them.
    for (const name of prepared.clip.parts)
      if (!model.getObjectByName(name)) {
        const joint = model.clone(false);
        joint.name = name;
        joint.position.set(0, 0, 0);
        model.add(joint);
      }
    model.updateMatrixWorld(true);
    const baked = {
      ...prepared,
      texture: atlas,
      geometry: cloneBatchGeometry(prepared.geometry),
      shirtColor: prepared.shirtColor?.clone(),
    };
    if (prepared.corpse && !this.corpseGeometry.has(key)) this.corpseGeometry.set(key, cloneBatchGeometry(prepared.corpse));
    if (prepared.corpseClip && !this.corpseClips.has(key)) this.corpseClips.set(key, prepared.corpseClip);
    return baked;
  }
  /** Bake (or take the shipped bake of) the batch geometry: weld, corpse source, part packing and appearance marks.
   * Null once the view is disposed. */
  private async bakeBatch(
    look: BatchLook,
    preparedKey: string,
    delivered: BakedBatch | undefined,
    prebuilt: Promise<BakedBatch | undefined> | undefined,
  ): Promise<BakedBatch | null> {
    const { lod, key, role, asset, crowd, atlas, human, alpha, textured, corpseLod, model } = look;
    // The finished geometry is cached below (preparedBatches), so the raw bake is not kept a second time.
    const args = [
      model,
      this.registry.definition(asset).animatedNodes,
      role === 'crawler',
      alphaLooks['inf.alpha'].includes(asset) ? alphaCrowdClips : undefined,
      undefined,
      true,
      textured,
    ] as const;
    const bakeStarted = performance.now();
    const shipped = delivered ?? (await prebuilt);
    const baked = shipped
      ? { ...shipped, texture: atlas }
      : crowd.yieldingBakes
        ? await bakeInfectedAsync(() => loadGate.wait(), ...args)
        : bakeInfected(...args);
    for (const name of baked.clip.parts)
      if (!model.getObjectByName(name)) {
        const joint = model.clone(false);
        joint.name = name;
        joint.position.set(0, 0, 0);
        model.add(joint);
      }
    loadMeasure(`bake:${asset}:${lod}`, bakeStarted);
    if (this.disposed) {
      baked.geometry.dispose();
      return null;
    }
    // Alphas fall onto their faces (live and frozen share the clip).
    repairDeathPoses(baked.clip, baked.geometry, { prone: alpha });
    if (crowd.yieldingBakes) {
      await loadGate.wait();
      if (this.disposed) {
        baked.geometry.dispose();
        return null;
      }
    }
    // Weld identical vertices before instanced attributes are attached, retaining
    // the authored indices through the bake: same triangles and vertex values.
    if (!shipped) {
      deinterleaveGeometry(baked.geometry);
      const indexed = mergeCrowdVertices(baked.geometry);
      baked.geometry.dispose();
      baked.geometry = indexed;
    }
    if (crowd.yieldingBakes) {
      await loadGate.wait();
      if (this.disposed) {
        baked.geometry.dispose();
        return null;
      }
    }
    let createdCorpse: BufferGeometry | null = null,
      corpseClip: BakedBatch['clip'] | undefined;
    if (lod === corpseLod) {
      const corpse = await this.bakeCorpse(look, baked);
      if (!corpse) return null;
      ({ createdCorpse, corpseClip } = corpse);
    }
    if (alpha && lod === 'lod0') {
      if (!this.corpseGeometry.has(key)) {
        const corpse = baked.geometry.clone();
        packCrowdParts(corpse);
        if (human) markCrowdAppearance(corpse);
        corpse.userData.corpseSource = this.registry.definition(asset).glb;
        this.corpseGeometry.set(key, corpse);
        this.corpseClips.set(key, baked.clip);
      }
      createdCorpse = this.corpseGeometry.get(key)!;
      corpseClip = this.corpseClips.get(key);
    }
    if (crowd.yieldingBakes) {
      await loadGate.wait();
      if (this.disposed) {
        baked.geometry.dispose();
        return null;
      }
    }
    packCrowdParts(baked.geometry);
    if (human) markCrowdAppearance(baked.geometry);
    compactCrowdGeometry(baked.geometry);
    if (createdCorpse) compactCrowdGeometry(createdCorpse);
    if (preparedKey) this.cachePrepared(preparedKey, baked, createdCorpse, corpseClip);
    return baked;
  }
  /** The permanent corpse source of the far tier: the textured body itself, the intact LOD0 of dogs, firefighters and
   * Alphas, or a clone of the baked body. Null once the view is disposed. */
  private async bakeCorpse(
    look: BatchLook,
    baked: BakedBatch,
  ): Promise<{ createdCorpse: BufferGeometry | null; corpseClip: BakedBatch['clip'] | undefined } | null> {
    let createdCorpse: BufferGeometry | null = null,
      corpseClip: BakedBatch['clip'] | undefined;
    const { def, lod, key, role, asset, atlas, human, alpha, textured } = look;
    if (atlas && human) {
      // The authored textured tier already meets its budget. Keep its UV
      // surface for both live actors and frozen permanent bodies.
      const corpse = baked.geometry.clone();
      packCrowdParts(corpse);
      corpse.userData.crowdLod = lod;
      corpse.userData.corpseSource = this.registry.definition(asset).lods?.lod2 ?? this.registry.definition(asset).glb;
      this.corpseGeometry.set(key, corpse);
      createdCorpse = corpse;
    } else {
      const intactSource = role === 'dog' || role === 'firefighter';
      if (intactSource || alpha) {
        // Dogs, industrial firefighters and Alphas retain their intact skinned LOD0.
        const cachedBody = await loadSkinnedCrowdBake(asset, 'lod0');
        const bodyModel = cachedBody ? undefined : ((await this.registry.loadAsset(asset, 'lod0', def.decay)) as Group);
        if (this.disposed) {
          baked.geometry.dispose();
          return null;
        }
        // LOD0 and LOD2 can finish in either order. Both must retain the same
        // intact source, including when a distant victim settles before a hero draw.
        const existing = alpha ? this.corpseGeometry.get(key) : undefined;
        if (existing) {
          createdCorpse = existing;
          corpseClip = this.corpseClips.get(key);
        } else {
          const body =
            cachedBody ??
            bakeInfected(bodyModel!, this.registry.definition(asset).animatedNodes, false, undefined, undefined, true, textured);
          repairDeathPoses(body.clip, body.geometry, { prone: alpha });
          if (!cachedBody) deinterleaveGeometry(body.geometry);
          const corpse = cachedBody ? body.geometry : mergeCrowdVertices(body.geometry);
          if (!cachedBody) body.geometry.dispose();
          if (this.disposed) {
            corpse.dispose();
            baked.geometry.dispose();
            return null;
          }
          corpse.userData.crowdLod = lod;
          corpse.userData.corpseSource = this.registry.definition(asset).glb;
          corpseClip = body.clip;
          this.corpseClips.set(key, corpseClip);
          packCrowdParts(corpse);
          if (human) markCrowdAppearance(corpse);
          this.corpseGeometry.set(key, corpse);
          createdCorpse = corpse;
        }
      }
      if (this.disposed) {
        baked.geometry.dispose();
        return null;
      }
      if (!alpha && !intactSource) {
        const corpse = baked.geometry.clone();
        if (this.disposed) {
          corpse.dispose();
          baked.geometry.dispose();
          return null;
        }
        packCrowdParts(corpse);
        if (human) markCrowdAppearance(corpse);
        this.corpseGeometry.set(key, corpse);
        createdCorpse = corpse;
      }
    }
    return { createdCorpse, corpseClip };
  }
  /** Keep the finished CPU batch (and its corpse) for the next level that loads the same model, LOD and tier. */
  private cachePrepared(
    preparedKey: string,
    baked: BakedBatch,
    createdCorpse: BufferGeometry | null,
    corpseClip: BakedBatch['clip'] | undefined,
  ): void {
    preparedBatches.set(preparedKey, {
      ...baked,
      texture: undefined,
      geometry: cloneBatchGeometry(baked.geometry),
      shirtColor: baked.shirtColor?.clone(),
      corpse: createdCorpse ? cloneBatchGeometry(createdCorpse) : null,
      corpseClip,
    });
    if (preparedBatches.size > preparedBatchLimit) {
      const oldest = preparedBatches.keys().next().value!;
      const old = preparedBatches.get(oldest)!;
      old.geometry.dispose();
      old.corpse?.dispose();
      preparedBatches.delete(oldest);
    }
  }
  /** The batch's instance attributes (`_state`, `_variant`, the dog coat) and the inputs of its surface graph, with the
   * key under which looks share that graph. */
  private batchSurface(look: BatchLook, baked: BakedBatch, poses: CrowdPosePalette) {
    const texture = poses.texture;
    const { def, lod, asset, crowd, healthy, human, alpha, regularAlpha, capacity, infectedAtlas } = look;
    const zooSurface = crowd.animalCast && /^(infected|healthy)\.(lion|gorilla|elephant|zebra|flamingo|monkey|lioness)$/.test(def.id);
    const sharedPose = baked.texture ? (zooSurface ? crowdTextureForDraw(poseTexture(texture), true) : poseTexture(texture)) : undefined;
    const instanceData = new InstancedInterleavedBuffer(new Float32Array(capacity * 8), 8, 1).setUsage(StreamDrawUsage);
    const tint = new InterleavedBufferAttribute(instanceData, 4, 4);
    // Pack frame, detached leg, gore mask and flash into one slot: WebGL2 guarantees 16 attributes.
    const state = new InterleavedBufferAttribute(instanceData, 4, 0);
    baked.geometry.setAttribute('_state', state);
    baked.geometry.setAttribute('_variant', tint);
    const feedbackState = attribute('_state', 'vec4'),
      parts = attribute('_parts', 'vec4'),
      variant = attribute('_variant', 'vec4');
    const opacity = feedbackState.w.div(2).floor().div(255).oneMinus();
    const inlineAccessories = baked.geometry.userData.inlineAccessories === true;
    const figureMask = inlineAccessories ? parts.w.mod(128).lessThan(8).select(1, 0) : undefined;
    // Frozen sources keep their original untagged body/head pieces and shadow reception.
    const shadowReceiver = inlineAccessories ? parts.w.greaterThanEqual(128).select(figureMask!.oneMinus(), 1) : undefined;
    // Two identical LOD1 dog surfaces differ only in their authored vertex colors.
    // Keep a default attribute even in scenes that do not load the cream coat.
    const dogPalette = asset === dogAsset && !def.decay && lod === 'lod1';
    if (dogPalette) baked.geometry.setAttribute('_dogCream', baked.geometry.getAttribute('color'));
    // Ordinary human LODs/looks share existing graph path on every level.
    // Bind each draw's pose and atlas below; graph identity must include every
    // branch that changes the surface, including healthy animals and dog coats.
    // Alpha looks/LODs use the same shader layout and bind their own atlas
    // per draw. A new hero look must not build this graph during the charge.
    // A level keeps its existing intermediate-band sharing policy.
    const ordinarySurface = regularInfectedModels.some(model => model === asset);
    const sharedAlpha = !!crowd.sharedAlphaSurface && alpha,
      everyLodAlpha = crowd.sharedAlphaSurface === 'every-lod';
    const sharedSurface =
      ((crowd.sharedHumanSurface || ordinarySurface) && infectedAtlas) || zooSurface || (sharedAlpha && (everyLodAlpha || lod === 'lod1'));
    // Zoo joint names and atlas widths are data addressed through integer
    // texels. They do not change the skinning graph; each draw binds its rig.
    const rigKey = zooSurface ? 'zoo' : baked.clip.parts.join('|');
    // The heavy silhouettes carry their own night fill (set as material uniforms below): they must not borrow another look's shader state.
    const nightFill = assetView(asset)?.nightFill ?? 'plain';
    const materialKey =
      sharedSurface && baked.texture
        ? `${rigKey}:${zooSurface ? asset : poses.bindRow}:${baked.doubleSided}:${inlineAccessories}:${asset.startsWith('npc.')}:${baked.geometry.hasAttribute('_skin')}:${human}:${healthy}:${infectedAtlas}:${dogPalette}:${regularAlpha}${crowd.nightFillKey ? `:${nightFill}` : ''}`
        : undefined;
    return {
      zooSurface,
      sharedPose,
      tint,
      state,
      feedbackState,
      parts,
      variant,
      opacity,
      inlineAccessories,
      figureMask,
      shadowReceiver,
      dogPalette,
      sharedAlpha,
      everyLodAlpha,
      materialKey,
    };
  }
  /** The batch material: the shared graph of its key, or a new one (albedo, glow, shading, coverage, skinning). */
  private batchMaterial(look: BatchLook, spec: BatchSurface, baked: BakedBatch, poses: CrowdPosePalette) {
    const { materialKey, sharedPose } = spec;
    let sharedSkin = materialKey ? this.sharedSkinMaterials.get(materialKey) : undefined;
    let material = sharedSkin?.material,
      surfaceAtlas = sharedSkin?.atlas;
    if (!material) {
      const color = this.surfaceColor(look, spec, baked);
      surfaceAtlas = color.surfaceAtlas;
      const glow = this.surfaceGlow(look, spec, color);
      material = this.surfaceMaterial(look, spec, color, glow);
      this.surfaceMask(material, spec, baked, glow, color, look.healthy);
      this.surfaceSkinning(material, spec, poses, color);
      if (materialKey && sharedPose && surfaceAtlas) {
        sharedSkin = { material, pose: sharedPose, atlas: surfaceAtlas };
        this.sharedSkinMaterials.set(materialKey, sharedSkin);
      }
    }
    return { material, sharedSkin };
  }
  /** The surface albedo: palette and atlas colours, the sick NPC skin, the eye mask and the gorilla's fur. */
  private surfaceColor(look: BatchLook, spec: BatchSurface, baked: BakedBatch) {
    const { asset, atlas, healthy, human, zooBoss, textured, infectedAtlas } = look;
    const { zooSurface, feedbackState, parts, variant, dogPalette } = spec;
    const paletteColor = textured
      ? parts.y
          .equal(-4)
          .or(parts.y.equal(-5))
          .or(parts.y.lessThanEqual(-10))
          .select(crowdAppearanceColor(true), attribute('color', 'vec3'))
      : dogPalette
        ? variant.x.mod(2).greaterThan(0.5).select(attribute('_dogCream', 'vec3'), attribute('color', 'vec3'))
        : human
          ? crowdAppearanceColor(true)
          : attribute('color', 'vec3');
    const atlasUV = attribute('uv', 'vec2');
    const sourceAtlas =
      atlas && !infectedAtlas
        ? zooSurface
          ? crowdTextureForDraw(sampleTexture(atlas, atlasUV))
          : sampleTexture(atlas, atlasUV)
        : undefined;
    const sourceColor = sourceAtlas
      ? paletteColor.mul(mix(vec3(1), sourceAtlas.rgb, parts.y.equal(-4).or(parts.y.equal(-5)).or(parts.y.lessThanEqual(-10)).select(0, 1)))
      : paletteColor;
    // Keep the infected eye swatch out of the lit albedo. A bounded red
    // emitter avoids the pink centres from luminance-normalized swatches.
    // Read channels off the vec4 sample, never off its .rgb view: Tint (Dawn/Metal) fails to
    // lower a chained swizzle (`sample.xyz.x`) and the whole pipeline is dropped (hotfix-16).
    const texelSample = infectedAtlas && baked.texture ? sampleTexture(baked.texture, uv()) : undefined;
    const surfaceAtlas = texelSample ?? sourceAtlas;
    const region = texelSample ? crowdRegionOf(texelSample, uv()) : undefined;
    const texel = texelSample ? crowdRegionTint(texelSample.rgb, region!, true) : undefined;
    const capSurface = parts.w.greaterThanEqual(1024);
    const painted = texel
      ? mix(
          sourceColor,
          texel.pow(0.85).mul(mix(vec3(1), sourceColor, 0.08)),
          parts.y.equal(-4).or(parts.y.equal(-5)).or(parts.y.lessThanEqual(-10)).select(0, parts.w.mod(128).lessThan(8).select(1, 0)),
        )
      : sourceColor;
    const sick = vec3(luminance(painted)).mul(vec3(0.62, 0.75, 0.51));
    const surface = asset.startsWith('npc.')
      ? mix(
          painted,
          sick,
          texelSample
            ? parts.y
                .equal(-11)
                .select(
                  1,
                  crowdRegionSkin(region!, () => paintedSkinMask(texelSample)),
                )
                .mul(0.85)
            : parts.y.equal(-1).select(0.85, 0),
        )
      : painted;
    // The approved atlas has bright orange/red eye paint. Restrict the mask to the head,
    // so the red tie and blood never emit. White teeth and pale skin fail the saturation gate.
    const albedo = capSurface.select(vec3(0.4508, 0.006, 0.0137), surface);
    const eyeDisc = parts.z.greaterThan(1.5);
    const eyeRadius = uv().sub(0.5).mul(2).length();
    const eye = texelSample
      ? eyeDisc
          .or(
            texelSample.r
              .greaterThan(0.5)
              .and(texelSample.g.lessThan(texelSample.r.mul(0.65)))
              .and(texelSample.b.lessThan(0.2))
              .and(parts.z.greaterThan(0.5)),
          )
          .select(1, 0)
      : healthy
        ? parts.z.min(1).mul(feedbackState.z)
        : parts.z.min(1);
    const animal = asset.replace(/^inf\./, '').replace(/^infected\./, '');
    // The baked colours retain their blue-grey/white identity under the game's
    // cool key: trade some directional light for a small neutral cloth bounce.
    const authoredBase = healthy
      ? mix(albedo, vec3(0.26, 0.3, 0.22), feedbackState.z.mul(0.4))
      : mix(infectedAtlas ? albedo.mul(0.65) : albedo, vec3(0), eye);
    // The gorilla's authored atlas is green-grey. Restore a dark, warm-neutral fur read
    // under zoo moonlight while retaining its local value changes and shadows.
    // Keep red wound pixels saturated so exposed tissue reads at game zoom.
    const base =
      zooBoss && animal === 'gorilla'
        ? mix(
            authoredBase,
            vec3(luminance(authoredBase)).mul(vec3(0.72, 0.68, 0.61)),
            albedo.r
              .greaterThan(albedo.g.mul(1.5))
              .and(albedo.r.greaterThan(albedo.b.mul(1.5)))
              .select(0, 0.88),
          )
        : authoredBase;
    return { albedo, base, eye, eyeDisc, eyeRadius, capSurface, animal, surfaceAtlas };
  }
  /** Emission: burning eyes, the hue-keeping night fill, the hit flash and the charred look. */
  private surfaceGlow(look: BatchLook, spec: BatchSurface, { albedo, base, eye, eyeDisc, eyeRadius, animal }: SurfaceColor) {
    const { def, healthy, regularAlpha, zooBoss, infectedAtlas } = look;
    const { feedbackState, variant, figureMask } = spec;
    const emission = healthy
      ? attribute('color', 'vec3')
          .div(luminance(attribute('color', 'vec3')).max(0.25))
          .mul(1.2)
      : infectedAtlas
        ? vec3(1, 0.04373, 0.02843)
            .mul(eyeDisc.select(eyeRadius.smoothstep(1, 0.15).mul(3).add(3), 3))
            .mul(regularAlpha ? 2 : 1)
        : vec3(3, 0.25, 0.22).mul(zooBoss ? 2 : 1);
    // Alpha eyes burn twice as bright as an ordinary infected's (night-readable 'this one is tough' cue).
    // alpha-white: the hit flash brightens the figure's own colours (glow ~ albedo x strength, about x2 on a
    // night-lit body at the 0.45 peak), easing off on pale swatches (bone, teeth) so they do not clip to white.
    // A flat white add (0.45 on every channel, then bloom) turned the dark Alpha into a grey-white mass; any
    // white constant still dominates its near-black albedo.
    // Alphas have authored bruised skin and dark outfits. The ordinary crowd's
    // additive atlas/figure fills washed those swatches pale lavender at night.
    // Zoo animal bosses (tan lion/lioness, pink flamingo) read grey-blue at night: lift their own hue as a
    // luminance-normalised fill so the coat colour survives the cool key at zoom 1.5.
    // Keep a luminance-normalised coat hue; the material key preserves each species
    // when its night fill and fur response differ.
    const coatLum = luminance(albedo).max(0.2);
    const animalHue = mix(vec3(luminance(albedo)), albedo, 1.5)
      .max(0)
      .div(coatLum);
    // Keep species identity without washing out the coat's directional shading. Dark gorillas
    // need no flat bounce; the zebra's white stripes already read under moonlight, while the
    // tan cats retain a smaller hue-preserving lift for low quality's simpler lighting.
    const animalFill = animal === 'lion' || animal === 'lioness' ? 0.1 : animal === 'zebra' ? 0.025 : animal === 'gorilla' ? 0.015 : 0.12;
    const atlasFill = zooBoss
      ? animalHue.mul(animalFill).mul(eye.oneMinus())
      : healthy && def.zoo
        ? animalHue.mul(0.12)
        : infectedAtlas
          ? albedo.mul(regularAlpha ? 0.04 : 0.18).mul(eye.oneMinus())
          : vec3(0);
    // Flash 0..1 is the ordinary hit pulse; 1..2 marks an arena boss hit: a plain additive warm-white lift, since the
    // base*(1-base) pulse above is nearly invisible on dark animal coats.
    const flashValue = feedbackState.w.mod(2),
      bossFlash = flashValue.sub(1).max(0);
    const charred = variant.x.greaterThanEqual(1024);
    const glow = emission
      .mul(eye)
      .add(atlasFill)
      .add(
        flashValue
          .lessThan(1)
          .select(flashValue, 0)
          .mul(base.mul(base.oneMinus().mul(1.1)))
          .add(vec3(0.6, 0.54, 0.48).mul(bossFlash))
          .mul(figureMask ?? 1),
      )
      .mul(charred.select(0, 1));
    const charredBase = charred.select(vec3(0.025, 0.023, 0.019), base);
    return { glow, charred, charredBase };
  }
  /** The lit material with its moonlit rim and the night-fill uniforms of heavy looks, Alphas and zoo bosses. */
  private surfaceMaterial(look: BatchLook, spec: BatchSurface, { eye }: SurfaceColor, { glow, charred, charredBase }: SurfaceGlow) {
    const { asset, healthy, human, regularAlpha, zooBoss } = look;
    const { figureMask, shadowReceiver } = spec;
    const material =
      this.shading?.shaded(
        charredBase,
        glow,
        undefined,
        undefined,
        undefined,
        healthy ? undefined : eye.mul(charred.select(0, 1)),
        figureMask,
        shadowReceiver,
        healthy ? undefined : float(1),
      ) ?? Object.assign(new MeshLambertNodeMaterial({ vertexColors: false }), { colorNode: charredBase, emissiveNode: glow });
    // E25 night readability: crowd silhouettes take the preset's moonlit rim.
    livingStencil(material);
    // Alphas carry a stronger moonlit outline than the crowd, so the bigger silhouette reads at night.
    // Broad football armor panels lose their directional shading under full moon fill (s35-l10stack).
    if (material instanceof PaletteMaterial) {
      const nightFill = assetView(asset)?.nightFill,
        nightHeavy = nightFill !== undefined;
      material.animalNightRead.value = zooBoss ? 1 : 0;
      material.figureRim.value = zooBoss ? 2 : regularAlpha ? 0.7 : 0.25;
      material.figureFillNeutral.value = zooBoss || (human && !healthy && !regularAlpha) ? 1 : 0;
      material.figureFill.value = zooBoss
        ? 0.08
        : regularAlpha || nightFill === 'armored'
          ? 0.25
          : nightHeavy
            ? 0.55
            : human && !healthy
              ? 0.25
              : 1;
    }
    return material;
  }
  /** Coverage: the screen-door fade, the fire crumble, inline accessories, the eye discs and the face sides. */
  private surfaceMask(
    material: CrowdMaterial,
    spec: BatchSurface,
    baked: BakedBatch,
    { charred }: SurfaceGlow,
    { eyeDisc, eyeRadius }: SurfaceColor,
    healthy: boolean,
  ): void {
    const { feedbackState, parts, opacity, inlineAccessories } = spec;
    // The Alpha-sized Mega retains its silhouette at contact, like a regular Alpha.
    // Instances cannot be sorted independently in the transparent render list.
    // A shared 4x4 screen-door threshold keeps every surface of a corpse at
    // a pixel together, unlike a 3D hash that exposes its deeper body parts.
    // Living actors keep every pixel; discarded pixels never write depth.
    const pixel = screenCoordinate.xy.floor();
    const bayer2 = (p: typeof pixel) => p.x.mod(2).mul(2).add(p.y.mod(2).mul(3)).mod(4);
    const threshold = bayer2(pixel)
      .mul(4)
      .add(bayer2(pixel.div(2).floor()))
      .add(0.5)
      .div(16);
    // Fire deaths lose irregular model-space chunks as they sink. The
    // ordinary fade keeps its stable screen-door coverage.
    const cell = positionGeometry.mul(5).floor();
    const crumbleThreshold = cell.x.mul(12.9898).add(cell.y.mul(78.233)).add(cell.z.mul(37.719)).sin().mul(43758.5453).fract();
    const coverage = opacity.greaterThan(charred.select(crumbleThreshold, threshold));
    const livingMask = inlineAccessories ? coverage.and(frontFacing.or(parts.w.mod(128).lessThan(8))) : coverage;
    material.maskNode = livingMask;
    if (baked.texture) {
      const discMask = eyeDisc
        .not()
        .or(eyeRadius.lessThanEqual(1).and(healthy ? feedbackState.z.greaterThan(0.01) : float(1).greaterThan(0)));
      material.userData.frozenSurfaceMask = discMask;
      material.maskNode = livingMask.and(discMask);
    }
    material.depthTest = material.depthWrite = true;
    material.side = baked.doubleSided ? DoubleSide : FrontSide;
  }
  /** GPU skinning from the pose atlas (bind row per zoo draw), limb and cap cuts, headwear and per-vertex normals. */
  private surfaceSkinning(material: CrowdMaterial, spec: BatchSurface, poses: CrowdPosePalette, { capSurface }: SurfaceColor): void {
    const texture = poses.texture;
    const { zooSurface, sharedPose, feedbackState, parts, variant } = spec;
    const outgoing = variant.w.div(2).floor(),
      weight = variant.w.mod(2);
    // Bind rows depend on clip length/capacity, not shader structure. Zoo
    // draws select their own row through the same object update as textures.
    const bindRow = zooSurface
      ? uniform(poses.bindRow).onObjectUpdate(({ object }) => crowdSurfaceBindings.get((object as Mesh).geometry)?.bindRow ?? poses.bindRow)
      : poses.bindRow;
    const matrix: TslNode<'mat4'> = skinnedCrowdMatrix(sharedPose ?? texture, parts.x, feedbackState.x, outgoing, weight, bindRow);
    const column = (offset: number) => attribute(`_crowd${offset / 4}`, 'vec4');
    const instance = mat4(column(0), column(4), column(8), column(12));
    material.positionNode = instance.mul(matrix.mul(vec4(positionGeometry, 1))).xyz;
    {
      const cut = uint(feedbackState.z).bitOr(uint(feedbackState.y.greaterThan(0.5).select(4, 0)));
      const triangle = varying(uint(attribute('_skin', 'vec4').w.floor()), 'crowdTriangleCut');
      const capIndex = parts.w.round().sub(1024);
      const capBit = uint(
        capIndex
          .equal(0)
          .select(
            16,
            capIndex.equal(1).select(1, capIndex.equal(2).select(2, capIndex.equal(5).select(4, capIndex.equal(6).select(8, 0)))),
          ),
      );
      const retained = capSurface.select(capBit.bitAnd(cut).notEqual(0), triangle.bitAnd(cut).equal(0));
      material.maskNode = (material.maskNode as TslNode<'bool'>).and(retained).and(crowdHeadwearVisibility().greaterThan(0.5));
    }
    // Skinned bodies: the joint ids and weights vary inside a seam triangle. Evaluate the normal per vertex (a fragment-stage
    // normalNode would interpolate packed joint ids into unrelated or out-of-range atlas rows: NaN normals, black bloom blocks).
    const normal = instance.mul(matrix.mul(vec4(normalGeometry, 0))).xyz.transformDirection(cameraViewMatrix);
    material.normalNode = skinnedWoundNormal(varying(normal, 'skinnedCrowdNormal'));
  }
  /** The instanced mesh of the batch (or the reserved hero slot): atlas accounting, per-draw matrix and surface binding. */
  private batchMesh(
    look: BatchLook,
    spec: BatchSurface,
    baked: BakedBatch,
    poses: CrowdPosePalette,
    material: CrowdMaterial,
    sharedSkin: SharedSkin | undefined,
  ) {
    const texture = poses.texture;
    const { lod, key, role, human, alpha, capacity, corpseLod } = look;
    const { sharedPose, inlineAccessories, sharedAlpha, everyLodAlpha } = spec;
    const slot = lod === 'lod0' ? this.heroSlots.get(key) : undefined;
    interleaveTexturedCrowd(baked.geometry);
    const mesh = slot ?? new InstancedMesh(baked.geometry, material, capacity);
    mesh.userData.preRenderTextures = [texture, ...(baked.texture ? [baked.texture] : [])];
    // Material.copy serializes enumerable metadata; compressed textures are live GPU resources.
    Object.defineProperty(material.userData, 'preRenderTextures', {
      value: baked.texture ? [baked.texture] : [],
      writable: true,
      configurable: true,
      enumerable: false,
    });
    if (baked.texture) {
      const image = baked.texture.image as { width: number; height: number };
      let w = image.width,
        h = image.height,
        bytes = 0;
      while (true) {
        bytes += w * h * 4;
        if (w === 1 && h === 1) break;
        w = Math.max(1, w >> 1);
        h = Math.max(1, h >> 1);
      }
      mesh.userData.crowdAtlas = { id: baked.texture.uuid, width: image.width, height: image.height, decodedBytesWithMips: bytes };
    }
    mesh.instanceMatrix.setUsage(StreamDrawUsage);
    if (slot) {
      mesh.geometry.dispose();
      (mesh.material as MeshLambertNodeMaterial).dispose();
      mesh.geometry = baked.geometry;
      mesh.material = material;
      this.heroSlots.delete(key);
    }
    mesh.userData.preRenderSolo = true;
    mesh.receiveShadow = inlineAccessories;
    mesh.name = key;
    mesh.frustumCulled = false;
    mesh.count = 0;
    // E17's explicit instance * part transform order.
    const matrices = new InstancedInterleavedBuffer(mesh.instanceMatrix.array, 16, 1).setUsage(StreamDrawUsage);
    let bindSurface = () => {
      if (sharedPose) sharedPose.value = texture;
    };
    mesh.onBeforeRender = () => {
      bindSurface();
      matrices.version = mesh.instanceMatrix.version;
      matrices.clearUpdateRanges();
      matrices.addUpdateRange(0, mesh.count * 16);
    };
    // Bind the current batch's matrices per draw, as CivilianCrowd does. Captured
    // buffer nodes can keep a retired LOD's GPU buffer in a shared shader state.
    for (let i = 0; i < 4; i++) baked.geometry.setAttribute(`_crowd${i}`, new InterleavedBufferAttribute(matrices, 4, i * 4));
    if (sharedSkin && baked.texture) {
      // Each living or frozen draw binds its own pose and colour atlas.
      const binding = sharedSkin,
        atlas = baked.texture;
      bindSurface = () => {
        binding.pose.value = texture;
        binding.atlas.value = atlas;
      };
      const surface = { bind: bindSurface, textures: [atlas], pose: texture, bindRow: poses.bindRow };
      crowdSurfaceBindings.set(mesh.geometry, surface);
      const body = this.corpseGeometry.get(key);
      if (
        body &&
        (!sharedAlpha || (everyLodAlpha && lod === 'lod0')) &&
        (lod === corpseLod || human || alpha || role === 'dog' || role === 'firefighter')
      )
        crowdSurfaceBindings.set(body, surface);
      // A frozen zoo-animal corpse keeps the surface of its source LOD (own UV layout and atlas). Every other LOD's
      // batch used to rebind the corpse to its own atlas as it loaded (the first zebra seen up close), so settled zebras sampled
      // stripes from the wrong atlas and read as a pile of scrambled triangles. Only the source LOD's batch binds it.
    }
    return mesh;
  }
  /** Static corpse pages of the batch (far deaths, the Alpha body, near detail), warmed when the level asks. */
  private async prepareCorpsePages(look: BatchLook, baked: BakedBatch, mesh: InstancedMesh, material: CrowdMaterial): Promise<void> {
    const { lod, key, role, asset, crowd, human, alpha } = look;
    const corpsePages = new Set<InstancedMesh>();
    // Ordinary deaths use the retained far surface; Alphas keep the authored body. Warm in
    // every combat scene so the first settled blast victims cannot link it
    // synchronously during play. Waiting for this batch also guarantees the
    // intact corpse geometry exists before the loading draw.
    if (lod === 'lod2' || (alpha && lod === 'lod0')) {
      // The Mega falls face down like the Alpha. Its side fall read as a red lump at the game camera; prone,
      // the splayed legs, arms and spine ridge read as a fallen giant.
      const deaths: (typeof infectedClips)[number][] = alpha ? ['death-back'] : role === 'crawler' ? ['death-side'] : [...corpsePoses];
      const source = this.corpseGeometry.get(key) ?? mesh.geometry.userData.inlineBody ?? mesh.geometry,
        corpseClip = this.corpseClips.get(key) ?? baked.clip;
      for (const death of deaths) {
        const frame = infectedClips.indexOf(death) * framesPerClip + framesPerClip - 1;
        corpsePages.add(this.staticCorpses.prepare(`${key}:${death}:0`, source, material, corpseClip, frame));
      }
    }
    if (lod === 'lod1' && (regularInfectedModels.some(id => id === asset) || (crowd.humanCorpseDetail && human && !alpha)))
      for (const death of corpsePoses) {
        const frame = infectedClips.indexOf(death) * framesPerClip + framesPerClip - 1;
        corpsePages.add(this.staticCorpses.prepare(`${key}:${death}:0:near`, mesh.geometry, material, baked.clip, frame, true));
      }
    // A streamed actor's static corpse pages are siblings of its living batch.
    // Warm them after preparation; warming only `mesh` leaves the first settled
    // body to compile its corpse_* palette graph during gameplay.
    // A first dead animal/Alpha linked its corpse_* graph mid-fight (a 130-230 ms frame at the first kill).
    if (crowd.warmCorpsePages) {
      for (const page of corpsePages) {
        if (this.disposed) return;
        await this.warmBatch?.(page);
      }
    }
  }
  private modelKey(id: string): string | undefined {
    const key = this.modelAliases.get(id);
    return key && this.definitions.has(key) ? key : undefined;
  }
  /** An Alpha drawn with its default model takes one of the sibling looks (same rig and size). An explicit model override keeps its asset.
   * A humanoid Alpha always wears its type's look
   * (alphaTypes[type].look; untyped Alphas are Brutes), never an id-chosen sibling, so the slim suit (the Leaper) cannot land on a Brute. */
  private alphaKey(
    key: string,
    e: { id: number; infected?: { model?: string; variant?: string; alphaType?: keyof typeof alphaTypes } },
  ): string {
    // Naming the shipped asset on purpose (Scene Lab `look.model`, probes) keeps that exact look; the role default and the sim's Mega vary.
    if (e.infected?.model) return key;
    if (alphaLooks['inf.alpha'].includes(this.definitions.get(key)?.asset ?? key)) {
      const typed = alphaTypes[e.infected?.alphaType ?? 'brute'].look;
      return this.modelKey(typed) === typed ? typed : key;
    }
    if (e.infected?.variant === alphaAsset) return key;
    const look = alphaLook(key, e.id);
    return look !== key && this.modelKey(look) === look ? look : key;
  }
  async ready(): Promise<void> {
    // The background plan admits models sequentially. Waiting only for pending
    // requests misses later models that the same queue has already scheduled.
    await this.streamingReady;
    await Promise.all(this.pending.values());
  }
  update(view?: View, alpha = 1): void {
    this.beginFrame(view, alpha);
    const player = this.world.entities.get(1)!;
    const focus = view?.cameraTarget ?? player.transform;
    if (view)
      this.frustum.setFromProjectionMatrix(this.projection.multiplyMatrices(view.camera.projectionMatrix, view.camera.matrixWorldInverse));
    this.visibility.begin(view?.camera, typeof innerHeight === 'number' ? innerHeight : 900, view?.lodCamera);
    const heroDrawBudget = this.selectHeroes(view, focus);
    // Dense mixed crowds trade a few dog triangles for one fewer draw, retaining
    // both authored coats and the exact higher-detail LOD1 surfaces/poses.
    const shareDogs = this.sharedDogCoats && heroDrawBudget === 0 && this.rolePixels.has('inf.dog') && this.rolePixels.has('inf.dog.cream');
    for (const e of this.figures) this.drawFigure(e, view, alpha, focus, this.heroIds, shareDogs);
    this.finishFrame(view, player);
  }
  /** Frame start: stream the models the view needs, reset the batches and pools, refresh hit feedback. */
  private beginFrame(view: View | undefined, alpha: number): void {
    const streamFocus = view?.cameraTarget ?? this.world.entities.get(1)?.transform;
    if (
      this.staged &&
      this.streaming &&
      (this.streamRevision !== this.world.entities.revision ||
        (streamFocus && Math.hypot(streamFocus.x - this.streamX, streamFocus.z - this.streamZ) >= 4))
    ) {
      this.streamRevision = this.world.entities.revision;
      if (streamFocus) {
        this.streamX = streamFocus.x;
        this.streamZ = streamFocus.z;
      }
      for (const key of this.neededModels(view)) {
        const def = this.definitions.get(key);
        if (def) for (const lod of this.plannedLods.get(key) ?? []) void this.requestBatch(def, lod);
      }
    }
    this.deadFeet.clear();
    this.staticCorpses.begin(
      id => this.world.entities.get(id),
      e => this.corpsePosition(e, e.infected!.deadAt),
    );
    // Membership changes cover pooled ID reuse, checkpoint restore and streamed unload.
    // Frozen figures stay in StaticCorpses; the animated passes need only the rest.
    if (this.entityRevision !== this.world.entities.revision || this.frozenRevision !== this.staticCorpses.revision) {
      this.figures.length = 0;
      for (const e of this.world.entities.iterate()) if (!e.corpse || !this.staticCorpses.has(e.id)) this.figures.push(e);
      this.entityRevision = this.world.entities.revision;
      this.frozenRevision = this.staticCorpses.revision;
    }
    for (const batch of this.batches.values()) {
      batch.count = 0;
      batch.probe.begin();
    }
    this.footwork.begin(Math.max(0, this.world.tick + alpha - 1) / 60);
    this.shadows.count = 0;
    this.caps.count = 0;
    this.nails.count = 0;
    this.ashHeaps.count = 0;
    this.ashBones.count = 0;
    this.texturedCaps = 0;
    this.k9Vest?.begin(this.world);
    for (const [id, feedback] of this.feedback) {
      const e = this.world.entities.get(id);
      if (!e?.combat || e.hidden || e.infected?.hidden) this.feedback.delete(id);
      else if (e.health.current > 0) feedback.mask = 0;
    }
  }
  /** Close-detail selection: the nearest visible heroes (LOD0) within the draw budget, near bodies (LOD1) and one
   * background tier per role; returns the hero draw budget left. */
  private selectHeroes(view: View | undefined, focus: { x: number; z: number }): number {
    const heroes = this.heroIds;
    this.previousHeroes.clear();
    for (const id of heroes) this.previousHeroes.add(id);
    heroes.clear();
    this.nearest.length = 0;
    this.rolePixels.clear();
    this.nearBodies.length = 0;
    this.nearIds.clear();
    const dense = !this.low && (this.world.infected?.active.length ?? 0) >= denseCrowdLod2;
    for (const e of this.figures) {
      if (
        (e.faction !== 'infected' && !e.civilian?.enclosureAnimal) ||
        !e.combat ||
        e.hidden ||
        e.infected?.hidden ||
        !!infectedTraits(e.archetype)?.flock ||
        e.corpse ||
        (keepsLook(e) && !assetView(e.appearance?.asset)?.roleModel)
      )
        continue;
      if (e.health.current <= 0 && this.world.tick - (e.infected?.deadAt ?? 0) >= this.corpseTicks) continue;
      const distance = Math.hypot(e.transform.x - focus.x, e.transform.z - focus.z);
      if (distance > this.cullDistance) continue;
      const variant = e.appearance?.asset ?? e.infected?.model ?? e.infected?.variant;
      const role =
        this.modelKey(e.civilian?.enclosureAnimal ? `healthy.${e.civilian.enclosureAnimal}` : e.archetype) ??
        this.modelKey('infected.runner')!;
      const key = this.alphaKey((variant && this.modelKey(variant)) || role, e);
      const d = this.registry.definition(this.definitions.get(key)!.asset).dimensions;
      if (!this.visibility.visible(e.transform.x, e.transform.y - 0.7 + d.y / 2, e.transform.z, Math.hypot(d.x, d.y, d.z) / 2 + 0.75))
        continue;
      const standing = standingHumans.has(e.archetype) && !e.infected?.legLost;
      const pixels = this.visibility.pixels(
        e.transform.x,
        e.transform.y,
        e.transform.z,
        standing ? Math.max(d.y, crowdStandingLodHeight) : d.y,
      );
      this.rolePixels.set(key, Math.max(this.rolePixels.get(key) ?? 0, pixels));
      if ((this.low || dense) && crowdLod(pixels, this.footBands.get(e.id)) === 'lod1') this.nearBodies.push({ id: e.id, distance });
      if (this.low && !infectedTraits(e.archetype)?.alpha) continue;
      if (distance > (this.previousHeroes.has(e.id) ? 13 : 12)) continue;
      const hero = !view || pixels > (this.heroBands.get(e.id) ? 164 : 196);
      this.heroBands.set(e.id, hero);
      if (!hero) continue;
      // Hold an existing hero until a replacement is clearly closer.
      const score = distance - (this.previousHeroes.has(e.id) ? 0.75 : 0);
      let at = 0;
      while (at < this.nearest.length && this.nearest[at].distance <= score) at++;
      if (at < 8) {
        this.nearest.splice(at, 0, { id: e.id, distance: score, role: key });
        if (this.nearest.length > 8) this.nearest.pop();
      }
    }
    // Bound phone geometry while retaining near detail for the closest sixteen bodies.
    this.nearBodies.sort((a, b) => a.distance - b.distance || a.id - b.id);
    for (const body of this.nearBodies.slice(0, this.low ? 16 : denseNearLod1)) this.nearIds.add(body.id);
    // One background tier per role protects the largest visible silhouette and
    // avoids a third active draw for every archetype in a mixed horde.
    for (const [role, pixels] of this.rolePixels) this.roleLods.set(role, crowdLod(pixels, this.roleLods.get(role)));
    // Variant batches consume the same E07 draw budget as archetypes. Keep the four fixed effects in reserve;
    // dense mixed hordes use LOD1 instead of adding an extra LOD0 draw for every near model.
    const heroRoles = new Set<string>(),
      heroDrawBudget = Math.max(0, 30 - 4 - this.rolePixels.size);
    for (const e of this.nearest)
      if (heroRoles.has(e.role) || heroRoles.size < heroDrawBudget) {
        heroes.add(e.id);
        heroRoles.add(e.role);
      }
    return heroDrawBudget;
  }
  /** Frame end: static corpse detail and culling, instance counts and buffer update ranges. */
  private finishFrame(view: View | undefined, player: EntitySnapshot): void {
    this.staticCorpses.updateDetail(player.transform, !this.low || this.crowd.humanCorpseDetail);
    if (view) this.staticCorpses.cull(this.frustum);
    for (const batch of this.batches.values()) {
      batch.mesh.count = batch.count;
      batch.mesh.visible = batch.count > 0;
      if (batch.count) {
        batch.mesh.instanceMatrix.clearUpdateRanges();
        batch.mesh.instanceMatrix.addUpdateRange(0, batch.count * 16);
        batch.mesh.instanceMatrix.needsUpdate = true;
        const data = batch.state.data;
        data.clearUpdateRanges();
        data.addUpdateRange(0, batch.count * data.stride);
        data.needsUpdate = true;
      }
    }
    this.caps.visible = this.caps.count > 0;
    this.shadows.visible = this.shadows.count > 0;
    this.nails.visible = this.nails.count > 0;
    for (const mesh of [this.ashHeaps, this.ashBones]) {
      mesh.visible = mesh.count > 0;
      if (mesh.count) mesh.instanceMatrix.needsUpdate = true;
    }
    if (this.ashHeaps.instanceColor && this.ashHeaps.count) this.ashHeaps.instanceColor.needsUpdate = true;
    if (this.nails.count) {
      this.nails.instanceMatrix.clearUpdateRanges();
      this.nails.instanceMatrix.addUpdateRange(0, this.nails.count * 16);
      this.nails.instanceMatrix.needsUpdate = true;
    }
    if (this.caps.count) {
      this.caps.instanceMatrix.clearUpdateRanges();
      this.caps.instanceMatrix.addUpdateRange(0, this.caps.count * 16);
      this.caps.instanceMatrix.needsUpdate = true;
    }
    if (this.shadows.count) {
      this.shadows.instanceMatrix.clearUpdateRanges();
      this.shadows.instanceMatrix.addUpdateRange(0, this.shadows.count * 16);
      this.shadows.instanceMatrix.needsUpdate = true;
    }
  }
  /** One infected (or zoo animal) figure of the frame: pin, ash, kept look, then its batch, clip, pose and instance. */
  private drawFigure(
    e: EntitySnapshot,
    view: View | undefined,
    alpha: number,
    focus: { x: number; z: number },
    heroes: ReadonlySet<number>,
    shareDogs: boolean,
  ): void {
    if (e.id === 1 || (e.faction !== 'infected' && !e.civilian?.enclosureAnimal) || !e.combat) return;
    if (e.corpse && this.staticCorpses.has(e.id)) return;
    const distance = Math.hypot(e.transform.x - focus.x, e.transform.z - focus.z);
    if (
      e.hidden ||
      e.infected?.hidden ||
      (!view && distance > this.cullDistance && !e.corpse) ||
      (e.infected?.state === 'dead' && this.world.tick - e.infected.deadAt > this.corpseTicks)
    )
      return;
    const figure = e as CrowdFigure;
    this.drawPin(e);
    const ashProgress = this.drawAsh(e);
    if (ashProgress === null || this.drawKeptLook(e)) return;
    const pick = this.figureBatch(figure, view, heroes, shareDogs);
    if (!pick) return;
    const state = this.figureState(figure, pick, alpha, distance);
    const clip = this.figureClip(figure, pick, state);
    const animal = this.animalClip(figure, pick, state, clip.clip, clip.heavy);
    const phase = this.figurePhase(figure, pick, state, clip, animal);
    const place = this.figurePlace(figure, pick, state, animal, phase, alpha);
    const flock = !!infectedTraits(e.archetype)?.flock;
    if (flock) this.drawFlock(figure, pick, state, animal, phase, place);
    else if (!this.drawBody(figure, distance, ashProgress, pick, state, clip, animal, phase, place)) return;
    if (!flock) {
      this.transform.makeTranslation(
        e.transform.x,
        (this.world.districts?.groundHeight(e.transform.x, e.transform.z) ?? 0) + 0.018,
        e.transform.z,
      );
      this.shadows.setMatrixAt(this.shadows.count++, this.transform);
    }
  }
  /** A nailed (pinned) infected shows the nail in its chest. */
  private drawPin(e: EntitySnapshot): void {
    if (
      e.health.current > 0 &&
      this.nails.count < 350 &&
      e.combat?.statuses.some(status => status.kind === 'pinned' && status.expires > this.world.tick)
    ) {
      const yaw = e.transform.yaw,
        x = e.transform.x + Math.sin(yaw) * 0.18,
        z = e.transform.z + Math.cos(yaw) * 0.18;
      this.transform.makeRotationY(yaw);
      this.transform.setPosition(x, (this.world.districts?.groundHeight(x, z) ?? 0) + 0.16, z);
      this.nails.setMatrixAt(this.nails.count++, this.transform);
    }
  }
  /** The ash heap of a burned body (eight clumps settling, two bones); returns the ash progress, null once the body is gone. */
  private drawAsh(e: EntitySnapshot): number | null {
    const ashAge = e.ashDeath ? this.world.tick - e.ashDeath.at : -1;
    const ashProgress = ashAge >= 0 ? Math.max(0, Math.min(1, ashAge / 90)) : 0;
    if (e.ashDeath && ashAge > 0) {
      const heapPieces = Math.ceil(8 * ashProgress);
      if (
        this.ashHeaps.count + heapPieces > this.ashHeaps.instanceMatrix.count ||
        this.ashBones.count + (ashProgress >= 0.45 ? 2 : 0) > this.ashBones.instanceMatrix.count
      ) {
        this.growAshPools();
      }
      // The death clips lie toward local -X from the feet. Put the ash at
      // the body centre, using the same resting yaw as the corpse pose.
      const { x, z } = ashPosition(e);
      const ground = this.world.districts?.groundHeight(x, z) ?? 0;
      const pieces = [
        [-0.17, -0.06, 0.27, 0.055, 0.2, 0.2],
        [0.16, 0.04, 0.25, 0.05, 0.19, 1.1],
        [-0.02, 0.15, 0.22, 0.045, 0.18, 2.2],
        [0.04, -0.15, 0.2, 0.04, 0.16, 0.7],
        [-0.31, 0.12, 0.12, 0.025, 0.1, 0.4],
        [0.28, -0.15, 0.11, 0.022, 0.09, 1.2],
        [0.12, 0.24, 0.09, 0.02, 0.09, 0.8],
        [-0.08, -0.26, 0.1, 0.02, 0.08, 2],
      ] as const;
      // Eight overlapping, irregular clumps settle in over the same 1.5 s
      // that the charred body dissolves. Both stages share the existing two instanced draws.
      for (const [pieceIndex, [dx, dz, sx, sy, sz, turn]] of pieces.slice(0, heapPieces).entries()) {
        const settle = Math.min(1, Math.max(0, (ashProgress - pieceIndex * 0.06) / 0.55));
        const emerge = Math.min(1, Math.max(0, ashProgress * 8 - pieceIndex));
        this.transform.makeRotationY(e.transform.yaw + turn);
        this.transform.scale(this.silhouette.set(sx * 2.5 * emerge, sy * emerge, sz * 1.8 * emerge));
        this.transform.setPosition(
          x + dx * (0.7 + 0.8 * settle),
          ground + sy * 0.4 + (1 - settle) * (0.55 + sy),
          z + dz * (0.5 + 0.5 * settle),
        );
        this.ashHeaps.setMatrixAt(this.ashHeaps.count, this.transform);
        this.ashSwatch
          .set(pieceIndex === 5 || pieceIndex === 7 ? '#201f1c' : pieceIndex >= 4 ? '#494741' : '#a09c94')
          .lerp(this.charAsh, 1 - ashProgress);
        this.ashHeaps.setColorAt(this.ashHeaps.count++, this.ashSwatch);
      }
      if (ashProgress >= 0.45)
        for (const [offset, turn] of [
          [-0.14, -0.3],
          [0.14, 0.8],
        ] as const) {
          this.transform.makeRotationY(e.transform.yaw + turn);
          this.transform.setPosition(x + offset, ground + 0.055 + (1 - ashProgress) * 0.06, z + offset * 0.35);
          this.ashBones.setMatrixAt(this.ashBones.count++, this.transform);
        }
      if (ashAge >= 90) return null;
    }
    return ashProgress;
  }
  /** The ash pools double when a frame needs more pieces than they hold. */
  private growAshPools(): void {
    const grow = (old: InstancedMesh<BufferGeometry, MeshLambertNodeMaterial>): InstancedMesh<BufferGeometry, MeshLambertNodeMaterial> => {
      const next = new InstancedMesh(old.geometry, old.material, old.instanceMatrix.count * 2);
      next.frustumCulled = false;
      next.count = old.count;
      for (let i = 0; i < old.count; i++) {
        old.getMatrixAt(i, this.transform);
        next.setMatrixAt(i, this.transform);
        if (old.instanceColor) {
          old.getColorAt(i, this.ashSwatch);
          next.setColorAt(i, this.ashSwatch);
        }
      }
      this.remove(old);
      old.dispose();
      this.add(next);
      return next;
    };
    this.ashHeaps = grow(this.ashHeaps);
    this.ashBones = grow(this.ashBones);
  }
  /** A pedestrian who turned keeps its own body and clothes (NpcView's civilian crowd); only the contact shadow is drawn here. */
  private drawKeptLook(e: EntitySnapshot): boolean {
    if (!e.ashDeath && keepsLook(e) && !assetView(e.appearance?.asset)?.roleModel) {
      if (!e.corpse && this.shadows.count < 350) {
        this.transform.makeTranslation(
          e.transform.x,
          (this.world.districts?.groundHeight(e.transform.x, e.transform.z) ?? 0) + 0.018,
          e.transform.z,
        );
        this.shadows.setMatrixAt(this.shadows.count++, this.transform);
      }
      return true;
    }
    return false;
  }
  /** The figure's model, LOD and loaded batch (undefined: culled or not loaded yet). */
  private figureBatch(e: CrowdFigure, view: View | undefined, heroes: ReadonlySet<number>, shareDogs: boolean) {
    const availableLod = 'lod1';
    const role =
      this.modelKey(e.civilian?.enclosureAnimal ? `healthy.${e.civilian.enclosureAnimal}` : e.archetype) ??
      this.modelKey('infected.runner')!;
    const variant = e.appearance?.asset ?? e.infected?.model ?? e.infected?.variant;
    const key = this.alphaKey((variant && this.modelKey(variant)) || role, e);
    const def = this.definitions.get(key)!;
    const dimensions = this.registry.definition(def.asset).dimensions;
    this.bounds.center.set(e.transform.x, e.transform.y - 0.7 + dimensions.y / 2, e.transform.z);
    this.bounds.radius = Math.hypot(dimensions.x, dimensions.y, dimensions.z) / 2 + 0.75;
    if (infectedTraits(e.archetype)?.flock && e.infected)
      for (let bird = 0; bird < 20; bird++) {
        if (!e.infected.birdAlive[bird] && !((e.infected.birdDeadMask ?? 0) & (1 << bird))) continue;
        const p = e.infected.birdPositions;
        this.bounds.radius = Math.max(
          this.bounds.radius,
          Math.hypot(p[bird * 3] - this.bounds.center.x, p[bird * 3 + 1] - this.bounds.center.y, p[bird * 3 + 2] - this.bounds.center.z) +
            0.5,
        );
      }
    if (view && !e.corpse && !this.frustum.intersectsSphere(this.bounds)) return undefined;
    let lod: 'lod0' | 'lod1' | 'lod2' = this.low
      ? this.nearIds.has(e.id)
        ? 'lod1'
        : 'lod2'
      : e.health.current <= 0
        ? 'lod2'
        : (this.world.infected?.active.length ?? 0) >= denseCrowdLod2
          ? this.nearIds.has(e.id)
            ? 'lod1'
            : 'lod2'
          : (this.roleLods.get(key) ?? 'lod2');
    // Recoverable downed bodies are still animated, rather than frozen pages.
    // Keep their close surface as detailed as the living figure beside them.
    if (
      this.crowd.humanCorpseDetail &&
      e.health.current <= 0 &&
      !e.corpse &&
      crowdLod(
        this.visibility.pixels(e.transform.x, e.transform.y, e.transform.z, Math.max(dimensions.y, crowdStandingLodHeight)),
        this.footBands.get(e.id),
      ) === 'lod1'
    )
      lod = 'lod1';
    if (heroes.has(e.id) || (e.corpse && alphaLookAssets.includes(def.asset))) lod = 'lod0';
    if (!this.batches.has(`${key}:${lod}`)) void this.requestBatch(def, lod);
    // Quality changes/streaming may not have the requested tier yet. Keep the loaded figure.
    let batch =
      this.batches.get(`${key}:${lod}`) ??
      this.batches.get(`${key}:${availableLod}`) ??
      this.batches.get(`${key}:lod2`) ??
      this.batches.get(`${key}:lod1`);
    if (shareDogs && !e.corpse && lod !== 'lod0' && (!this.low || lod === 'lod1') && (key === dogAsset || key === creamDogAsset))
      batch = this.batches.get(`${dogAsset}:lod1`);
    if (!batch) return undefined;
    return { key, def, dimensions, batch };
  }
  /** The figure's sim state for this frame: body, special attack, feedback, ticks, motion, reaction and death pose. */
  private figureState(e: CrowdFigure, { def }: FigurePick, alpha: number, distance: number) {
    const b = e.infected ?? {
      state: e.health.current <= 0 || e.civilian?.state === 'finished' ? 'dead' : e.combat.attacking ? 'attack' : 'idle',
      until: 0,
      deadAt: e.civilian?.entered ?? 0,
      legLost: false,
      special: '',
      detached: false,
      variant: '',
      birdAlive: [],
      birdPositions: [],
      dx: 0,
      dz: 0,
    };
    const specialAttack = e.infected?.specialAttack;
    const physical =
      specialAttack &&
      (e.infected?.arenaBoss ||
        (e.infected?.pursuit && specialAttack.move === 'alpha.grab-throw') ||
        [
          'alpha.charge',
          'alpha.ground-slam',
          'alpha.pounce',
          'alpha.grab-human',
          'alpha.shield-bash',
          'lion.pounce',
          'lion.flank',
          'gorilla.pound',
          'gorilla.roar',
          'elephant.charge',
          'elephant.swipe',
          'zebra.stampede',
        ].includes(specialAttack.move))
        ? specialAttack
        : undefined;
    const feedback = this.feedback.get(e.id);
    const renderTick = Math.max(0, this.world.tick + alpha - 1);
    const tick = distance > 35 ? Math.floor(this.world.tick / 2) * 2 : this.world.tick;
    const motion = e.motion ?? this.motion.sample(e.id, tick, e.transform.x, e.transform.z),
      gaitDistance = Math.max(0, motion.distance - (motion.speed * (1 - alpha)) / 60),
      reaction = e.combat.reaction;
    const age = reaction ? (this.world.tick - reaction.started) / 60 : Infinity;
    const death = infectedTraits(e.archetype)?.view?.deathClip ?? corpsePose(e.id);
    // A moving crawler (or legless body) crawls too; the upright shamble on a prone body slid 30 cm per step.
    const mega = isMega(e) || alphaLooks['inf.mega-alpha'].includes(def.asset);
    return { b, specialAttack, physical, feedback, renderTick, tick, motion, gaitDistance, reaction, age, death, mega };
  }
  /** The clip from the body state, reactions, special attacks, zoo animals and the dog pounce. */
  private figureClip(e: CrowdFigure, { batch }: FigurePick, s: FigureState) {
    const { b, specialAttack, physical, renderTick, tick, motion, reaction, age, death, mega } = s;
    const movingClip =
      motion.speed > 2
        ? mega
          ? 'infected-sprint'
          : tierGait(b as { speed?: number; tier?: string; human?: { tier: string } })
        : motion.speed > 0.06
          ? mega
            ? 'infected-lurch'
            : 'shamble'
          : null;
    let clip: (typeof alphaCrowdClips)[number] =
      b.state === 'dead'
        ? death
        : b.legLost || !!infectedTraits(e.archetype)?.view?.crawls
          ? 'crawl'
          : b.state === 'attack' && motion.speed <= 0.06
            ? this.world.tick < b.until
              ? 'windup'
              : 'swing'
            : (movingClip ??
              ((b.state as string) === 'search' || (b.state as string) === 'attracted' ? 'infected-search' : 'infected-idle'));
    // Heavy reactions (deaths, finishers, kicks, blasts) knock down and get up, also while knocked back; light hits only flinch (InfectedMoves).
    const heavy = !!reaction?.heavy && tick < reaction.until && b.state !== 'dead';
    const stagger =
      !batch.animal &&
      !b.legLost &&
      !infectedTraits(e.archetype)?.view?.crawls &&
      !infectedTraits(e.archetype)?.alpha &&
      !mega &&
      motion.speed <= 0.06
        ? InfectedMoves.staggerClip(e, renderTick, e.transform.yaw)
        : undefined;
    if (stagger) clip = stagger;
    if (heavy) clip = age < 0.48 ? (reaction!.index % 2 ? 'knockdown' : 'flung') : age < 0.7 ? 'knockdown' : 'get-up';
    if (physical?.stage === 'telegraph') clip = 'windup';
    else if ((physical?.move === 'alpha.ground-slam' || physical?.move === 'gorilla.pound') && physical.stage === 'recovery')
      clip = 'swing';
    else if (physical?.move === 'elephant.swipe' && physical.stage === 'recovery') clip = 'swing';
    if (e.civilian?.enclosureAnimal)
      clip =
        e.civilian.state === 'finished'
          ? death
          : e.infection
            ? 'idle'
            : e.civilian.enclosureAnimal === 'monkey' && motion.speed > 1.3
              ? 'run'
              : motion.speed > 0.06
                ? 'walk'
                : 'idle';
    const primateStory = e.civilian?.enclosureAnimal === 'monkey' && !e.infection && e.health.current > 0 ? e.civilian.story : null;
    if (primateStory?.clip === 'swing' || primateStory?.clip === 'windup') clip = primateStory.clip;
    if (e.infectionRise) clip = 'infection-rise';
    if (b.special === 'dive') clip = 'run';
    // E32 dog: authored gallop while it runs, authored gather / spring / snap during the pounce (telegraph = the gather).
    const dogRig = !!infectedTraits(e.archetype)?.dogLook;
    const dogPounce = dogRig && b.state === 'attack' && !heavy && !e.infectionRise;
    if (dogRig && b.state !== 'dead' && !heavy && !e.infectionRise) {
      if (dogPounce) clip = 'dog-lunge-bite';
      else if (motion.speed > 3) clip = 'dog-gallop';
    }
    if (e.infected?.specialAttack?.stage === 'telegraph') clip = 'windup';
    if (specialAttack?.move === 'zebra.kick') clip = 'zebra-rear-kick';
    if (specialAttack?.move === 'zebra.stampede' && specialAttack.stage === 'active') clip = 'zebra-stampede';
    if (specialAttack?.move === 'flamingo.dive' && specialAttack.stage === 'active') clip = 'run';
    return { clip: clip as CrowdClip, heavy, primateStory };
  }
  /** Species poses (lift/flight phase), the Alpha move set and the Mega gait refine the clip. */
  private animalClip(e: CrowdFigure, { batch }: FigurePick, s: FigureState, baseClip: FigureClip['clip'], heavy: boolean) {
    const { b, specialAttack, renderTick, motion, gaitDistance, mega } = s;
    let clip: CrowdClip = baseClip;
    // Species poses (lift/flight phase) are sampled once per figure and drive a few clip choices.
    const species = !e.corpse ? animalSpecies(e) : undefined;
    const animalPose = species
      ? this.animalMoves.sample(
          e,
          renderTick,
          motion.speed,
          this.gait.sample(e.id, gaitDistance, 'corgi-trot', batch.strideScale, motion.speed),
        )
      : undefined;
    const dogPhase = species === 'dog' && !heavy && !e.infectionRise ? this.animalMoves.dogPhase : -1;
    if (dogPhase >= 0) clip = 'dog-lunge-bite';
    const animalLift = species
        ? Math.max(
            0,
            this.animalMoves.lift -
              Math.max(0, e.transform.y - 0.7 - (this.world.districts?.pavingHeight(e.transform.x, e.transform.z) ?? 0)),
          )
        : 0,
      flightPhase = species ? this.animalMoves.flightPhase : -1;
    if (species === 'flamingo' && animalPose?.airborne && b.state !== 'dead') clip = 'run';
    if (species === 'zebra' && !heavy && b.state !== 'dead') {
      // Herd gallop (authored stampede loop) at speed and for the stampede's 1 s dust telegraph (pawing, weight back).
      if ((specialAttack?.move === 'zebra.stampede' && specialAttack.stage === 'telegraph') || (!specialAttack && motion.speed > 4.5))
        clip = 'zebra-stampede';
    }
    // Each humanoid Alpha type plays its own authored telegraph/strike/recovery, and the ordinary strike stays
    // visible after the sim's strike tick (shipped atlases older than the move set keep the shared clips).
    const alphaMove =
      !heavy && !e.infectionRise && batch.poses.clip.frames >= alphaCrowdClips.length * framesPerClip
        ? this.alphaMoves.sample(e, renderTick, batch.windup, motion.speed)
        : undefined;
    if (alphaMove) clip = alphaMove.clip;
    if (
      e.health.current > 0 &&
      e.combat.statuses.some(status => status.kind === 'pinned' && status.expires > this.world.tick) &&
      motion.speed <= 0.06
    )
      clip = Math.floor(renderTick / 14) % 2 ? 'stagger-left' : 'stagger-right';
    const heavyGait = mega && !heavy && !specialAttack && b.state !== 'attack' && b.state !== 'dead';
    const megaRun = Math.max(0, Math.min(1, (motion.speed - 1.5) / 1.5));
    const megaRate = 1.05 + (megaCycleRate - 1.05) * megaRun;
    return { clip: clip as CrowdClip, species, animalPose, dogPhase, animalLift, flightPhase, alphaMove, heavyGait, megaRun, megaRate };
  }
  /** The clip phase and the atlas frame. */
  private figurePhase(e: CrowdFigure, { batch }: FigurePick, s: FigureState, { primateStory }: FigureClip, a: AnimalClip) {
    const { b, specialAttack, renderTick, motion, gaitDistance, reaction, age } = s;
    const { clip, species, dogPhase, flightPhase, alphaMove, heavyGait, megaRate } = a;
    const duration = authoredClips.get(clip)?.duration ?? 1;
    const dogWindupTicks = Math.ceil(batch.windup * 60),
      dogBiteT = renderTick - (b.until - dogWindupTicks);
    const phase = alphaMove
      ? alphaMove.phase
      : primateStory
        ? Math.max(0, (renderTick - primateStory.start) / 96) % 1
        : clip === 'dog-lunge-bite'
          ? dogPhase >= 0
            ? dogPhase
            : Math.max(
                0,
                Math.min(1, dogBiteT < dogWindupTicks ? (0.4 * dogBiteT) / dogWindupTicks : 0.4 + (0.6 * (dogBiteT - dogWindupTicks)) / 24),
              )
          : clip === 'zebra-rear-kick' && specialAttack
            ? Math.min(1, (renderTick - specialAttack.startTick) / (specialAttack.activeTick - specialAttack.startTick + 36))
            : clip === 'zebra-stampede' && specialAttack
              ? 0.5 + (((renderTick - specialAttack.activeTick) / 32) % 1) / 3
              : e.infectionRise
                ? Math.min(1, (this.world.tick - e.infectionRise.started) / (e.infectionRise.until - e.infectionRise.started))
                : b.state === 'dead'
                  ? (reaction?.groundDeath ? 1 : Math.min(1, (this.world.tick - b.deadAt) / 60 / duration)) -
                    InfectedMoves.stir(e, renderTick, duration)
                  : clip === 'windup'
                    ? e.infected?.specialAttack
                      ? Math.min(
                          1,
                          (renderTick - e.infected.specialAttack.startTick) /
                            (e.infected.specialAttack.activeTick - e.infected.specialAttack.startTick),
                        )
                      : Math.max(0, Math.min(1, 1 - (b.until - this.world.tick) / (batch.windup * 60)))
                    : reaction && clip === 'get-up'
                      ? Math.min(1, (age - 0.7) / getUpSpan(reaction))
                      : reaction && ['flung', 'knockdown', 'stagger-left', 'stagger-right'].includes(clip)
                        ? Math.min(1, age / (reaction.heavy ? 0.48 : 0.3))
                        : strides[clip]
                          ? this.gait.sample(
                              e.id,
                              gaitDistance,
                              batch.animal ? (clip === 'dog-gallop' ? 'corgi-gallop' : 'corgi-trot') : clip,
                              batch.strideScale,
                              motion.speed,
                              heavyGait ? megaRate : undefined,
                            )
                          : ((renderTick / 60 + e.id * 0.137) / duration) % 1;
    const zebraTell =
      species === 'zebra' && clip === 'zebra-stampede' && specialAttack?.move === 'zebra.stampede' && specialAttack.stage === 'telegraph';
    const animalPhase =
      flightPhase >= 0 && clip === 'run'
        ? flightPhase
        : zebraTell
          ? 0.5 *
            Math.min(1, (renderTick - specialAttack!.startTick) / Math.max(1, specialAttack!.activeTick - specialAttack!.startTick)) *
            (((renderTick / 9) | 0) % 2 ? 1 : 0.6)
          : species === 'zebra' && clip === 'zebra-stampede' && !specialAttack
            ? 0.5 + (this.gait.sample(e.id, gaitDistance, 'corgi-gallop', batch.strideScale, motion.speed) % 1) / 3
            : -1;
    const frame = alphaCrowdClips.indexOf(clip) * framesPerClip + (animalPhase >= 0 ? animalPhase : phase) * (framesPerClip - 1);
    return { phase, frame };
  }
  /** Tint, presented and resting transform, the clinging monkey's pull and the pose blend. */
  private figurePlace(
    e: CrowdFigure,
    { key, def, batch }: FigurePick,
    { b, specialAttack, reaction, renderTick }: FigureState,
    { clip, species, animalPose }: AnimalClip,
    { frame }: FigurePhase,
    alpha: number,
  ) {
    const tint = e.ashDeath
      ? this.ashTint
      : batch.animal
        ? batch.role === dogAsset && batch.lod === 'lod1'
          ? this.dogCoatTints[Number(key === creamDogAsset)]
          : batch.shirt
        : crowdShirt(lookOf(e));
    const presented = this.presentation.sample(e.id, e.transform, this.world.tick, alpha);
    const resting =
      (b.state === 'dead' || e.squashed) && !e.knockbackSlide
        ? this.corpsePosition(e, b.deadAt, alphaLookAssets.includes(def.asset) ? deathReach.get(batch.poses.clip) : undefined)
        : { ...e.transform, y: e.transform.y - 0.7 };
    const settle = e.squashed
      ? 1
      : b.state === 'dead' && !e.knockbackSlide
        ? reaction?.groundDeath
          ? 1
          : Math.max(0, Math.min(1, (this.world.tick - b.deadAt - 8) / 52))
        : 0;
    let x = presented.x + (resting.x - e.transform.x) * settle,
      z = presented.z + (resting.z - e.transform.z) * settle;
    // A clinging monkey hangs on the courier's flank (render-only pull from its contact spot onto her body).
    const clingTo =
      species === 'monkey' && animalPose?.airborne && !specialAttack ? this.world.entities.get(e.infected?.heardTargetId || 1) : undefined;
    if (clingTo) {
      const dx = clingTo.transform.x - x,
        dz = clingTo.transform.z - z,
        d = Math.hypot(dx, dz);
      if (d > 0.45) {
        x += (dx / d) * (d - 0.42);
        z += (dz / d) * (d - 0.42);
      }
    }
    const blend = batch.poses.sample(e.id, clip, frame, renderTick / 60);
    return { tint, presented, resting, settle, x, z, blend };
  }
  /** The crow flock: dead birds freeze as static corpses, living birds draw from the flock batch. */
  private drawFlock(
    e: CrowdFigure,
    { key, batch }: FigurePick,
    { b, feedback }: FigureState,
    { clip }: AnimalClip,
    { phase, frame }: FigurePhase,
    { tint, blend }: FigurePlace,
  ): void {
    for (let bird = 0; bird < 20; bird++)
      if ((e.infected?.birdDeadMask ?? 0) & (1 << bird)) {
        const x = b.birdPositions[bird * 3],
          z = b.birdPositions[bird * 3 + 2];
        this.transform.makeTranslation(x, this.world.districts?.groundHeight(x, z) ?? 0, z);
        this.staticCorpses.place(
          e,
          `${key}:bird`,
          batch.mesh.geometry,
          batch.mesh.material as MeshLambertNodeMaterial,
          batch.poses.clip,
          infectedClips.indexOf('death-back') * framesPerClip + framesPerClip - 1,
          this.transform,
          tint,
          [0, 0, 0],
          `${e.id}/${bird}`,
        );
      }
    for (let bird = 0; bird < 20; bird++)
      if (b.birdAlive[bird]) {
        this.transform.makeTranslation(b.birdPositions[bird * 3], b.birdPositions[bird * 3 + 1], b.birdPositions[bird * 3 + 2]);
        batch.mesh.setMatrixAt(batch.count, this.transform);
        writeCrowdAppearance(
          batch.tint,
          batch.count,
          lookOf(e),
          tint,
          blend[0] * 2 + blend[1],
          this.accessories?.slot(e),
          this.accessories?.hidesHair(e, batch.lod),
        );
        batch.state.setXYZW(batch.count++, frame, 0, 0, this.flashStrength(e, feedback));
        // Probe every submitted flock member, not the stationary leader.
        batch.probe.add(e.id, clip, phase, this.transform, batch.poses, frame, 0, 1, batch.mesh.geometry);
        const figure = batch.probe.figures.at(-1);
        if (figure?.id === e.id) figure.instanceKey = `${e.id}/${bird}`;
      }
  }
  /** A body figure: its transform, then a frozen corpse page or the posed living instance. False = frozen (no contact shadow). */
  private drawBody(
    e: CrowdFigure,
    distance: number,
    ashProgress: number,
    pick: FigurePick,
    s: FigureState,
    c: FigureClip,
    a: AnimalClip,
    p: FigurePhase,
    place: FigurePlace,
  ): boolean {
    const { b, feedback, reaction, age } = s;
    const { renderTick } = s;
    const { animalLift } = a;
    const { presented, resting, settle, x, z } = place;
    this.transform.makeRotationY(
      (b.state === 'dead' || e.squashed ? resting.yaw : presented.yaw) +
        (e.civilian?.enclosureAnimal && e.infection ? Math.sin(renderTick * 0.5 + e.id) * 0.018 * e.infection.progress : 0),
    );
    this.transform.setPosition(
      x,
      (b.state === 'dead' || e.squashed
        ? (presented.y - 0.7) * (1 - settle) + resting.y * settle
        : Math.max(presented.y - 0.7, this.world.districts?.pavingHeight(x, z) ?? 0)) +
        (!e.squashed && reaction?.heavy && age < 0.48 ? Math.max(0, 0.16 * (1 - Math.abs(age / 0.24 - 1))) : 0) +
        animalLift,
      z,
    );
    if (e.infected?.arenaBoss?.arena === 'monkey' && e.infected.arenaBoss.slot === 6) this.transform.scale(this.arenaScale);
    // Type silhouette (Brute biggest, Thrower lanky, Screamer thin, Armoured bulky); presentation only.
    const alphaShape =
      e.infected?.alphaType && !e.infected.pursuit && b.state !== 'dead' ? alphaSilhouette[e.infected.alphaType] : undefined;
    if (alphaShape) this.transform.scale(this.silhouette.set(alphaShape[0], alphaShape[1], alphaShape[0]));
    // Cosmetic squash on every boss hit (<= 0.15 s), matrix only; sim pose, attacks and stagger are untouched.
    if (e.infected?.arenaBoss && feedback && feedback.strength > 1) {
      const k = Math.max(0, 1 - (this.world.tick - feedback.at) / 9);
      if (k > 0) this.transform.scale(this.flinchScale.set(1 + 0.05 * k, 1 - 0.06 * k, 1 + 0.05 * k));
    }
    if (e.squashed) this.transform.scale(this.flinchScale.set(1.16, 0.08, 1.16));
    if (b.state === 'dead') this.deadFeet.set(e.id, { id: e.id, x, y: this.transform.elements[13], z });
    // Flying flamingos and leaping animals cast a contact shadow on the ground under them (reads height top-down).
    if (animalLift > 0.3 && this.shadows.count < 350) {
      const g = this.world.districts?.groundHeight(x, z) ?? 0;
      this.shadowMatrix.makeTranslation(x, g + 0.02, z);
      this.shadows.setMatrixAt(this.shadows.count++, this.shadowMatrix);
      this.shadows.instanceMatrix.needsUpdate = true;
    }
    if (e.corpse && !e.ashDeath) {
      this.freezeCorpse(e, pick, s, place);
      return false;
    }
    if (e.ashDeath) {
      this.transform.elements[13] -= 0.38 * ashProgress;
      this.transform.scale(this.silhouette.set(1 - 0.18 * ashProgress, 1 - 0.72 * ashProgress, 1 - 0.18 * ashProgress));
    }
    const posed = this.figureLayers(e, pick, s, c, a, place);
    this.submitFigure(e, distance, ashProgress, pick, s, c, a, p, place, posed);
    return true;
  }
  /** A permanent corpse freezes into a static corpse page (with its near-detail source and the crawler's lost legs). */
  private freezeCorpse(e: CrowdFigure, { key, def, batch }: FigurePick, { b, death }: FigureState, { tint }: FigurePlace): void {
    // Start with the intact corpse source; ordinary limb severance is
    // applied below, while the Mega keeps its complete creature outline.
    const look = resolveCrowdAppearance(e),
      source = this.corpseGeometry.get(key) ?? batch.mesh.geometry.userData.inlineBody ?? batch.mesh.geometry;
    const frozenSource = !batch.animal
      ? (this.accessories?.corpseSource(e, source, def.asset, batch.poses.clip.parts.indexOf('head')) ?? source)
      : source;
    const nearBatch =
      regularInfectedModels.some(id => id === def.asset) ||
      (this.crowd.humanCorpseDetail && !batch.animal && !alphaLookAssets.includes(def.asset))
        ? this.batches.get(`${key}:lod1`)
        : undefined;
    const frame = infectedClips.indexOf(death) * framesPerClip + framesPerClip - 1;
    const near = nearBatch
      ? {
          source:
            this.accessories?.corpseSource(e, nearBatch.mesh.geometry, def.asset, nearBatch.poses.clip.parts.indexOf('head')) ??
            nearBatch.mesh.geometry,
          material: nearBatch.mesh.material as MeshLambertNodeMaterial,
          clip: nearBatch.poses.clip,
          frame,
        }
      : undefined;
    // Permanent corpses keep their body; only a gameplay leg loss (the crawler) stays on it, transient
    // blast/gunshot dismemberment lives in the gib VFX. The Mega keeps its complete creature silhouette.
    const mask = this.goreEnabled && b.legLost && !isMega(e) ? 4 : 0;
    const hidden = crowdLimbParts(batch.animal).flatMap((names, bit) => (mask & (1 << bit) ? names : []));
    this.staticCorpses.place(
      e,
      `${key}:${death}:${mask}`,
      frozenSource,
      batch.mesh.material as MeshLambertNodeMaterial,
      this.corpseClips.get(key) ?? batch.poses.clip,
      frame,
      this.transform,
      tint,
      [0, 0, 0],
      String(e.id),
      hidden,
      !batch.animal ? look : undefined,
      near,
    );
    this.k9Vest?.place(e, batch.poses, frame, [0, 1], this.transform);
  }
  /** The move-set layers and foot style: animal and Alpha clips own the body, the Mega's heavy gait, lean limits and contact space. */
  private figureLayers(
    e: CrowdFigure,
    { batch, dimensions }: FigurePick,
    { b, specialAttack, feedback, renderTick, motion }: FigureState,
    { heavy }: FigureClip,
    { clip, species, animalPose, alphaMove, heavyGait, megaRun, megaRate }: AnimalClip,
    { presented, x, z }: FigurePlace,
  ) {
    // Close pixel band (hysteresis): the courier's footwork plus the zombie move set; further out stance plants only.
    const band = crowdLod(this.visibility.pixels(e.transform.x, e.transform.y, e.transform.z, dimensions.y), this.footBands.get(e.id));
    this.footBands.set(e.id, band);
    const view = infectedTraits(e.archetype)?.view;
    const crawling = b.legLost || !!view?.crawls || clip === 'crawl',
      moving = !!strides[clip] && motion.speed > 0.06;
    const gait = view?.lurchGait ? this.crowd.runnerGait : undefined,
      lurchScale = gait ? gait.lurchScale : 1;
    const { layers, style } = this.moves.sample(
      e,
      b.state,
      b.until,
      batch.windup,
      renderTick,
      presented.yaw,
      motion.speed,
      moving ? clip : undefined,
      lurchScale,
    );
    if (species) {
      // Animal clips own the spine and gait; humanoid attack/hunch layers would rotate a horizontal body upright.
      layers.lean = layers.roll = layers.lunge = layers.lurch = 0;
      layers.attack = undefined;
    }
    // The authored Alpha clip owns the whole body; the generic coil/lunge/arm-raise layers would fight it.
    if (alphaMove) {
      layers.lean = layers.lunge = layers.throwPose = 0;
    }
    // The Leaper runs low (its look cue: crouched); the clip owns it when it stands or pounces.
    else if (moving && e.infected?.alphaType === 'leaper' && !heavy) layers.lean = -0.24;
    if (heavyGait) {
      // Refit the existing zombie clips to the broad Mega: long low steps,
      // calm shoulders, and flat shoe plants about a steady crouched hip.
      layers.bodyLean = ((28 + 4 * megaRun) * Math.PI) / 180;
      layers.heavyGait = 1;
      layers.lurch = moving ? 0.18 : 0;
      layers.roll = Math.max(-0.2, Math.min(0.2, -this.presentation.turnRate(e.id) * 0.025));
      style.drag = 0;
      style.stance = Math.min(0.56 - 0.24 * megaRun, (0.8 * megaRate) / Math.max(1, motion.speed));
      style.knee = 0.55 + 0.13 * megaRun;
      style.stepRate = megaRate;
      style.maxLift = 0.08 + 0.06 * megaRun;
      style.pelvisHeight = 1.15;
      style.footRoll = 0;
    }
    if (gait && moving && !heavy) layers.maxBodyLean = (gait.maxLeanDeg * Math.PI) / 180;
    // G-17: standing and walking infected never lean past the 42 degree acceptance limit (idle hunch read 45-52 degrees on the womanB/manB rigs); attacks and crawlers keep their authored reach.
    if (!species && !heavy && !specialAttack && !alphaMove && !crawling && b.state !== 'dead' && b.state !== 'attack')
      layers.maxBodyLean = Math.min(layers.maxBodyLean ?? Infinity, (40 * Math.PI) / 180);
    // The baked hunch already reaches toward the victim. Keep the added pelvis/torso lunge
    // inside the reserved contact space; distant windups retain their full coil and extension.
    const target = this.world.entities.get(e.infected?.heardTargetId || e.infected?.human?.targetId || 1);
    if (target?.survivor && Math.hypot(x - target.transform.x, z - target.transform.z) < infectedContactDistance(e.combat!.radius) + 0.15)
      layers.lunge = Math.min(layers.lunge ?? 0, 0.04);
    if (
      !species &&
      !heavy &&
      !specialAttack &&
      !alphaMove &&
      b.state !== 'dead' &&
      this.world.solids?.clear(e.transform, e.combat!.radius + 0.6, e.id) === false
    ) {
      // Keep the baked attack hunch over its planted feet at a hull, wall or body.
      // Combat reach is unchanged; only the added forward body throw yields.
      layers.lunge = Math.min(layers.lunge ?? 0, 0);
      layers.lean = -0.25;
      layers.lurch = 0;
    }
    layers.animal = animalPose;
    if (species && e.infected?.arenaBoss && feedback && feedback.strength > 1) {
      // Boss hit: a short recoil away from the courier on every hit (the matrix squash above stays).
      const k = Math.max(0, 1 - (this.world.tick - feedback.at) / 12);
      if (k > 0 && !layers.flinch) {
        layers.flinch = k;
        layers.hitX = -1;
        layers.hitZ = 0;
      }
    }
    const layered = (
      crawling
        ? layers.attack !== undefined || !!layers.flinch
        : layers.animal ||
          layers.maxBodyLean ||
          layers.lean ||
          layers.lunge ||
          layers.attack !== undefined ||
          layers.flinch ||
          layers.lurch ||
          layers.chestBeat ||
          layers.trunkSwipe ||
          layers.throwPose ||
          layers.shieldBreak ||
          layers.heavyGait
    )
      ? layers
      : undefined;
    return { band, moving, layered, style };
  }
  /** Locomotion (feet), K9 vest, accessories, probe and the instance write, plus the limb caps. */
  private submitFigure(
    e: CrowdFigure,
    distance: number,
    fade: number,
    { key, batch }: FigurePick,
    { b, specialAttack, feedback, renderTick, motion, gaitDistance }: FigureState,
    { heavy }: FigureClip,
    { clip, species }: AnimalClip,
    { phase, frame: atlasFrame }: FigurePhase,
    { tint, blend }: FigurePlace,
    { band, moving, layered, style }: FigureLayers,
  ): void {
    let frame = atlasFrame;
    // Match the low gait budget to its sixteen closest detailed bodies.
    // Contact-range actors and action poses keep the full leg solve; other
    // moving runners retain the existing procedural ground-contact solver.
    const detailedFeet =
      this.low && this.crowd.lowCrowdBudget && moving && distance > 3 && canHoldCrowdPose(e, this.world.tick)
        ? this.nearIds.has(e.id)
        : band === 'lod1' || distance <= 12 || !moving || !!specialAttack || !!e.infected?.roar;
    const distantHold =
      this.low && this.crowd.lowCrowdBudget && moving && distance > 3 && !this.nearIds.has(e.id) && canHoldCrowdPose(e, this.world.tick);
    {
      const pose = batch.locomotion.presentation;
      pose.frame = frame;
      pose.blend = blend;
      pose.clip = clip;
      // Idle leaper crouches share the flight atlas but retain standing sole anchors.
      pose.contactClip =
        clip === 'alpha-pounce' && !specialAttack && !heavy && e.infected?.alphaType === 'leaper' && motion.speed <= 0.06
          ? 'idle'
          : undefined;
      pose.phase = phase;
      pose.contactPhase =
        species === 'zebra' && clip === 'zebra-stampede'
          ? this.gait.sample(e.id, gaitDistance, 'corgi-gallop', batch.strideScale, motion.speed)
          : undefined;
      pose.instance = this.transform;
      pose.scale = batch.strideScale;
      pose.speed = motion.speed;
      pose.travel = e.motion?.velocity;
      pose.time = renderTick / 60;
      pose.near = detailedFeet;
      pose.layers = layered;
      pose.style = style;
      pose.procedural = true;
      pose.cadence = this.low && canHoldCrowdPose(e, this.world.tick) ? 2 : 1;
      pose.holdDistanceM = distantHold ? 0.08 : 0.05;
      frame = batch.locomotion.present(e.id, batch.poses, pose);
    }
    this.k9Vest?.place(e, batch.poses, frame, blend, this.transform);
    if (!batch.animal && !batch.mesh.geometry.userData.inlineAccessories)
      this.accessories?.place(
        e,
        batch.lod as 'lod0' | 'lod1' | 'lod2',
        batch.poses,
        frame,
        blend,
        this.transform,
        !!((feedback?.mask ?? 0) & 16),
      );
    batch.probe.add(
      e.id,
      clip,
      phase,
      this.transform,
      batch.poses,
      frame,
      ...blend,
      batch.mesh.geometry,
      (feedback?.mask ?? 0) | (b.legLost ? 4 : 0),
    );
    const figure = batch.probe.figures.at(-1);
    if (batch.probe.details && figure?.id === e.id && !batch.animal && !e.civilian?.enclosureAnimal)
      figure.appearance = renderedCrowdLook(
        lookOf(e),
        this.definitions.get(key)!.asset,
        batch.mesh.geometry,
        tint,
        this.accessories?.drawnSlot(e, batch.lod as 'lod0' | 'lod1' | 'lod2') ?? null,
      );
    batch.mesh.setMatrixAt(batch.count, this.transform);
    writeCrowdAppearance(
      batch.tint,
      batch.count,
      lookOf(e),
      tint,
      blend[0] * 2 + blend[1],
      this.accessories?.slot(e),
      this.accessories?.hidesHair(e, batch.lod),
      !!e.ashDeath,
    );
    batch.state.setXYZW(
      batch.count++,
      frame,
      Number(b.detached && this.goreEnabled),
      e.civilian?.enclosureAnimal ? (e.infection?.progress ?? 0) : (feedback?.mask ?? 0),
      this.flashStrength(e, feedback) + Math.round(fade * 255) * 2,
    );
    this.drawLimbCaps(e, batch, feedback?.mask ?? 0);
  }
  /** Severed-limb caps: textured bodies count them (the atlas draws them), the others get a cap instance per limb. */
  private drawLimbCaps(e: CrowdFigure, batch: FigurePick['batch'], mask: number): void {
    for (let limb = 0; limb < 5; limb++)
      if (mask & (1 << limb)) {
        if (batch.mesh.geometry.userData.crowdAtlas) this.texturedCaps++;
        else {
          const p = this.limbPosition(e.id, limb)!;
          this.transform.makeRotationY(e.transform.yaw);
          this.transform.setPosition(p.x, p.y + (limb === 4 ? -0.17 : 0.18), p.z);
          this.caps.setMatrixAt(this.caps.count++, this.transform);
        }
      }
  }
  /** Scene Lab probe: frozen corpses as drawn (feet position). */
  private readonly deadFeet = new EntityCache<{ id: number; x: number; y: number; z: number }>(this.epoch);
  drawnCorpses(): { id: number; x: number; y: number; z: number }[] {
    const frozen = this.staticCorpses.drawn(),
      ids = new Set(frozen.map(c => c.id));
    return [
      ...frozen,
      ...[...this.deadFeet.values()].filter(c => !ids.has(c.id) && (this.world.entities.get(c.id)?.health.current ?? 1) <= 0),
    ];
  }
  /** Keep settled bodies on clear ground, giving each a readable footprint.
   * This is presentation only; damage and revive continue to use sim transforms. */
  private corpsePosition(e: EntitySnapshot, deadAtTick: number, prone?: number) {
    return corpseLayout(this.world).place(e, deadAtTick, prone);
  }
  /** alpha-white: the hit flash a figure draws. A pulse lasts 0.1 s of render time (Vfx), and never more than
   * hitFlashTicks of simulation: paused stepping (QA drivers, e2e) froze the render clock, so every Alpha hit
   * under fire stayed at peak white. Downed and dead bodies never flash: a corpse keeps its own look. */
  private flashStrength(e: { health: { current: number } }, feedback: { strength: number; at: number } | undefined): number {
    return feedback && e.health.current > 0 && this.world.tick - feedback.at <= (feedback.strength > 1 ? bossHitFlashTicks : hitFlashTicks)
      ? feedback.strength
      : 0;
  }
  flash(id: number, strength: number): void {
    const e = this.world.entities.get(id);
    if (!e?.combat || e.faction !== 'infected') return;
    const feedback = this.feedback.get(id) ?? { mask: 0, strength: 0, at: -Infinity };
    if (strength > feedback.strength) feedback.at = this.world.tick;
    feedback.strength = strength;
    this.feedback.set(id, feedback);
  }
  private limbPosition(id: number, limb: number) {
    const e = this.world.entities.get(id);
    if (!e?.combat || e.faction !== 'infected') return;
    const z = limb < 2 ? (limb === 0 ? -0.3 : 0.3) : limb < 4 ? (limb === 2 ? -0.12 : 0.12) : 0;
    return {
      x: e.transform.x + Math.sin(e.transform.yaw) * z,
      y: e.transform.y - 0.7 + (e.health.current <= 0 ? 0.18 : limb < 2 ? 0.65 : limb < 4 ? 0.25 : 1.15),
      z: e.transform.z + Math.cos(e.transform.yaw) * z,
    };
  }
  detach(id: number, limb: number) {
    const position = this.limbPosition(id, limb);
    if (!position) return;
    const feedback = this.feedback.get(id) ?? { mask: 0, strength: 0, at: -Infinity };
    feedback.mask |= 1 << limb;
    this.feedback.set(id, feedback);
    return position;
  }
  clearGore(): void {
    for (const feedback of this.feedback.values()) feedback.mask = 0;
    this.staticCorpses.clearBodies();
  }
  setGoreEnabled(enabled: boolean): void {
    if (this.goreEnabled !== enabled) this.staticCorpses.clearBodies();
    this.goreEnabled = enabled;
  }
  getGoreState() {
    return [...this.feedback].map(([id, f]) => ({
      id,
      detached: ['armL', 'armR', 'legL', 'legR', 'head'].filter((_, i) => f.mask & (1 << i)),
      caps: ['armL_cap', 'armR_cap', 'legL_cap', 'legR_cap', 'head_cap'].filter((_, i) => f.mask & (1 << i)),
      visible: !this.world.entities.get(id)?.infected?.hidden,
    }));
  }
  getState() {
    let instances = 0,
      draws = 0,
      objects = 0,
      nonInstanced = 0;
    this.traverse(node => {
      if (node !== this) objects++;
      if (node instanceof InstancedMesh) {
        instances += node.count;
        if (node.count) draws++;
      } else if (node instanceof Mesh) nonInstanced++;
    });
    const accessoryDrawCalls = this.accessories?.infectedDrawCalls() ?? 0;
    // Legacy probe fields: warnings now live in render.vfx.telegraphs.
    return {
      telegraphs: [0, 0],
      figures: [...this.batches.values()].flatMap(b => b.probe.figures).concat(this.staticCorpses.snapshot().figures),
      instances,
      meshDrawCalls: draws + accessoryDrawCalls,
      bodyMeshDrawCalls: draws,
      accessoryDrawCalls,
      objects,
      staticCorpsePages: this.staticCorpses.children.length,
      texturedCorpsePages: this.staticCorpses.children.filter(mesh => mesh instanceof InstancedMesh && mesh.geometry.hasAttribute('uv'))
        .length,
      nonInstancedMeshes: nonInstanced,
      caps: this.caps.count + this.texturedCaps,
      flashes: [...this.feedback.values()].filter(f => f.strength > 0).length,
      batches: [...this.batches.values()]
        .map(b => ({
          id: b.role,
          lod: b.lod,
          instances: b.count,
          layout: crowdVertexLayout(b.mesh.geometry, b.mesh.instanceMatrix),
          source: 'glb',
          atlas: b.mesh.userData.crowdAtlas
            ? {
                ...b.mesh.userData.crowdAtlas,
                width: b.mesh.userData.preRenderTextures[1].image.width,
                height: b.mesh.userData.preRenderTextures[1].image.height,
                decodedBytesWithMips: (b.mesh.userData.preRenderTextures[1].image.width ** 2 * 4 * 4 - 4) / 3,
              }
            : null,
        }))
        .concat(
          [...this.heroSlots.keys()].map(id => ({
            id,
            lod: 'lod0',
            instances: 0,
            layout: { buffers: 0, locations: 0, webgpu: true, webgl2: true },
            source: 'pending',
            atlas: null,
          })),
        ),
      assets: this.logs,
    };
  }
  dispose(): void {
    this.disposed = true;
    this.staticCorpses.dispose();
    this.k9Vest?.dispose();
    for (const mesh of this.heroSlots.values()) {
      mesh.geometry.dispose();
      (mesh.material as MeshLambertNodeMaterial).dispose();
      mesh.dispose();
    }
    this.heroSlots.clear();
    for (const geometry of this.corpseGeometry.values()) geometry.dispose();
    this.corpseGeometry.clear();
    this.corpseClips.clear();
    const released = new Set<MeshLambertNodeMaterial>();
    for (const batch of this.batches.values()) {
      batch.mesh.geometry.dispose();
      const material = batch.mesh.material as MeshLambertNodeMaterial;
      if (!released.has(material)) {
        released.add(material);
        material.dispose();
      }
      batch.mesh.dispose();
      batch.texture.dispose();
    }
    for (const mesh of [this.shadows, this.caps, this.nails, this.ashHeaps, this.ashBones]) {
      mesh.geometry.dispose();
      (mesh.material as MeshBasicNodeMaterial).dispose();
      mesh.dispose();
    }
    this.batches.clear();
    this.sharedSkinMaterials.clear();
    this.clear();
    if (!this.sharedRegistry) void this.registry.dispose();
  }
}

/** One clip of the crowd atlas. */
type CrowdClip = (typeof alphaCrowdClips)[number];
/** A drawn figure: every figure the crowd poses fights (has a combat component). */
type CrowdFigure = EntitySnapshot & { combat: NonNullable<EntitySnapshot['combat']> };
type FigurePick = NonNullable<ReturnType<CrowdView['figureBatch']>>;
type FigureState = ReturnType<CrowdView['figureState']>;
type FigureClip = ReturnType<CrowdView['figureClip']>;
type AnimalClip = ReturnType<CrowdView['animalClip']>;
type FigurePhase = ReturnType<CrowdView['figurePhase']>;
type FigurePlace = ReturnType<CrowdView['figurePlace']>;
type FigureLayers = ReturnType<CrowdView['figureLayers']>;
/** What every unit of one crowd batch load shares: the model, its role and look flags. */
interface BatchLook {
  readonly def: { id: string; asset: string; windup: number; decay?: string; zoo?: true };
  readonly lod: CrowdLod;
  readonly key: string;
  readonly role: string;
  readonly asset: string;
  readonly crowd: CrowdViewConfig;
  readonly atlas: ReturnType<typeof crowdTexture>;
  readonly healthy: boolean;
  readonly human: boolean;
  readonly alpha: boolean;
  readonly regularAlpha: boolean;
  readonly capacity: number;
  readonly zooBoss: boolean;
  readonly textured: boolean;
  readonly infectedAtlas: boolean;
  readonly corpseLod: CrowdLod;
  readonly model: Group;
}
type BatchSurface = ReturnType<CrowdView['batchSurface']>;
type SurfaceColor = ReturnType<CrowdView['surfaceColor']>;
type SurfaceGlow = ReturnType<CrowdView['surfaceGlow']>;
type CrowdMaterial = MeshLambertNodeMaterial;
type SharedSkin = ReturnType<CrowdView['batchMaterial']>['sharedSkin'];
