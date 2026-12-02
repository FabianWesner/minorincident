import type { QualityTier } from '../../core/Quality';
import { lookOf } from '../../sim/world/AgentKeys';
import { crowdTexture, crowdSurfaceBindings, type CrowdSurfaceBinding } from '../characters/crowdTexture';
import { waitingIdle, idleOffset } from './waitingIdle';
import {
  bubbleSpeaker,
  hangarCastMember,
  joiningArmoryBriefing,
  joiningHangarConversation,
  speakingNpc,
  talkClip,
  zooGateGuard,
} from './talkingNpc';
import { levelConfig, presentationOf, viewConfigOf } from '../../presentation/levelPresentation';
import {
  resolveCrowdAppearance,
  markCrowdAppearance,
  crowdShirt,
  writeCrowdAppearance,
  renderedCrowdLook,
  crowdVertexLayout,
} from '../characters/CrowdAppearance';
import type { CrowdAccessories } from '../characters/CrowdAccessories';
import { infectedContactDistance } from '../../sim/ai/CharacterSeparation';
import { useBakedCivilianPose, canHoldCrowdPose } from '../lodPolicy';
import { CrowdVisibility } from '../CrowdVisibility';
// E07 GPU skinned crowd path, adapted from Bruno InstancedGroup.js (MIT).
import { StaticCorpses } from '../characters/StaticCorpses';
import { corpseLayout, corpsePose, corpsePoses } from '../characters/CorpseLayout';
import { CrowdFootwork, CrowdLocomotion } from '../characters/CrowdLocomotion';
import { InfectedMoves, getUpSpan } from '../characters/InfectedMoves';
import { infectedDefinitions, infectedTraits } from '../../data/infected';
import { GaitPhase } from '../characters/GaitPhase';
import { CrowdFigureProbe } from '../characters/CrowdFigureProbe';
import {
  Color,
  Euler,
  Group,
  InstancedMesh,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  Matrix4,
  type MeshLambertNodeMaterial,
  Quaternion,
  Vector3,
  StreamDrawUsage,
  type DataTexture,
} from 'three/webgpu';
import type { Materials } from '../Materials';
import { civilianMaterial } from './CivilianMaterial';
import { AssetRegistry } from '../../assets/registry';
import { coreCivilianModels } from '../../data/npcs';
import type { SimWorld } from '../../sim/world/SimWorld';
import { framesPerClip, civilianClips } from '../characters/bakeInfected';
import { loadGate } from '../../assets/loadGate';
import { isCrowdGun } from './crowdWeapons';
import { RoutineProps, cupSocket } from './RoutineProps';
import { sitHipHeight } from '../../sim/npc/seats';
import { uprightHand } from './civilianGrip';
import type { CivilianProp } from '../../sim/npc/types';
// Measured native finger/handle clearances after q249's hand reduction. The
// maximum hand X is on the palm for these two silhouettes; bring only coffee
// handles back to the fingertip band, retaining about a 1 mm skin margin.
const coffeeGripInset: Record<string, readonly [number, number]> = {
  'npc.civilian-man-b': [0.005, 0.0075],
  'npc.civilian-woman-a': [0.002, 0.002],
};
/** A carried (not aimed) pistol leaves the arm to the clip and turns only the drawn
 * prop, muzzle forward and 0.8 rad down. The older IK low ready (-0.75 rad at 80 % reach) bent the arm in front of the belly; on
 * the pre-slim npc.civilian-woman-a, whose sleeve and forearm are weighted to the hand bone, every hand-bone turn swung the arm
 * into the torso, so the pistol floated at her chest with no hand on it. */
const pistolCarryRotation = new Quaternion()
  .setFromEuler(new Euler(0, 0, -0.8, 'YXZ'))
  .multiply(new Quaternion().setFromUnitVectors(new Vector3(0, 0, 1), new Vector3(1, 0, 0)));
const weaponProps = new Set<string>(['rifle', 'pistol', 'shotgun', 'hunting-rifle', 'pipe', 'bat', 'crowbar']);
import type { CrowdClip } from '../../assets/crowd';
import { CrowdPosePalette } from '../characters/CrowdPosePalette';
import { MotionPresentation, crowdTurnRate } from '../characters/MotionPresentation';
import { CrowdGunAim, crowdGunHolds } from '../characters/GunAim';
import { MotionPhase } from '../characters/MotionPhase';
import { authoredClips, strides } from '../characters/clips';
import { loadMeasure } from '../../assets/loadTiming';
import { loadCivilianBake } from '../../assets/civilianBake';
import { keepsLook } from '../../sim/outbreak/appearance';
import type { EntitySnapshot } from '../../sim/world/types';
import { prepareCivilianGeometry, prepareCivilianRig, type PreparedCivilian } from './prepareCivilianGeometry';
import { EntityCache, fixedEpoch } from '../EntityCache';
import { levelPackage } from '../../sim/missions/levelRegistry';
import { assetView } from '../../assets/viewTraits';
const finishedPose = (e: EntitySnapshot) => ({ ...e.transform, y: e.transform.y - 0.7 });
// Cache prepared CPU geometry, including LOD simplification; each scene owns a clone.
const preparedCrowds = new Map<string, PreparedCivilian>();
// Retain at most the twelve core models' two common tiers. Different campaign casts
// must not accumulate pose atlases across repeated loads.
const preparedCrowdLimit = coreCivilianModels.length * 2;
/** Keeps a pristine copy of a body's bake for the next level (most recently used last, oldest evicted). */
function rememberPreparedCrowd(key: string, cached: PreparedCivilian | undefined, baked: PreparedCivilian): void {
  preparedCrowds.delete(key);
  preparedCrowds.set(key, cached || { ...baked, geometry: baked.geometry.clone(), shirtColor: baked.shirtColor?.clone() });
  if (preparedCrowds.size > preparedCrowdLimit) {
    const oldest = preparedCrowds.keys().next().value!;
    preparedCrowds.get(oldest)!.geometry.dispose();
    preparedCrowds.delete(oldest);
  }
}
const noFigures: readonly EntitySnapshot[] = [];
type Clip = (typeof civilianClips)[number];
type ConversationPosition = { x: number; z: number; tick: number; distance: number; speed: number; yaw: number };
/** Models drawn from the first frame. Any other id found on an entity (`appearance.asset` or `civilian.model`, e.g. the aftermath and shelter skins) gets its lod1/lod2 batches on first sight, so new NPC ids need no code edit. */
/** The crowd model an entity draws with, or null when it is no crowd figure. */
export function crowdModelOf(e: EntitySnapshot): string | null {
  if (e.escort || e.civilian?.enclosureAnimal || e.civilian?.pet || assetView(e.appearance?.asset)?.roleModel) return null;
  const c = e.civilian;
  // Old checkpoints may still contain an adult skin on a protected child.
  if (c?.adult === false && !c.pet) return 'npc.civilian-kid';
  return e.appearance?.asset ?? c?.model ?? (c ? (assetView(c.variant)?.civilianModel ?? 'npc.civilian-man-a') : null);
}
/** Story clips that cycle (beckoning, glancing, the E20 rescue panic and door forcing); the rest hold their last frame. */
const loopingStory = new Set<string>([
  'npc-wave-in',
  'npc-glance',
  'npc-bang',
  'npc-plead',
  'npc-press',
  'npc-cower',
  'npc-hug',
  'ff-pry',
  'npc-stand-back',
]);
const windups = new Map(infectedDefinitions.map(d => [d.id, d.windup]));
/** Lane G's civilian panic and infected tier clips when baked, else the closest shared clip. */
const clipOr = (name: string, fallback: Clip): Clip => ((civilianClips as readonly string[]).includes(name) ? (name as Clip) : fallback);
const tierGait = {
  frail: clipOr('infected-frail', 'infected-run'),
  average: clipOr('infected-lurch', 'infected-run'),
  athletic: clipOr('infected-sprint', 'infected-run'),
} as const;
const civStartle = clipOr('civ-startle', 'hurt'),
  civFlee = clipOr('civ-flee', 'run'),
  civGrabbed = clipOr('civ-grabbed', 'hurt');
/**
 * The infected clip always follows the actual ground speed: idle/search below 0.2 m/s, lurch (frail shuffle) below run
 * speed, the tier gait above it. An attack swing only plays while (nearly) standing; a lunge or shove that moves the
 * body faster than 1.2 m/s keeps the legs running. Distance-driven phase (strides) makes the legs match the speed.
 */
export function infectedClip(state: string, speed: number, tier: 'frail' | 'average' | 'athletic', windup: boolean): Clip {
  if (state === 'dead') return 'death-back';
  // Below 0.1 m/s the body is standing (sim jitter and arrival creep); gait there would read as moon-walking.
  if (state === 'attack' && speed <= 0.1) return windup ? 'windup' : 'swing';
  if (speed > 2.6) return tierGait[tier];
  if (speed > 0.1) return slowGait[tier];
  return state === 'search' ? infectedSearch : infectedIdle;
}
/** Wandering infected never jog upright: below run speed every tier lurches (frail shuffles), arms forward. */
const slowGait = {
  frail: clipOr('infected-frail', 'shamble'),
  average: clipOr('infected-lurch', 'shamble'),
  athletic: clipOr('infected-lurch', 'shamble'),
} as const;
const infectedIdle = clipOr('infected-idle', 'idle'),
  infectedSearch = clipOr('infected-search', 'idle');
/** One human crowd draw regardless of density; poses, veins, eyes and clothing vary per instance. */
class CivilianBatch extends Group {
  private readonly corpses = new StaticCorpses();
  private readonly probe = new CrowdFigureProbe();
  private locomotion!: CrowdLocomotion;
  private gunAim!: CrowdGunAim;
  private poses!: CrowdPosePalette;
  private mesh!: InstancedMesh;
  private releaseMaterial?: () => void;
  private bakedClip!: CrowdClip;
  private readonly hand = new Matrix4();
  private readonly gunDirection = new Vector3();
  private readonly squashScale = new Vector3(1.16, 0.08, 1.16);
  private readonly carryRotation = new Quaternion();
  private readonly carryScale = new Vector3();
  private readonly carryDirection = new Vector3();
  private readonly carryFore = new Matrix4();
  private readonly tilt = new Matrix4();
  private readonly spoutPoint = new Vector3();
  private gripTriangles: Float32Array = new Float32Array();
  private gripReach = 0.07;
  private coffeeReach = 0.07;
  private texture!: DataTexture;
  private readonly transform = new Matrix4();
  private readonly sway = new Matrix4();
  private readonly epoch = (): number => this.world.entities.restoreEpoch;
  private readonly motion = new MotionPhase(this.epoch);
  private strideScale = 1;
  private seatHipCorrection = 0;
  private readonly capacity: number;
  private readonly corpseLod: 'lod1' | 'lod2';
  private readonly frame: InterleavedBufferAttribute;
  private readonly tint: InterleavedBufferAttribute;
  /** Infection overlay per instance: x skin blend toward ash-green, y eye glow, z blood (negative for a routine grip); w is the
   * displayed pose-atlas row. Packed so the draw stays within WebGPU's 8 vertex buffers (a separate `_pose_frame`
   * buffer made the pipeline invalid: every pedestrian vanished on WebGPU while props and shadows still drew). */
  private readonly overlay: InterleavedBufferAttribute;
  private readonly shirt = new Color();
  private registry?: AssetRegistry;
  private surface?: CrowdSurfaceBinding;
  source = 'glb';
  /** lod2 = the far band; lod1 = the near band; lod0 = the few closest figures (CrowdVisibility heroes). */
  get distant(): boolean {
    return this.lod === 'lod2';
  }
  constructor(
    readonly world: SimWorld,
    readonly model: string,
    readonly lod: 'lod0' | 'lod1' | 'lod2',
    private readonly visibility: CrowdVisibility,
    private readonly shading?: Materials,
    private readonly props?: RoutineProps,
    private readonly gait = new GaitPhase(),
    private readonly footwork = new CrowdFootwork(),
    private readonly moves = new InfectedMoves(),
    private readonly presentation = new MotionPresentation(crowdTurnRate),
    private readonly accessories?: CrowdAccessories,
    private readonly sharedRegistry?: AssetRegistry,
    private readonly conversationPositions = new EntityCache<ConversationPosition>(fixedEpoch),
    private readonly lowTier: () => boolean = () => false,
  ) {
    super();
    this.registry = sharedRegistry;
    const config = viewConfigOf(world);
    if (config.actors.staticNpcMatrices) {
      this.matrixAutoUpdate = this.matrixWorldAutoUpdate = false;
      this.corpses.matrixAutoUpdate = this.corpses.matrixWorldAutoUpdate = false;
    }
    // A level with a strict population sizes every model's mutable pose rows for it. The capacity is read only where
    // the level sets one.
    const tier = () => (this.lowTier() ? 'low' : 'high');
    const { civilianCapacity: capacity, civilianCorpseLod: corpseLod } = config.crowd;
    this.capacity = capacity.low === capacity.high ? capacity.high : capacity[tier()];
    // Settled bodies retain the detailed clothing/body surface unless the level freezes them far;
    // freeze this choice so quality changes cannot duplicate settled bodies.
    this.corpseLod = corpseLod.low === corpseLod.high ? corpseLod.high : corpseLod[tier()];
    // The fields are consumed together. One stream avoids three WebGPU writes
    // per visible model while retaining every float and attribute location.
    const data = new InstancedInterleavedBuffer(new Float32Array(this.capacity * 9), 9, 1).setUsage(StreamDrawUsage);
    this.frame = new InterleavedBufferAttribute(data, 1, 0);
    this.tint = new InterleavedBufferAttribute(data, 4, 1);
    this.overlay = new InterleavedBufferAttribute(data, 4, 5);
    this.name = 'civilian-crowd';
    this.add(this.corpses);
    this.probe.lod = lod;
  }
  async init(): Promise<void> {
    await loadGate.foreground();
    await loadGate.wait();
    const key = `${this.model}:${this.lod}`;
    const { model, cached, baked } = await this.loadBakedBody(key);
    this.gunAim = new CrowdGunAim(model, baked.clip.parts);
    this.strideScale = baked.strideScale;
    // Retargeted bodies have different pelvis heights. Seat anchors describe
    // the shared authored rig; compensate once from this body's baked sit pose.
    const hip = baked.clip.parts.indexOf('hip');
    if (hip >= 0)
      this.seatHipCorrection =
        sitHipHeight - baked.clip.matrices[(civilianClips.indexOf('npc-sit') * framesPerClip * baked.clip.parts.length + hip) * 16 + 13];
    this.locomotion = new CrowdLocomotion(model, baked.clip, this.footwork);
    this.probe.sole = this.locomotion.sole;
    if (key) rememberPreparedCrowd(key, cached, baked);
    this.gripTriangles = baked.gripTriangles!;
    this.gripReach = baked.gripReach!;
    this.coffeeReach = this.gripReach - (this.lod === 'lod2' ? 0 : (coffeeGripInset[this.model]?.[this.lod === 'lod0' ? 0 : 1] ?? 0));
    baked.geometry.userData.crowdLod = this.lod;
    this.accessories?.registerSkull(this.model, baked.geometry);
    baked.geometry.setAttribute('_clip_frame', this.frame);
    baked.geometry.setAttribute('_variant', this.tint);
    baked.geometry.setAttribute('_overlay', this.overlay);
    this.bakedClip = baked.clip;
    this.poses = new CrowdPosePalette(baked.clip, this.capacity, undefined, this.epoch);
    this.texture = this.poses.texture;
    const material = this.buildInstancedMesh(baked);
    // Every cast can die; warm all three frozen poses in the exact LOD band
    // used by settled bodies so first deaths never bake geometry or shaders.
    if (this.lod === this.corpseLod)
      for (const death of corpsePoses) {
        // Stream the same poses one at a time; baking all three beside shader
        // compilation can otherwise consume a whole gameplay frame.
        if (this.world.missions?.state.phase === 'playing') await loadGate.wait();
        this.corpses.prepare(
          `${this.model}:${death}`,
          baked.geometry,
          material,
          baked.clip,
          civilianClips.indexOf(death) * framesPerClip + framesPerClip - 1,
          true,
        );
      }
    this.add(this.mesh);
    this.update();
  }
  /** Loads the GLB rig and the baked crowd geometry (from the retained cache when possible) and checks the v2 contract. */
  private async loadBakedBody(key: string) {
    const loadedSkin = (this.registry ??= new AssetRegistry(() => {}, {
      materials: this.shading,
      textureSize: this.lowTier() ? 512 : 1024,
    })).loadAsset(this.model, this.lod);
    const cached = preparedCrowds.get(key) ?? (await loadCivilianBake(this.model, this.lod));
    // Level handover (10-20): the appearance marking is a pure function of the baked vertices. Mark the retained copy
    // once; every level then clones an already marked geometry instead of re-marking it (~50-150 ms per model at 1x).
    if (cached && !cached.marked) {
      markCrowdAppearance(cached.geometry);
      cached.marked = true;
    }
    // CPU bake rigs omit meshes and textures. The renderer owns the original atlas and skeleton.
    const loaded = await loadedSkin;
    if (loaded.userData.placeholder) throw new Error(`${this.model} is missing its v2 civilian asset`);
    const model = loaded as Group;
    prepareCivilianRig(model, this.model);
    this.source = 'glb';
    if (cached)
      for (const name of cached.clip.parts)
        if (!model.getObjectByName(name)) {
          const joint = model.clone(false);
          joint.name = name;
          joint.position.set(0, 0, 0);
          model.add(joint);
        }
    const baked = cached
      ? { ...cached, geometry: cached.geometry.clone(), shirtColor: cached.shirtColor?.clone() }
      : await prepareCivilianGeometry(model, this.model);
    if (!baked.clip.binds || !baked.geometry.hasAttribute('_skin'))
      throw new Error(`${this.model} is missing the v2 skinned crowd contract`);
    baked.texture = crowdTexture(model);
    if (!baked.marked) {
      markCrowdAppearance(baked.geometry);
      baked.marked = true;
    }
    return { model, cached, baked };
  }
  /** The shared civilian material and the instanced mesh whose matrices feed the graph through geometry attributes. */
  private buildInstancedMesh(baked: PreparedCivilian) {
    const shared = civilianMaterial(this.shading, baked.doubleSided, this.texture, {
      bindRow: this.poses.bindRow,
      atlas: baked.texture,
      toyEyes: toyEyeModels.has(this.model),
    });
    const material = shared.material;
    this.releaseMaterial = shared.release;
    const surface = (this.surface = {
      bind: () => shared.bindTexture(this.texture, baked.texture),
      textures: baked.texture ? [baked.texture] : [],
      pose: this.texture,
    });
    crowdSurfaceBindings.set(baked.geometry, surface);
    this.mesh = new InstancedMesh(baked.geometry, material, this.capacity);
    this.mesh.userData.preRenderTextures = [this.texture, ...(baked.texture ? [baked.texture] : [])];
    this.mesh.userData.preRenderSolo = true;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    this.mesh.castShadow = !this.distant;
    this.mesh.receiveShadow = true;
    // update() hides distant-from-camera casters at spawn. Their close-band
    // shadow graph still belongs to the loading warm-up, before boarding.
    this.mesh.userData.preRenderCastShadow = !this.distant && !this.lowTier();
    this.mesh.instanceMatrix.setUsage(StreamDrawUsage);
    const matrices = new InstancedInterleavedBuffer(this.mesh.instanceMatrix.array, 16, 1).setUsage(StreamDrawUsage);
    for (let i = 0; i < 4; i++) baked.geometry.setAttribute(`_crowd${i}`, new InterleavedBufferAttribute(matrices, 4, i * 4));
    this.mesh.onBeforeRender = () => {
      surface.bind();
      matrices.version = this.mesh.instanceMatrix.version;
      matrices.clearUpdateRanges();
      matrices.addUpdateRange(0, this.mesh.count * 16);
    };
    // The shared graph performs its full transform through geometry attributes.
    // Keep Three's instancing API, but omit its redundant implicit transform.
    Object.defineProperty(this.mesh, 'isInstancedMesh', { value: false, writable: true });
    this.mesh.userData.staticInstanceAttributes = true;
    this.mesh.userData.staticInstancePosition = material.positionNode;
    this.mesh.onAfterRender = () => this.probe.draw();
    return material;
  }
  update(alpha = 1, low = false, shotId?: number, figures?: readonly EntitySnapshot[]): void {
    this.probe.begin();
    this.deadFeet.clear();
    this.corpses.begin(
      id => this.world.entities.get(id),
      e => (e.civilian?.state === 'finished' && !e.infected ? finishedPose(e) : corpseLayout(this.world).place(e)),
    );
    if (!this.mesh) return;
    let index = 0,
      shadowPixels = 0;
    const renderTick = Math.max(0, this.world.tick + alpha - 1);
    const shot = shotId === undefined ? undefined : this.world.entities.get(shotId);
    for (const e of shot ? [shot] : (figures ?? this.world.entities.iterate())) {
      const pixels = this.drawPerson(e, index, alpha, low, shotId, renderTick);
      if (pixels === undefined) continue;
      index++;
      shadowPixels = Math.max(shadowPixels, pixels);
    }
    if (shotId !== undefined) return; // The next render rebuilds the complete batch once.
    // Full sun silhouettes matter in the close game camera (high tier; low keeps the shared contact shadows). Wider views retain
    // the shared contact shadows; hysteresis prevents caster toggling at an edge.
    this.mesh.castShadow = !low && !this.distant && shadowPixels > (this.mesh.castShadow ? 128 : 156);
    this.mesh.count = index;
    this.mesh.visible = index > 0;
    if (index) {
      this.mesh.instanceMatrix.clearUpdateRanges();
      this.mesh.instanceMatrix.addUpdateRange(0, index * 16);
      this.mesh.instanceMatrix.needsUpdate = true;
      const data = this.frame.data;
      data.clearUpdateRanges();
      data.addUpdateRange(0, index * data.stride);
      data.needsUpdate = true;
    }
  }
  /** One person of this batch's model: staging, the finished body, culling and LOD band, then the clip, pose, held prop and
   * instance at `index`. Returns the projected pixels when an instance was written, else undefined. */
  private drawPerson(
    e: EntitySnapshot,
    index: number,
    alpha: number,
    low: boolean,
    shotId: number | undefined,
    renderTick: number,
  ): number | undefined {
    if (index >= this.capacity && !e.corpse) return undefined;
    // Match once before projection: the other nineteen model/LOD batches
    // need no culling work for this person (or for ordinary infected).
    const c = e.civilian;
    const model = crowdModelOf(e);
    if (model !== this.model) return undefined;
    const personCues = this.personCues(e, c);
    const conversationStart = this.conversationStart(e, c, personCues);
    const conversationStep = this.conversationStep(e, personCues, conversationStart);
    const workSpot = this.workSpot(e, c, personCues, conversationStep);
    const { drawTransform } = workSpot;
    // Permanently dead civilians use the same ground-body layer as settled infected. Keep their final fall pose,
    // appearance and position; leaving them in the living batch lets them cover a passer-by's legs.
    if (c?.state === 'finished' && !e.infected && e.health.current <= 0 && this.world.tick - c.entered >= 120) {
      if (this.lod === this.corpseLod && !e.hidden && !this.corpses.has(e.id)) {
        const pose = finishedPose(e);
        this.transform.makeRotationY(pose.yaw).setPosition(pose.x, pose.y, pose.z);
        this.tintOf(e, index, 1);
        const source =
          this.accessories?.corpseSource(e, this.mesh.geometry, this.model, this.bakedClip.parts.indexOf('head')) ?? this.mesh.geometry;
        if (this.surface) crowdSurfaceBindings.set(source, this.surface);
        this.corpses.place(
          e,
          `${this.model}:death-side`,
          source,
          this.mesh.material as MeshLambertNodeMaterial,
          this.bakedClip,
          civilianClips.indexOf('death-side') * framesPerClip + framesPerClip - 1,
          this.transform,
          this.shirt,
          [c.veins, 0, 0],
          String(e.id),
          [],
          resolveCrowdAppearance(e),
        );
      }
      return undefined;
    }
    // Settled corpses become static instances once, wherever the camera is; they are never culled or LOD-switched.
    if (e.ashDeath) return undefined; // CrowdView owns the char, crumble and retained heap.
    if (e.corpse) {
      if (this.lod === this.corpseLod && !e.civilian && e.infected && keepsLook(e)) this.place(e, index, alpha);
      return undefined;
    }
    // Conservative animated bounds retain limbs, falling bodies and interpolated motion.
    if (shotId === undefined && !this.visibility.visible(drawTransform.x, drawTransform.y + 0.2, drawTransform.z, 1.8)) return undefined;
    const pixels = this.visibility.pixels(drawTransform.x, drawTransform.y, drawTransform.z, e.civilian?.adult === false ? 1.3 : 1.8);
    // Downed figures keep the same projected detail band as their living
    // neighbours; halving their size estimate made close bodies look shredded.
    if (
      (shotId !== undefined && !this.visibility.visible(e.transform.x, e.transform.y + 0.2, e.transform.z, 1.8)
        ? 'lod1'
        : this.visibility.band(
            e.id,
            !viewConfigOf(this.world).crowd.humanCorpseDetail && (e.health?.current ?? 1) <= 0 ? pixels * 0.55 : pixels,
            this.model,
          )) !== this.lod
    )
      return undefined;
    if (!e.civilian && e.infected && keepsLook(e)) return this.place(e, index, alpha, low) ? pixels : undefined;
    if (!c || c.pet || e.hidden || c.state === 'infected') return undefined;
    const person = e as CivilianPerson;
    const personActivity = this.personActivity(person, c, personCues, conversationStep, workSpot);
    const personClip = this.personClip(person, c, personCues, conversationStep, workSpot, personActivity);
    const personPhase = this.personPhase(person, c, alpha, renderTick, conversationStep, workSpot, personActivity, personClip);
    const personTransform = this.personTransform(person, c, alpha, conversationStep, workSpot, personActivity, personClip, personPhase);
    const personProp = this.personProp(person, c, low, personActivity, personClip, personTransform);
    const personLocomotion = this.personLocomotion(
      person,
      renderTick,
      personCues,
      personActivity,
      personClip,
      personPhase,
      personTransform,
      personProp,
    );
    const personGesture = this.personGesture(person, c, renderTick, personCues, personActivity, personLocomotion, personProp);
    const personHold = this.personHold(person, c, renderTick, personActivity, personGesture, personProp, personLocomotion);
    this.personWrite(person, c, index, personActivity, personClip, personPhase, personTransform, personHold, personProp, personLocomotion);
    return pixels;
  }
  /** Who speaks, joins a conversation or stands as the gate guard, and the closing pose. */
  private personCues(e: EntitySnapshot, c: EntitySnapshot['civilian']) {
    const closingPose = presentationOf(this.world).camera?.closingPose?.(this.world, e);
    const lineSpeaker = !!c && speakingNpc(this.world, e.id);
    const bubbleLine = !!c && bubbleSpeaker(this.world, e.id);
    const holdsStoryClip = lineSpeaker && !!presentationOf(this.world).story?.holdsStoryClip?.(this.world, e);
    const speaking = lineSpeaker && !holdsStoryClip && c?.state === 'calm';
    const gateGuard = !!c && c.state === 'calm' && zooGateGuard(this.world, e.id);
    const armoryBriefing = !!c && c.state === 'calm' && joiningArmoryBriefing(this.world, e.id);
    const joining = !!c && c.state === 'calm' && (joiningHangarConversation(this.world, e.id) || gateGuard || armoryBriefing);
    return { closingPose, lineSpeaker, bubbleLine, holdsStoryClip, speaking, gateGuard, armoryBriefing, joining };
  }
  /** A conversation keeps its own presented position: it ends on combat, flight, injury or hiding, and starts
   * beside the courier (the zoo gate guard may start on a clear spot near her when he is off screen). */
  private conversationStart(e: EntitySnapshot, c: EntitySnapshot['civilian'], personCues: PersonCues) {
    const { speaking, gateGuard, armoryBriefing, joining } = personCues;
    let conversation = this.conversationPositions.get(e.id);
    // Combat, flight, injury or a hidden actor must follow the authoritative body immediately.
    if (conversation && (!c || c.state !== 'calm' || e.hidden || e.health.current <= 0)) {
      this.conversationPositions.delete(e.id);
      conversation = undefined;
    }
    if ((speaking || joining) && !conversation) {
      let start = e.transform;
      // The sergeant's briefing walk starts at his real post and walks in; only the zoo gate guard may still start beside the courier.
      if (gateGuard && !armoryBriefing && !this.visibility.visible(e.transform.x, e.transform.y + 0.2, e.transform.z, 1.8)) {
        const player = this.world.entities.get(1)!.transform,
          dx = e.transform.x - player.x,
          dz = e.transform.z - player.z;
        const length = Math.hypot(dx, dz) || 1;
        for (const angle of [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8, Math.PI]) {
          const cos = Math.cos(angle),
            sin = Math.sin(angle);
          const candidate = {
            ...e.transform,
            x: player.x + ((dx * cos - dz * sin) / length) * 3,
            z: player.z + ((dx * sin + dz * cos) / length) * 3,
          };
          if (this.world.infected?.nav.clear(candidate.x, candidate.z, 0.35) === false) continue;
          start = candidate;
          break;
        }
      }
      conversation = { x: start.x, z: start.z, tick: this.world.tick, distance: 0, speed: 0, yaw: e.transform.yaw };
      this.conversationPositions.set(e.id, conversation);
    }
    return { conversation };
  }
  /** The conversation position walks toward its spot beside the courier (clear of the level's props), steering
   * around solids without the simulation's path search; it ends once the line is over and the spot is reached. */
  private conversationStep(e: EntitySnapshot, personCues: PersonCues, conversationStart: ConversationStart) {
    const { speaking, joining } = personCues;
    let { conversation } = conversationStart;
    let conversationSpeed = conversation?.speed ?? 0,
      conversationYaw = conversation?.yaw ?? e.transform.yaw;
    if (conversation) {
      const player = this.world.entities.get(1)!.transform;
      let dx = e.transform.x - player.x,
        dz = e.transform.z - player.z;
      let length = Math.hypot(dx, dz);
      if (length < 0.001) {
        dx = Math.cos(e.transform.yaw);
        dz = -Math.sin(e.transform.yaw);
        length = 1;
      }
      const distance = Math.max(2.25, Math.min(3, length));
      let goal = speaking || joining ? { x: player.x + (dx / length) * distance, z: player.z + (dz / length) * distance } : e.transform;
      const clearOf = speaking || joining ? presentationOf(this.world).story?.clearOf?.(this.world, e.id) : undefined;
      if (clearOf && length > 3) {
        // Keep the handoff props from masking her when the courier stands beside the canister.
        for (const angle of [0, 0.8, -0.8, 1.4, -1.4]) {
          const cos = Math.cos(angle),
            sin = Math.sin(angle);
          const candidate = { x: player.x + ((dx * cos - dz * sin) / length) * 3, z: player.z + ((dx * sin + dz * cos) / length) * 3 };
          if (clearOf.some(prop => Math.hypot(candidate.x - prop.x, candidate.z - prop.z) < 2.2)) continue;
          if (this.world.infected?.nav.clear(candidate.x, candidate.z, 0.35) === false) continue;
          goal = candidate;
          break;
        }
      }
      const gx = goal.x - conversation.x,
        gz = goal.z - conversation.z,
        remaining = Math.hypot(gx, gz);
      const dt = Math.max(0, Math.min(1, (this.world.tick - conversation.tick) / 60));
      const step = Math.min(remaining, dt * 1.5);
      if (dt > 0) conversationSpeed = 0;
      if (remaining > 0.001 && step > 0) {
        const nav = this.world.infected?.nav;
        const origin = { x: conversation.x, z: conversation.z };
        // Steer around nearby solids without touching the simulation's path search state.
        for (const angle of [0, 0.55, -0.55, 1.1, -1.1, 1.57, -1.57]) {
          const cos = Math.cos(angle),
            sin = Math.sin(angle);
          const sx = ((gx * cos - gz * sin) / remaining) * step,
            sz = ((gx * sin + gz * cos) / remaining) * step;
          if (nav && !nav.visible(origin, { x: origin.x + sx, z: origin.z + sz }, 0.35)) continue;
          conversation.x += sx;
          conversation.z += sz;
          conversation.distance += step;
          conversationYaw = -Math.atan2(sz, sx);
          conversationSpeed = 1.5;
          break;
        }
      }
      conversation.tick = this.world.tick;
      conversation.speed = conversationSpeed;
      conversation.yaw = conversationYaw;
      if (!speaking && !joining && remaining < 0.02) {
        this.conversationPositions.delete(e.id);
        conversation = undefined;
      }
    }
    return { conversation, conversationSpeed, conversationYaw };
  }
  /** The researcher and guards occasionally take a short, clear step to a nearby work spot and back; the drawn transform. */
  private workSpot(e: EntitySnapshot, c: EntitySnapshot['civilian'], personCues: PersonCues, conversationStep: ConversationStep) {
    const { closingPose } = personCues;
    const { conversation } = conversationStep;
    // The researcher and guards occasionally take a short, clear step to a nearby work spot and back.
    const working = !conversation && c?.state === 'calm' && !!presentationOf(this.world).story?.workSpot?.(this.world, e.id);
    const cycle = (((this.world.tick / 60 + idleOffset(e.id) * 4) % 18) + 18) % 18;
    const excursion = cycle < 2 ? cycle * 0.5 : cycle < 8 ? 1 : cycle < 10 ? (10 - cycle) * 0.5 : 0;
    const direction = e.id % 2 ? 1 : -1;
    const workPoint = { x: e.transform.x + direction * excursion, z: e.transform.z };
    const workClear =
      !!working && (this.world.infected?.nav.visible(e.transform, { x: e.transform.x + direction, z: e.transform.z }, 0.35) ?? true);
    const workSpeed = workClear && (cycle < 2 || (cycle >= 8 && cycle < 10)) ? 0.5 : 0;
    const drawTransform =
      closingPose ??
      (conversation
        ? { ...e.transform, x: conversation.x, z: conversation.z }
        : workClear
          ? {
              ...e.transform,
              ...workPoint,
              yaw: workSpeed ? (cycle < 2 ? (direction > 0 ? 0 : Math.PI) : direction > 0 ? Math.PI : 0) : e.transform.yaw,
            }
          : e.transform);
    return { cycle, excursion, workClear, workSpeed, drawTransform };
  }
  /** State flags, speed, the routine and story clips, talking and pointing. */
  private personActivity(
    e: CivilianPerson,
    c: NonNullable<EntitySnapshot['civilian']>,
    personCues: PersonCues,
    conversationStep: ConversationStep,
    workSpot: WorkSpot,
  ) {
    const { closingPose, bubbleLine, holdsStoryClip, speaking } = personCues;
    const { conversation, conversationSpeed } = conversationStep;
    const { workSpeed } = workSpot;
    const down = c.state === 'down' || c.state === 'finished' || (this.world.tick < c.knockedUntil && !holdsStoryClip);
    const rising = c.state === 'rising',
      startle = c.state === 'alarmed' && !!c.panic;
    const motion = e.motion ?? this.motion.sample(e.id, this.world.tick, e.transform.x, e.transform.z);
    const speed = conversation ? conversationSpeed : workSpeed || (closingPose || (e.motion && !e.motion.moving) ? 0 : motion.speed);
    const activity = c.schedule?.[c.scheduleStep ?? 0];
    // A sitter that is not at its seat (moved off by a fight/flight) never keeps the sitting pose or the seat lift.
    // Physics keeps the civilian at the clear approach point; the seated
    // presentation moves onto the seat anchor below. Navigation can snap
    // that approach over 1.2 m from the bench, so test the authored approach
    // rather than rejecting a sitter that has reached its own destination.
    const offSeat = !!activity?.seat && Math.hypot(e.transform.x - activity.target.x, e.transform.z - activity.target.z) > 0.75;
    const performing = c.state === 'calm' && !!c.activityUntil && !offSeat;
    const elapsed = (this.world.tick - (c.activityStarted ?? this.world.tick)) / 60;
    const noticingSeated = c.state === 'alarmed' && !!activity?.seat && !!c.activityUntil && !offSeat;
    const noticeElapsed = (this.world.tick - c.entered) / 60;
    const routineClip: Clip =
      activity?.activity === 'stand'
        ? 'npc-stand-up'
        : activity?.activity === 'sit'
          ? elapsed < 0.6
            ? 'npc-sit-down'
            : 'npc-sit'
          : activity?.activity === 'water'
            ? 'npc-water'
            : activity?.activity === 'chat'
              ? 'npc-gesture'
              : 'npc-look-around';
    const annoyed = c.state === 'annoyed' && this.world.tick - c.entered < 24;
    const walkClip: Clip =
      activity?.prop === 'cane' ? 'npc-cane' : activity?.prop ? 'npc-carry' : e.id % 2 ? 'npc-walk' : 'npc-walk-relaxed';
    // E19 story beats override the routine (render-only, set by the mission script).
    const storyClip =
      !down && !rising && c.story && (civilianClips as readonly string[]).includes(c.story.clip) ? (c.story.clip as Clip) : null;
    // A bubble already points at the simulation actor. Keep scripted physical
    // actions such as prying and banging, and animate only an idle speaker.
    const bubbleTalking = (!storyClip || storyClip === 'idle') && bubbleLine;
    const talking = !down && !rising && c.state === 'calm' && (speaking || bubbleTalking);
    const pointing = talking ? presentationOf(this.world).story?.pointing?.(this.world) : undefined;
    const conversationClip = talking ? (pointing !== undefined ? 'npc-gesture' : (talkClip(e.id, this.world.tick) as Clip)) : null;
    return {
      down,
      rising,
      startle,
      motion,
      speed,
      activity,
      performing,
      elapsed,
      noticingSeated,
      noticeElapsed,
      routineClip,
      annoyed,
      walkClip,
      storyClip,
      talking,
      pointing,
      conversationClip,
    };
  }
  /** The clip: conversation, story beat, reactions, routine or gait; waiting idles and the closing pose. */
  private personClip(
    e: CivilianPerson,
    c: NonNullable<EntitySnapshot['civilian']>,
    personCues: PersonCues,
    conversationStep: ConversationStep,
    workSpot: WorkSpot,
    personActivity: PersonActivity,
  ) {
    const { closingPose } = personCues;
    const { conversation } = conversationStep;
    const { workClear } = workSpot;
    const {
      down,
      rising,
      startle,
      speed,
      activity,
      performing,
      elapsed,
      noticingSeated,
      noticeElapsed,
      routineClip,
      annoyed,
      walkClip,
      storyClip,
      talking,
      conversationClip,
    } = personActivity;
    let clip: Clip =
      conversationClip ??
      (storyClip && (c.state === 'calm' || (c.state === 'grabbed' && storyClip === 'swing'))
        ? storyClip
        : annoyed
          ? 'stagger-left'
          : c.state === 'down'
            ? 'infection-collapse'
            : down
              ? 'death-side'
              : rising
                ? 'infection-rise'
                : c.state === 'bitten'
                  ? 'infection-stagger'
                  : c.state === 'grabbed'
                    ? c.panic
                      ? civGrabbed
                      : 'hurt'
                    : startle
                      ? civStartle
                      : c.state === 'alarmed'
                        ? noticingSeated && noticeElapsed < 0.6
                          ? 'npc-stand-up'
                          : 'npc-look-around'
                        : performing && activity?.activity !== 'walk'
                          ? routineClip
                          : speed > 2.5
                            ? c.panic && c.state === 'flee'
                              ? civFlee
                              : 'run'
                            : speed > 0.06
                              ? walkClip
                              : c.schedule
                                ? 'npc-look-around'
                                : 'idle');
    if ((conversation || workClear) && speed > 0.06) clip = 'npc-walk-relaxed';
    // Waiting civilians in the war/aftermath keep their hands close, with individual gestures.
    if (
      (!storyClip || hangarCastMember(this.world, e.id)) &&
      !talking &&
      !down &&
      !rising &&
      speed <= 0.06 &&
      (c.state === 'hide' ||
        c.state === 'flee' ||
        (c.state === 'calm' && (!performing || activity?.activity === 'chat' || (activity?.activity === 'stand' && elapsed >= 0.6)))) &&
      !c.ally &&
      !activity?.prop &&
      // Keyed by the time-of-day preset (a district sandbox in a level's look idles like that level).
      (levelConfig(levelPackage(this.world.districts?.composition.timeOfDay ?? this.world.scenario)).crowd.waitingIdles ||
        hangarCastMember(this.world, e.id))
    )
      clip = waitingIdle(e.id, e.appearance?.handProp, c.state === 'hide' || c.state === 'flee');
    if (hangarCastMember(this.world, e.id) && !talking && !down && !rising && c.state === 'calm' && c.ally && speed <= 0.06)
      clip = waitingIdle(e.id, 'rifle');
    if (
      e.passengerOf === undefined &&
      !(performing && activity?.seat) &&
      speed > 0.06 &&
      !strides[clip] &&
      !down &&
      !rising &&
      c.state !== 'grabbed' &&
      c.state !== 'bitten'
    )
      clip = speed > 2.5 ? civFlee : walkClip;
    if (closingPose) clip = 'idle';
    return { clip: clip as Clip };
  }
  /** The clip phase (gait, reaction, routine or story frame). */
  private personPhase(
    e: CivilianPerson,
    c: NonNullable<EntitySnapshot['civilian']>,
    alpha: number,
    renderTick: number,
    conversationStep: ConversationStep,
    workSpot: WorkSpot,
    personActivity: PersonActivity,
    personClip: PersonClip,
  ) {
    const { conversation } = conversationStep;
    const { cycle, excursion, workClear } = workSpot;
    const { down, rising, startle, motion, speed, elapsed, noticingSeated, noticeElapsed, annoyed, storyClip, talking } = personActivity;
    const { clip } = personClip;
    const duration = authoredClips.get(clip)!.duration,
      gaitDistance = conversation
        ? conversation.distance
        : workClear
          ? Math.floor((this.world.tick / 60 + idleOffset(e.id) * 4) / 18) * 2 +
            (cycle < 2 ? excursion : cycle < 8 ? 1 : cycle < 10 ? 2 - excursion : 2)
          : Math.max(0, motion.distance - (motion.speed * (1 - alpha)) / 60);
    const phase = strides[clip]
      ? this.gait.sample(e.id, gaitDistance, clip, this.strideScale, speed)
      : annoyed
        ? Math.min(1, (this.world.tick - c.entered) / 24)
        : clip === 'npc-sit-down' || clip === 'npc-stand-up'
          ? Math.min(1, (noticingSeated ? noticeElapsed : elapsed) / 0.6)
          : c.state === 'down' || c.state === 'bitten' || rising
            ? Math.min(1, (this.world.tick - c.entered) / Math.max(1, c.until - c.entered))
            : startle
              ? Math.min(civStartle === 'hurt' ? 0.5 : 1, (this.world.tick - c.entered) / Math.max(1, c.until - c.entered))
              : down
                ? 1
                : strides[clip]
                  ? this.gait.sample(e.id, gaitDistance, clip, this.strideScale, motion.speed)
                  : ((renderTick / 60 + idleOffset(e.id)) / duration) % 1;
    const storyElapsed =
      !talking && storyClip && clip === storyClip && !strides[clip]
        ? (this.world.tick - c.story!.start) / 60 / authoredClips.get(clip)!.duration
        : null;
    const storyFrame =
      storyElapsed === null
        ? null
        : loopingStory.has(clip)
          ? (storyElapsed + idleOffset(e.id) / duration) % 1
          : Math.min(0.999, storyElapsed);
    return { duration, phase, storyFrame };
  }
  /** Facing (toward the courier while talking), the presented transform with convulsions and the seat blend; the
   * atlas frame. */
  private personTransform(
    e: CivilianPerson,
    c: NonNullable<EntitySnapshot['civilian']>,
    alpha: number,
    conversationStep: ConversationStep,
    workSpot: WorkSpot,
    personActivity: PersonActivity,
    personClip: PersonClip,
    personPhase: PersonPhase,
  ) {
    const { conversation, conversationSpeed, conversationYaw } = conversationStep;
    const { drawTransform } = workSpot;
    const { down, activity, performing, elapsed, noticingSeated, noticeElapsed, talking } = personActivity;
    const { clip } = personClip;
    const { phase, storyFrame } = personPhase;
    const facingPlayer = this.world.entities.get(1)!.transform;
    const targetYaw = -Math.atan2(facingPlayer.z - drawTransform.z, facingPlayer.x - drawTransform.x);
    const facingCourier =
      conversationSpeed > 0.06
        ? { ...drawTransform, yaw: conversationYaw }
        : talking
          ? { ...drawTransform, yaw: targetYaw }
          : drawTransform;
    const presented = this.presentation.sample(
      e.id,
      facingCourier,
      this.world.tick,
      alpha,
      talking || conversation ? Math.PI : c.ally?.targetId ? 14 : crowdTurnRate,
    );
    // Convulsions while on the ground: a seeded body shudder that grows with the infection.
    this.transform.makeRotationY(
      presented.yaw +
        (down && c.state !== 'finished'
          ? Math.sin(this.world.tick * 0.9 + e.id) * Math.max(c.veins, e.infection ? 0.4 : 0) * (e.infection ? 0.09 : 0.012)
          : 0),
    );
    this.transform.setPosition(presented.x, presented.y - 0.7, presented.z);
    if ((performing || noticingSeated) && activity?.seat) {
      const seatBlend = noticingSeated
        ? Math.max(0, 1 - noticeElapsed / 0.6)
        : activity.activity === 'stand'
          ? Math.max(0, 1 - elapsed / 0.6)
          : Math.min(1, elapsed / 0.6);
      this.transform.setPosition(
        presented.x + (activity.seat.x - presented.x) * seatBlend,
        presented.y - 0.7 + ((activity.seatLift ?? 0) + this.seatHipCorrection) * seatBlend,
        presented.z + (activity.seat.z - presented.z) * seatBlend,
      );
    }
    const frame = civilianClips.indexOf(clip) * framesPerClip + (storyFrame ?? phase) * (framesPerClip - 1);
    return { targetYaw, presented, frame };
  }
  /** The held prop (story, routine, ally weapon, cane) and whether it is held or stowed; the baked-pose shortcut. */
  private personProp(
    e: CivilianPerson,
    c: NonNullable<EntitySnapshot['civilian']>,
    low: boolean,
    personActivity: PersonActivity,
    personClip: PersonClip,
    personTransform: PersonTransform,
  ) {
    const { activity, performing, noticingSeated } = personActivity;
    const { clip } = personClip;
    const { presented, frame } = personTransform;
    // Okafor's v2 body is cane-free; the shared held-prop path replaces the
    // rigid cane baked into his original hand, with the same visible identity.
    const authoredCane = assetView(this.model)?.authoredCane === 'hold' && !!this.bakedClip.binds;
    const carried = e.appearance?.handProp ?? (authoredCane ? 'cane' : undefined);
    const allyProp = c.ally?.weapon === 'hmg' ? 'rifle' : c.ally?.weapon;
    const weaponFirst = viewConfigOf(this.world).crowd.alliesShowGuns && !!c.ally?.gun ? allyProp : undefined;
    const handProp =
      (c.story ? c.story.prop : activity?.prop) ??
      weaponFirst ??
      (carried ? (carried as CivilianProp) : c.ally?.role === 'officer' ? 'pistol' : c.ally?.gun ? 'rifle' : undefined);
    // A gun is only held in an upright pose. Seated, lying (the 'rest' routine), cowering
    // and downed bodies stow it: the aim layer squares the torso to the barrel and twisted a lying survivor around a vertical rifle.
    const stowed =
      !!handProp &&
      isCrowdGun(handProp) &&
      (/sit|death|die|collapse|rise|cower|hug|crawl|knockdown|flung|get-up/.test(clip) ||
        (!!activity?.seat && (performing || noticingSeated)));
    const holding =
      !stowed &&
      !!handProp &&
      (c.state === 'calm' ||
        (c.state === 'flee' && (!!c.ally?.gun || authoredCane)) ||
        (c.state === 'grabbed' && (c.ally?.role === 'officer' || !!c.ally?.gun))) &&
      !!this.props &&
      !!(c.story || c.ally?.gun || c.ally?.role === 'officer' || authoredCane || e.appearance?.handProp !== null);
    const sourceFrame = frame;
    const player = this.world.entities.get(1)!.transform;
    const baked =
      low &&
      !handProp &&
      useBakedCivilianPose(
        e,
        true,
        this.distant,
        this.visibility.renderPixels(e.transform.x, e.transform.y, e.transform.z, e.civilian?.adult === false ? 1.3 : 1.8),
        Math.hypot(presented.x - player.x, presented.z - player.z),
        clip,
      );
    return { authoredCane, handProp, holding, sourceFrame, baked };
  }
  /** The near batch's footwork (stance plants or the baked clip further out) and the speaker's head turn. */
  private personLocomotion(
    e: CivilianPerson,
    renderTick: number,
    personCues: PersonCues,
    personActivity: PersonActivity,
    personClip: PersonClip,
    personPhase: PersonPhase,
    personTransform: PersonTransform,
    personProp: PersonProp,
  ) {
    const { bubbleLine, holdsStoryClip } = personCues;
    const { speed, talking, pointing } = personActivity;
    const { clip } = personClip;
    const { phase } = personPhase;
    const { targetYaw, presented } = personTransform;
    let { frame } = personTransform;
    const { baked } = personProp;
    const blend = this.poses.sample(e.id, clip, frame, renderTick / 60);
    // The near batch is the pixel band: the courier's footwork there, stance plants or the baked clip further out.
    {
      const pose = this.locomotion.presentation;
      pose.frame = frame;
      pose.blend = blend;
      pose.clip = clip;
      pose.phase = phase;
      pose.instance = this.transform;
      pose.scale = this.strideScale;
      pose.speed = speed;
      pose.time = renderTick / 60;
      pose.near = !this.distant;
      const directionBlend = pointing ?? 0;
      const gazeYaw = targetYaw + Math.atan2(Math.sin(-targetYaw), Math.cos(-targetYaw)) * directionBlend;
      const headTurn = Math.atan2(Math.sin(gazeYaw - presented.yaw), Math.cos(gazeYaw - presented.yaw));
      pose.layers =
        (talking || bubbleLine || holdsStoryClip) && Math.abs(headTurn) > 0.01
          ? { headYaw: Math.max(-0.5, Math.min(0.5, headTurn * 0.7)) }
          : undefined;
      pose.style = undefined;
      pose.procedural = !baked;
      pose.cadence = undefined;
      pose.holdDistanceM = undefined;
      frame = this.locomotion.present(e.id, this.poses, pose);
    }
    return { blend, frame };
  }
  /** A walking or seated speaker gestures with the arms over the current torso; legs and activity stay. */
  private personGesture(
    e: CivilianPerson,
    c: NonNullable<EntitySnapshot['civilian']>,
    renderTick: number,
    personCues: PersonCues,
    personActivity: PersonActivity,
    personLocomotion: PersonLocomotion,
    personProp: PersonProp,
  ) {
    const { lineSpeaker, bubbleLine } = personCues;
    const { down, rising, speed, storyClip } = personActivity;
    const { blend } = personLocomotion;
    let { frame } = personLocomotion;
    const { holding } = personProp;
    const seatedBubble =
      bubbleLine && !!storyClip && ['npc-cower', 'npc-sit', 'npc-look-around', 'npc-gesture', 'npc-give'].includes(storyClip);
    if (((lineSpeaker && speed > 0.06) || seatedBubble) && !down && !rising && !holding && c.state !== 'grabbed' && c.state !== 'bitten') {
      // Retain the legs and authored activity while applying an existing gesture relative to the current torso.
      const gestureTime = renderTick / 60 + idleOffset(e.id),
        weight = Math.sin((Math.PI * (gestureTime % 3)) / 3) ** 2;
      const gestureDuration = authoredClips.get('npc-gesture')!.duration;
      const gestureFrame =
        civilianClips.indexOf('npc-gesture') * framesPerClip + ((gestureTime % gestureDuration) / gestureDuration) * (framesPerClip - 1);
      const torso = this.bakedClip.parts.indexOf('torso');
      if (torso >= 0 && weight > 0.01) {
        frame = this.poses.correct(e.id, frame, ...blend, pose => {
          const currentTorso = new Matrix4().fromArray(pose, torso * 16);
          const gestureTorso = this.poses.part(gestureFrame, gestureFrame, 1, torso, new Matrix4()).invert();
          for (const name of ['armL', 'foreArmL', 'handL', 'armR', 'foreArmR', 'handR']) {
            const part = this.bakedClip.parts.indexOf(name);
            if (part < 0) continue;
            const current = new Matrix4().fromArray(pose, part * 16),
              target = this.poses
                .part(gestureFrame, gestureFrame, 1, part, new Matrix4())
                .premultiply(gestureTorso)
                .premultiply(currentTorso);
            const p = new Vector3(),
              q = new Quaternion(),
              s = new Vector3(),
              tp = new Vector3(),
              tq = new Quaternion(),
              ts = new Vector3();
            current.decompose(p, q, s);
            target.decompose(tp, tq, ts);
            current.compose(p.lerp(tp, weight), q.slerp(tq, weight), s.lerp(ts, weight)).toArray(pose, part * 16);
          }
        });
        blend[0] = frame;
        blend[1] = 1;
      }
    }
    return { frame };
  }
  /** Cup and phone holds, and the gun aim (target, firing, recoil, relaxed soldiers, the pistol at the side). */
  private personHold(
    e: CivilianPerson,
    c: NonNullable<EntitySnapshot['civilian']>,
    renderTick: number,
    personActivity: PersonActivity,
    personGesture: PersonGesture,
    personProp: PersonProp,
    personLocomotion: PersonLocomotion,
  ) {
    const { down, rising, speed } = personActivity;
    let { frame } = personGesture;
    const { handProp, holding } = personProp;
    const { blend } = personLocomotion;
    if (holding && !weaponProps.has(handProp!)) {
      // A drinker raises the mug to the mouth every ~8 s. An idle phone stays
      // at the natural wrist pose; a chest hold pulled the forearm/torso seam into a skin fan.
      const bent = handProp === 'coffee',
        still = speed < 0.06 && !down && !rising;
      const cycle = (renderTick / 60 + e.id * 1.7) % 8,
        sip = handProp === 'coffee' && still && cycle > 5.8 ? Math.sin(Math.PI * Math.min(1, (cycle - 5.8) / 2.2)) ** 2 : 0;
      frame = this.poses.correct(e.id, frame, ...blend, pose => {
        if (bent) this.gunAim.hold(pose, sip, cupSocket);
        uprightHand(pose, this.bakedClip.parts.indexOf('handR'), this.hand);
      });
      blend[0] = frame;
      blend[1] = 1;
    }
    const firing = this.props?.aiming.get(e.id);
    let pistolAtSide = false;
    if (holding && c.story?.clip !== 'swing' && ['pistol', 'rifle', 'shotgun', 'hunting-rifle'].includes(handProp!)) {
      // Only the torso/arm matrices change; the walking legs retain their heading and gait.
      const target = c.ally?.targetId ? this.world.entities.get(c.ally.targetId) : undefined;
      if (target)
        this.gunDirection
          .set(
            target.transform.x - e.transform.x,
            target.transform.y - e.transform.y - (target.health.current <= 0 ? 1.1 : 0),
            target.transform.z - e.transform.z,
          )
          .transformDirection(this.hand.copy(this.transform).invert());
      else if (firing && firing.until >= this.world.tick)
        this.gunDirection
          .set(firing.direction.x, firing.direction.y ?? 0, firing.direction.z)
          .transformDirection(this.hand.copy(this.transform).invert());
      else this.gunDirection.set(1, 0, 0);
      const hold = handProp === 'pistol' ? undefined : crowdGunHolds[c.ally?.weapon === 'hmg' ? 'hmg' : handProp!];
      const aiming = c.story?.clip === 'shoot' || (!!firing && firing.until >= this.world.tick);
      const age = firing ? this.world.tick - (firing.until - 24) : Infinity;
      const recoil = hold && age > 0 && age < 8 ? Math.sin((Math.PI * age) / 8) * 0.025 : 0;
      // Off duty: a soldier who is not engaged carries the rifle muzzle down.
      const relaxed =
        !aiming && c.ally?.role === 'soldier' && !c.ally.engaged && !c.ally.targetId && viewConfigOf(this.world).crowd.relaxedSoldiers;
      // A carried pistol leaves the arm to the clip; only the drawn prop is turned below (see pistolCarry).
      pistolAtSide = handProp === 'pistol' && !aiming && !target;
      if (!pistolAtSide)
        frame = this.poses.correct(e.id, frame, ...blend, pose =>
          this.gunAim.apply(
            pose,
            this.gunDirection,
            aiming
              ? Math.atan2(this.gunDirection.y, Math.hypot(this.gunDirection.x, this.gunDirection.z))
              : relaxed
                ? -0.62
                : hold
                  ? -0.18
                  : -0.75,
            hold || aiming ? 0.995 - recoil : 0.8,
            hold,
          ),
        );
      blend[0] = frame;
      blend[1] = 1;
    }
    return { frame, pistolAtSide };
  }
  /** Accessories, probe, the instance write, the held prop (grip, pour) and the vein/glow overlay. */
  private personWrite(
    e: CivilianPerson,
    c: NonNullable<EntitySnapshot['civilian']>,
    index: number,
    personActivity: PersonActivity,
    personClip: PersonClip,
    personPhase: PersonPhase,
    personTransform: PersonTransform,
    personHold: PersonHold,
    personProp: PersonProp,
    personLocomotion: PersonLocomotion,
  ) {
    const { activity } = personActivity;
    const { clip } = personClip;
    const { phase } = personPhase;
    const { presented } = personTransform;
    const { frame, pistolAtSide } = personHold;
    const { authoredCane, handProp, holding, sourceFrame } = personProp;
    const { blend } = personLocomotion;
    this.accessories?.place(e, this.lod, this.poses, frame, blend, this.transform);
    this.probe.add(e.id, clip, phase, this.transform, this.poses, frame, ...blend, this.mesh.geometry);
    this.mesh.setMatrixAt(index, this.transform);
    this.frame.setX(index, sourceFrame);
    this.overlay.setW(index, frame);
    if (holding) {
      const part = this.bakedClip.parts.indexOf(isCrowdGun(handProp!) ? 'weaponSocketR' : 'handR');
      this.poses.part(frame, ...blend, part, this.hand);
      if (pistolAtSide) {
        // Grip in the palm (a few cm past the wrist along the forearm), muzzle forward and down, whatever the hand bone's roll.
        // Turning the hand bone instead swung wide bodies' hand-weighted sleeves (the pre-slim woman-a) into the torso.
        this.hand.decompose(this.spoutPoint, this.carryRotation, this.carryScale);
        this.poses.part(frame, ...blend, this.bakedClip.parts.indexOf('foreArmR'), this.carryFore);
        this.carryDirection.setFromMatrixPosition(this.carryFore).sub(this.spoutPoint).normalize();
        this.spoutPoint.addScaledVector(this.carryDirection, -0.035 * this.carryScale.y);
        this.hand.compose(this.spoutPoint, pistolCarryRotation, this.carryScale);
      }
      this.hand.premultiply(this.transform);
      // Gardener: while the pour runs the can tips its spout down towards the flowers (eased in over 0.33 s); the spout feeds the water stream.
      const pour =
        handProp === 'watering-can' && c.state === 'calm' && activity?.activity === 'water' && !!activity.facing && !!c.activityUntil
          ? Math.min(1, Math.max(0, (this.world.tick - (c.activityStarted ?? 0) - 20) / 20))
          : 0;
      if (pour > 0) {
        this.hand.multiply(this.tilt.makeRotationZ(-0.75 * pour));
        this.props!.spouts.set(e.id, this.spoutPoint.set(0.36, -0.13, 0).applyMatrix4(this.hand).clone());
      } else this.props!.spouts.delete(e.id);
      this.props!.held(
        handProp!,
        this.hand,
        e.id,
        weaponProps.has(handProp!) ? undefined : this.gripTriangles,
        handProp === 'coffee' ? this.coffeeReach : this.gripReach,
        c.ally?.weapon === 'hmg',
        authoredCane ? presented.y - 0.7 : undefined,
      );
    }
    this.tintOf(e, index, blend[0] * 2 + blend[1]);
    const glow = c.eyesGlow
      ? e.infection
        ? Math.min(1, (this.world.tick - (e.infection.endsTick - 78)) / 30)
        : Math.min(1, Math.max(0, (c.veins - 0.12) / 0.65))
      : 0;
    this.overlay.setXYZ(
      index,
      c.veins,
      Math.max(0, glow) + (e.infection ? 2 : 0),
      holding && !weaponProps.has(handProp!) ? -1 : e.infection ? Math.min(1, Math.max(0, (e.infection.progress - 0.35) / 0.4)) : 0,
    );
  }
  private tintOf(e: EntitySnapshot, index: number, blend: number): void {
    if (e.appearance) this.shirt.set(e.appearance.tint);
    else this.shirt.copy(crowdShirt(lookOf(e)));
    writeCrowdAppearance(
      this.tint,
      index,
      lookOf(e),
      this.shirt,
      blend,
      this.accessories?.slot(e),
      this.accessories?.hidesHair(e, this.lod),
    );
    const figure = this.probe.figures.at(-1);
    if (this.probe.details && figure?.id === e.id)
      figure.appearance = renderedCrowdLook(
        lookOf(e),
        this.model,
        this.mesh.geometry,
        this.shirt,
        this.accessories?.drawnSlot(e, this.lod) ?? null,
      );
  }
  private readonly deadFeet = new EntityCache<{ id: number; x: number; y: number; z: number }>(this.epoch);
  /** Scene Lab probe: dead pedestrian-look infected as drawn (feet position), frozen corpses included. */
  drawnCorpses(): { id: number; x: number; y: number; z: number }[] {
    const frozen = this.corpses.drawn(),
      ids = new Set(frozen.map(c => c.id));
    return [
      ...frozen,
      ...[...this.deadFeet.values()].filter(c => !ids.has(c.id) && (this.world.entities.get(c.id)?.health.current ?? 1) <= 0),
    ];
  }
  /** A pedestrian who rose infected: same model and tint, full overlay, infected locomotion and fight clips. */
  private place(e: EntitySnapshot, index: number, alpha: number, low = false): boolean {
    const b = e.infected!,
      tick = this.world.tick;
    if (e.hidden || b.hidden) return false;
    const authoredCane = assetView(this.model)?.authoredCane === 'hold' && !!this.bakedClip.binds && this.props;
    if (e.corpse && authoredCane) this.holdCorpseCane(e);
    if (e.corpse && this.corpses.has(e.id)) return false;
    // PO "skating": the sim publishes the actual post-collision ground motion every tick (AgentMotion) - use it, not a
    // per-batch sampler that goes stale when the figure crosses the near/far batch boundary.
    const motion = e.motion ?? this.motion.sample(e.id, tick, e.transform.x, e.transform.z);
    const { clip, phase, heavy, renderTick } = this.infectedClipPhase(e, motion, alpha);
    const presented = this.presentation.sample(e.id, e.transform, tick, alpha);
    const { layers, style, still, near, contact } = this.infectedLayers(e, clip, heavy, presented, motion.speed, renderTick);
    this.placeInfectedRoot(e, presented, still, heavy, contact, layers);
    let frame = civilianClips.indexOf(clip) * framesPerClip + phase * (framesPerClip - 1);
    const sourceFrame = frame;
    const blend = this.poses.sample(e.id, clip, frame, renderTick / 60);
    if (!e.corpse) {
      const pose = this.locomotion.presentation;
      pose.frame = frame;
      pose.blend = blend;
      pose.clip = clip;
      pose.phase = phase;
      pose.instance = this.transform;
      pose.scale = this.strideScale;
      pose.speed = motion.speed;
      pose.time = renderTick / 60;
      pose.near = near;
      pose.layers =
        layers.maxBodyLean || layers.lean || layers.lunge || layers.attack !== undefined || layers.flinch || layers.lurch
          ? layers
          : undefined;
      pose.style = style;
      pose.procedural = true;
      pose.cadence = low && canHoldCrowdPose(e, tick) ? 2 : 1;
      pose.holdDistanceM = undefined;
      frame = this.locomotion.present(e.id, this.poses, pose);
    }
    if (!e.corpse && !heavy) frame = this.keepGazeForward(e.id, frame, blend, presented.yaw);
    if (!e.corpse && authoredCane) {
      this.poses.part(frame, ...blend, this.bakedClip.parts.indexOf('handR'), this.hand).premultiply(this.transform);
      this.props!.held('cane', this.hand, e.id, this.gripTriangles, this.gripReach);
    }
    if (e.corpse) {
      this.freezeInfectedCorpse(e, index);
      return false;
    }
    this.accessories?.place(e, this.lod, this.poses, frame, blend, this.transform);
    this.probe.add(e.id, clip, phase, this.transform, this.poses, frame, ...blend, this.mesh.geometry);
    this.mesh.setMatrixAt(index, this.transform);
    this.frame.setX(index, sourceFrame);
    this.overlay.setW(index, frame);
    this.tintOf(e, index, blend[0] * 2 + blend[1]);
    this.overlay.setXYZ(index, 0.4, b.state === 'dead' && b.recoverAt < 0 ? 0 : 1, 1);
    return true;
  }
  /** Retain the original story cane through the frozen pose using the same held-prop geometry and hand matrix as the live figure. */
  private holdCorpseCane(e: EntitySnapshot): void {
    const resting = corpseLayout(this.world).place(e),
      frame = civilianClips.indexOf(corpsePose(e.id)) * framesPerClip + framesPerClip - 1;
    this.transform.makeRotationY(resting.yaw).setPosition(resting.x, resting.y, resting.z);
    this.poses.part(frame, 0, 1, this.bakedClip.parts.indexOf('handR'), this.hand).premultiply(this.transform);
    this.props!.held('cane', this.hand, e.id, this.gripTriangles, this.gripReach);
  }
  /** The infected clip (gait, knockdown/get-up, stagger, death pose) and its phase for this frame. */
  private infectedClipPhase(e: EntitySnapshot, motion: { speed: number; distance: number }, alpha: number) {
    const b = e.infected!,
      tick = this.world.tick,
      reaction = e.combat?.reaction,
      age = reaction ? (tick - reaction.started) / 60 : Infinity;
    let clip: Clip = infectedClip(b.state, motion.speed, e.appearance!.tier, tick < b.until);
    if (b.state === 'dead') clip = corpsePose(e.id);
    // Heavy reactions (deaths, finishers, blasts) knock the body down and get it up again; light hits flinch (InfectedMoves).
    const heavy = !!reaction?.heavy && tick < reaction.until && b.state !== 'dead';
    if (heavy) clip = age < 0.7 ? 'knockdown' : 'get-up';
    const stagger = motion.speed <= 0.06 ? InfectedMoves.staggerClip(e, tick, e.transform.yaw) : undefined;
    if (stagger) clip = stagger;
    const duration = authoredClips.get(clip)!.duration,
      renderTick = Math.max(0, tick + alpha - 1);
    const phase =
      b.state === 'dead'
        ? (reaction?.groundDeath ? 1 : Math.min(1, (tick - b.deadAt) / 60 / duration)) - InfectedMoves.stir(e, renderTick, duration)
        : clip === 'windup'
          ? Math.max(0, Math.min(1, 1 - (b.until - this.world.tick) / ((windups.get(e.archetype) ?? 0.5) * 60)))
          : clip === 'get-up'
            ? Math.min(1, (age - 0.7) / getUpSpan(reaction!))
            : heavy
              ? Math.min(1, age / 0.7)
              : stagger
                ? Math.min(1, age / 0.3)
                : strides[clip]
                  ? this.gait.sample(
                      e.id,
                      Math.max(0, motion.distance - (motion.speed * (1 - alpha)) / 60),
                      clip,
                      this.strideScale,
                      motion.speed,
                    )
                  : ((renderTick / 60 + idleOffset(e.id)) / duration) % 1;
    return { clip, phase, heavy, renderTick };
  }
  /** Procedural layers (hunch, lean limits, contact yield) on top of the infected clip. */
  private infectedLayers(
    e: EntitySnapshot,
    clip: Clip,
    heavy: boolean,
    presented: ReturnType<MotionPresentation['sample']>,
    speed: number,
    renderTick: number,
  ) {
    const b = e.infected!;
    // Hunched silhouette: the whole body leans forward (pivot at the feet) on top of the tier gait's arms-forward pose.
    // QA2b: the read holds in every state - standing/searching infected sway and twitch on top of the hunch.
    // "standing" is exactly "no gait clip" (infectedClip stands below 0.1 m/s). The old 0.2 m/s cut-off left a band
    // in which a figure pressing into a crowd played its walk with the standing hunch (+0.5 rad at the hips) - and on far
    // (LOD2) batches the whole body tipped forward and sideways from the feet: "walks super strange".
    const still = !strides[clip] && b.state !== 'dead',
      near = !this.distant || !!b.roar || (b.state !== 'dead' && !heavy && !strides[clip]);
    const moving = !!strides[clip] && speed > 0.06;
    const gait = infectedTraits(e.archetype)?.view?.lurchGait ? viewConfigOf(this.world).crowd.runnerGait : undefined,
      lurchScale = gait ? gait.lurchScale : 1;
    const { layers, style } = this.moves.sample(
      e,
      b.state,
      b.until,
      windups.get(e.archetype) ?? 0.5,
      renderTick,
      presented.yaw,
      speed,
      moving ? clip : undefined,
      lurchScale,
    );
    if (gait && moving && !heavy) layers.maxBodyLean = (gait.maxLeanDeg * Math.PI) / 180;
    // G-17: standing and walking infected never lean past the 42 degree acceptance limit (idle hunch read 45-52 degrees); attacks, crawlers and the dead keep their authored pose.
    if (!heavy && b.state !== 'dead' && b.state !== 'attack' && clip !== 'crawl' && !b.legLost)
      layers.maxBodyLean = Math.min(layers.maxBodyLean ?? Infinity, (40 * Math.PI) / 180);
    const target = this.world.entities.get(b.heardTargetId || b.human?.targetId || 1);
    const contact =
      (!!target?.survivor &&
        Math.hypot(presented.x - target.transform.x, presented.z - target.transform.z) <
          infectedContactDistance(e.combat!.radius) + 0.15) ||
      this.world.solids?.clear(e.transform, e.combat!.radius + 0.6, e.id) === false;
    if (contact) layers.lunge = Math.min(layers.lunge ?? 0, 0.04);
    return { layers, style, still, near, contact };
  }
  /** Root transform: idle sway, standing hunch, contact yield, and the settle onto the corpse layout once dead or squashed. */
  private placeInfectedRoot(
    e: EntitySnapshot,
    presented: ReturnType<MotionPresentation['sample']>,
    still: boolean,
    heavy: boolean,
    contact: boolean,
    layers: ReturnType<InfectedMoves['sample']>['layers'],
  ): void {
    const b = e.infected!,
      tick = this.world.tick,
      reaction = e.combat?.reaction,
      t = tick / 60 + e.id * 0.71;
    this.transform.makeRotationY(presented.yaw + (still ? Math.sin(t * 1.7) * 0.14 + (Math.sin(t * 7.3) > 0.93 ? 0.18 : 0) : 0));
    if (b.state !== 'dead' && !heavy && still) {
      // The hunch bends at the hips over planted feet (a standing clip is always on the near path).
      // The authored pose already hunches. A second whole-body bend at contact
      // sent heads through hull panels and forearms through the courier's pack.
      layers.lean = contact ? -0.15 : 0.34 + 0.14 + Math.abs(Math.sin(t * 2.3)) * 0.1;
      layers.roll = (e.id % 2 ? 0.17 : -0.17) + Math.sin(t * 1.3) * 0.04;
    }
    // The baked walking hunch also reaches beyond the roots while approaching a
    // neighbour. Yield that upper-body pose before two otherwise clear feet meet.
    if (contact && !still && !heavy && !b.specialAttack && b.state !== 'dead') {
      layers.lean = -0.15;
      layers.lurch = 0;
    }
    const resting = (b.state === 'dead' || e.squashed) && !e.knockbackSlide ? corpseLayout(this.world).place(e) : presented;
    const settle = e.squashed
      ? 1
      : b.state === 'dead' && !e.knockbackSlide
        ? reaction?.groundDeath
          ? 1
          : Math.max(0, Math.min(1, (tick - b.deadAt - 8) / 52))
        : 0;
    if (b.state === 'dead' || e.squashed) this.transform.makeRotationY(resting.yaw);
    this.transform.setPosition(
      presented.x + (resting.x - presented.x) * settle,
      (presented.y - 0.7) * (1 - settle) + (b.state === 'dead' || e.squashed ? resting.y : presented.y - 0.7) * settle,
      presented.z + (resting.z - presented.z) * settle,
    );
    if (e.squashed) this.transform.scale(this.squashScale);
    if (b.state === 'dead')
      this.deadFeet.set(e.id, { id: e.id, x: this.transform.elements[12], y: this.transform.elements[13], z: this.transform.elements[14] });
  }
  /** A narrow painted forehead hides tiny eyes when the rigid infected clip pitches the whole head down:
   * keep the gaze forward over the torso hunch. Rewrites `blend` to the corrected frame. */
  private keepGazeForward(id: number, frame: number, blend: [number, number], yaw: number): number {
    frame = this.poses.correct(id, frame, ...blend, pose => {
      const offset = this.bakedClip.parts.indexOf('head') * 16;
      this.hand.fromArray(pose, offset).premultiply(this.transform);
      this.spoutPoint.setFromMatrixPosition(this.hand);
      this.gunDirection.setFromMatrixScale(this.hand);
      this.tilt.makeRotationY(yaw).multiply(this.sway.makeRotationZ(-0.12)).scale(this.gunDirection).setPosition(this.spoutPoint);
      this.tilt.premultiply(this.hand.copy(this.transform).invert()).toArray(pose, offset);
    });
    blend[0] = frame;
    blend[1] = 1;
    return frame;
  }
  /** Hands a dead infected pedestrian to the static corpse batch in its death pose. */
  private freezeInfectedCorpse(e: EntitySnapshot, index: number): void {
    this.tintOf(e, index, 1);
    const source =
      this.accessories?.corpseSource(e, this.mesh.geometry, this.model, this.bakedClip.parts.indexOf('head')) ?? this.mesh.geometry;
    const death = corpsePose(e.id);
    if (this.surface) crowdSurfaceBindings.set(source, this.surface);
    this.corpses.place(
      e,
      `${this.model}:${death}`,
      source,
      this.mesh.material as MeshLambertNodeMaterial,
      this.bakedClip,
      civilianClips.indexOf(death) * framesPerClip + framesPerClip - 1,
      this.transform,
      this.shirt,
      [0.4, 0, 1],
      String(e.id),
      [],
      resolveCrowdAppearance(e),
    );
  }
  snapshot() {
    return {
      instances: (this.mesh?.count ?? 0) + this.corpses.snapshot().instances,
      draws: (this.mesh?.count ? 1 : 0) + this.corpses.snapshot().draws,
      source: this.source,
      layout: this.mesh ? crowdVertexLayout(this.mesh.geometry) : null,
      figures: [...this.probe.figures, ...this.corpses.snapshot().figures],
    };
  }
  dispose(): void {
    this.corpses.dispose();
    if (this.mesh) {
      this.mesh.geometry.dispose();
      this.releaseMaterial?.();
      this.mesh.dispose();
      this.texture.dispose();
    }
    if (!this.sharedRegistry) void this.registry?.dispose();
    this.clear();
  }
}

/** Civilian silhouettes share skinned LOD batches and the E07 clip path. */
/** Spectacled textured figures whose painted eyes do not read at game size (crowd-texture-quality). */
const toyEyeModels = new Set([
  'npc.civilian-woman-b',
  'npc.civilian-elderly',
  'npc.civilian-woman-b.aftermath',
  'npc.mr-okafor.aftermath',
  'npc.dale.aftermath',
  'npc.rosa.aftermath',
  'npc.sam.aftermath',
]);
export class CivilianCrowd extends Group {
  private readonly batches: CivilianBatch[];
  private readonly props: RoutineProps;
  private propRegistry?: AssetRegistry;
  private readonly epoch = (): number => this.world.entities.restoreEpoch;
  private readonly visibility = new CrowdVisibility(this.epoch);
  private readonly gait = new GaitPhase(this.epoch);
  /** Fully solved footwork figures per frame: every close pedestrian on desktop, the closest few on phones. */
  private readonly footwork = new CrowdFootwork(48, this.epoch);
  private readonly moves = new InfectedMoves(this.epoch);
  /** Shared across the near/far batches so a figure crossing the band keeps its displayed turn. */
  private readonly presentation = new MotionPresentation(crowdTurnRate, this.epoch);
  private readonly conversationPositions = new EntityCache<ConversationPosition>(this.epoch);
  private readonly figures = new Map<string, EntitySnapshot[]>();
  private low = false;
  setQuality(tier: 'high' | 'low'): void {
    this.low = tier === 'low';
    this.footwork.cap = this.low ? 4 : 48;
  }
  /** E18 low tier: at most this many crowd figures draw near detail (LOD1, ~7k triangles) per frame; the rest the far LOD2.
   * The 5x hordes otherwise put 70+ LOD1 figures in a phone frame (546k > 500k triangles; 36 still peaked there, 16 measured 481k). */
  static readonly lowNearBudget = 16;
  private readonly ranked: { id: number; score: number }[] = [];
  private budgetNear(): void {
    const v = this.visibility,
      demoted = v.demoted;
    if (!this.low) {
      demoted.clear();
      return;
    }
    this.ranked.length = 0;
    for (const e of this.world.entities.iterate()) {
      // Infected only, and not the police zombies: their officer-model LOD2 batch was first drawn at the fallback (a 70 ms hitch).
      if (
        e.corpse ||
        !e.infected ||
        e.health.current <= 0 ||
        !crowdModelOf(e) ||
        !!assetView(crowdModelOf(e)!)?.skipsInfectedHeroPrewarm ||
        !v.visible(e.transform.x, e.transform.y + 0.2, e.transform.z, 1.8)
      )
        continue;
      const pixels = v.pixels(e.transform.x, e.transform.y, e.transform.z, 1.8);
      this.ranked.push({ id: e.id, score: pixels * (demoted.has(e.id) ? 0.9 : 1) });
    }
    demoted.clear();
    if (this.ranked.length <= CivilianCrowd.lowNearBudget) return;
    this.ranked.sort((a, b) => b.score - a.score || a.id - b.id);
    for (let i = CivilianCrowd.lowNearBudget; i < this.ranked.length; i++) demoted.add(this.ranked[i].id);
  }
  constructor(
    private readonly world: SimWorld,
    shading?: Materials,
    private readonly accessories?: CrowdAccessories,
    private readonly warm?: (batch: Group) => Promise<void>,
    private readonly registry?: AssetRegistry,
    quality: QualityTier = 'high',
  ) {
    super();
    this.setQuality(quality);
    this.props = new RoutineProps(shading, this.epoch);
    this.add(this.props);
    this.shading = shading;
    const crowd = viewConfigOf(world).crowd;
    if (viewConfigOf(world).actors.staticNpcMatrices) this.matrixAutoUpdate = false;
    // Campaigns stage the visible cast below; isolated fixtures keep their full cast.
    const models = this.staged
      ? []
      : crowd.civilianModels === 'resident'
        ? [
            ...new Set(
              [...world.entities.iterate()].flatMap(e => {
                const model = crowdModelOf(e);
                return model ? [model] : [];
              }),
            ),
          ]
        : (crowd.civilianModels ?? coreCivilianModels);
    for (const model of models) {
      this.known.add(model);
      if (!this.staged) this.farModels.add(model);
    }
    // The campaign camera chooses exact visible tiers in init.
    this.batches = models.flatMap(model => [this.batch(model, 'lod1'), this.batch(model, 'lod2')]);
    if (this.batches.length) this.add(...this.batches);
  }
  /** Campaign casts stream through the same visible-first path as the first level. Scene Lab
   * keeps its complete fixture barrier so capture readiness remains deterministic. */
  private get staged(): boolean {
    return /^L(?:[1-9]|10)$/.test(this.world.scenario ?? '') && !!this.world.missions;
  }
  private streaming = false;
  private streamX = Infinity;
  private streamZ = Infinity;
  startStreaming(): void {
    this.streaming = true;
    this.discover();
  }
  private nearbyModels(radius: number): string[] {
    const player = this.world.entities.get(1)?.transform;
    return [
      ...new Set(
        [...this.world.entities.iterate()].flatMap(e => {
          const model = crowdModelOf(e);
          return model && (!player || Math.hypot(e.transform.x - player.x, e.transform.z - player.z) <= radius) ? [model] : [];
        }),
      ),
    ];
  }
  private readonly shading?: Materials;
  private batch(model: string, lod: 'lod0' | 'lod1' | 'lod2'): CivilianBatch {
    return new CivilianBatch(
      this.world,
      model,
      lod,
      this.visibility,
      this.shading,
      this.props,
      this.gait,
      this.footwork,
      this.moves,
      this.presentation,
      this.accessories,
      this.registry,
      this.conversationPositions,
      () => this.low,
    );
  }
  /** The near band is the ~7k-triangle LOD1, so the few
   * figures that fill the screen (the CrowdView infected hero rule: > 196 px tall, 164 px to leave, at most 4, nearest
   * to the camera) draw the full LOD0 model. Its batch per model is loaded on first use (desktop tier only). */
  private readonly heroLoads = new Map<string, Promise<void>>();
  private selectHeroes(camera?: import('three').Camera): void {
    // camera = the LOD camera (game camera while a free camera inspects)
    const v = this.visibility,
      previous = new Set(v.heroes);
    v.heroes.clear();
    if (this.low || !camera) return;
    const picks: { id: number; model: string; d: number }[] = [];
    for (const e of this.world.entities.iterate()) {
      if (e.corpse || e.hidden || e.infected?.hidden || e.civilian?.pet || (e.health?.current ?? 1) <= 0) continue;
      const turned = !e.civilian && !!e.infected && keepsLook(e);
      if (!turned && (!e.civilian || e.civilian.state === 'infected')) continue;
      const model = crowdModelOf(e);
      if (!model || !v.visible(e.transform.x, e.transform.y + 0.2, e.transform.z, 1.8)) continue;
      const pixels = v.pixels(e.transform.x, e.transform.y, e.transform.z, e.civilian?.adult === false ? 1.3 : 1.8);
      if (pixels <= (previous.has(e.id) ? 164 : 196)) continue;
      picks.push({
        id: e.id,
        model,
        d:
          Math.hypot(e.transform.x - camera.position.x, e.transform.y - camera.position.y, e.transform.z - camera.position.z) -
          (previous.has(e.id) ? 0.75 : 0),
      });
    }
    picks.sort((a, b) => a.d - b.d || a.id - b.id);
    for (const pick of picks.slice(0, 4)) {
      v.heroes.add(pick.id);
      this.loadHero(pick.model);
    }
  }
  /** Starts the LOD0 batch of a model once (the first hero of a model would otherwise hitch the frame it appears in). */
  private loadHero(model: string): void {
    if (this.low || this.heroLoads.has(model)) return;
    const hero = this.batch(model, 'lod0');
    this.heroLoads.set(
      model,
      hero.init().then(
        async () => {
          if (!this.disposed && this.world.missions?.state.phase === 'playing') await this.warm?.(hero);
          if (this.disposed) {
            hero.dispose();
            return;
          }
          this.batches.push(hero);
          this.add(hero);
          this.resident(model, 'lod0');
          this.visibility.heroModels.add(model);
        },
        () => {},
      ),
    );
  }
  private disposed = false;
  private readonly known = new Set<string>();
  private readonly farModels = new Set<string>();
  private figureRevision = -1;
  /** Registers lod1/lod2 batches for model ids first seen on an entity (data-driven, once per id). */
  private discover(): void {
    // Campaign people spawn at Begin. Their close tiers must be ready before
    // the card closes, including officers who first appear at mission start.
    if (!this.staged && viewConfigOf(this.world).crowd.heroTiers) for (const model of this.known) this.loadHero(model);
    // Start the rest only after Begin, while the peaceful route gives the worker
    // queue time to finish before any lab exits or firefighter encounter. This also
    // covers models not represented by an entity until a story beat creates them.
    if (this.staged) {
      if (!this.streaming) return;
      const player = this.world.entities.get(1)?.transform;
      if (player) {
        this.streamX = player.x;
        this.streamZ = player.z;
      }
      const models = new Set([...viewConfigOf(this.world).crowd.stagedModels, ...this.nearbyModels(64)]);
      for (const model of models) {
        this.loadModel(model);
        this.loadHero(model);
      }
      return;
    }
    const crowd = viewConfigOf(this.world).crowd;
    for (const e of this.world.entities.iterate()) {
      const model = crowdModelOf(e);
      // Small, fixed cast includes the hidden survivors, lookout and wanderers.
      // Bake their close models before shader warm-up: meeting one during play must not parse/bake a rig.
      // Large escort uses the existing four visible hero slots. Warming
      // every follower's LOD0 also retained rigs that never reached the close band.
      if (model && ((e.civilian?.survivor && crowd.heroSurvivors) || (crowd.heroWholeCast && !e.corpse))) this.loadHero(model);
      if (model) this.loadModel(model);
    }
  }
  private resident(model: string, lod: 'lod0' | 'lod1' | 'lod2'): void {
    let tiers = this.visibility.resident.get(model);
    if (!tiers) this.visibility.resident.set(model, (tiers = new Set()));
    tiers.add(lod);
  }
  private loadModel(model: string): void {
    this.loadTier(model, 'lod1');
    this.loadTier(model, 'lod2');
  }
  private loadTier(model: string, lod: 'lod1' | 'lod2'): void {
    const known = lod === 'lod1' ? this.known : this.farModels;
    if (!model.startsWith('npc.') || known.has(model)) return;
    known.add(model);
    const batch = this.batch(model, lod);
    this.heroLoads.set(
      `discover:${model}:${lod}`,
      batch.init().then(
        async () => {
          if (!this.disposed && this.world.missions?.state.phase === 'playing') await this.warm?.(batch);
          if (this.disposed) {
            batch.dispose();
            return;
          }
          this.batches.push(batch);
          this.add(batch);
          this.resident(model, lod);
        },
        () => {},
      ),
    );
  }
  /** Visible detail plus people within a short walk of the spawn. The remaining
   * common tiers start first in the after-Begin queue, ahead of story actors. */
  private stageInitial(): void {
    const player = this.world.entities.get(1)?.transform;
    for (const e of this.world.entities.iterate()) {
      const model = crowdModelOf(e);
      if (!model || e.hidden || e.infected?.hidden) continue;
      const visible = this.visibility.visible(e.transform.x, e.transform.y + 0.2, e.transform.z, 1.8);
      const imminent = player && Math.hypot(e.transform.x - player.x, e.transform.z - player.z) <= 8;
      if (!visible && !imminent) continue;
      if (visible && this.visibility.heroes.has(e.id)) {
        this.loadHero(model);
        continue;
      }
      const pixels = this.visibility.pixels(e.transform.x, e.transform.y, e.transform.z, e.civilian?.adult === false ? 1.3 : 1.8);
      this.loadTier(model, visible ? this.visibility.lod(e.id, pixels) : 'lod1');
    }
  }

  /** Hero LOD0 batches still loading (screenshots and tests wait for them). */
  async ready(): Promise<void> {
    await Promise.all(this.heroLoads.values());
  }
  async init(camera?: import('three').Camera): Promise<void> {
    const started = performance.now();
    await this.props.init(this.registry ?? (this.propRegistry ??= new AssetRegistry(() => {}, { materials: this.shading })));
    if (this.staged && camera) {
      this.visibility.begin(camera, typeof innerHeight === 'number' ? innerHeight : 900);
      this.selectHeroes(camera);
      this.stageInitial();
      // A level freezes every cast member in the far corpse tier. Stage its complete
      // authored cast before the loading draw so streamed actors cannot first
      // create their frozen corpse material after play begins.
      const crowd = viewConfigOf(this.world).crowd;
      for (const model of crowd.corpseTierModels) this.loadTier(model, 'lod2');
      for (const model of crowd.loadingModels) this.loadModel(model);
      // A level opens in combat, with the launcher only a few steps away. Its
      // nearby escort/infected tiers (including frozen corpse pages) cannot
      // use the peaceful after-Begin queue: their graph builds overlap the
      // first pickup and rocket. Stage the same nearby set discover() streams.
      if (crowd.nearbyCastAtLoad)
        for (const model of this.nearbyModels(64)) {
          this.loadModel(model);
          this.loadHero(model);
        }
      await this.ready();
    }
    if (!this.staged && viewConfigOf(this.world).crowd.heroTiers) for (const model of this.known) this.loadHero(model);
    if (!this.staged)
      await Promise.all(
        this.batches.map(async b => {
          await b.init();
          this.resident(b.model, b.lod);
        }),
      );
    // Fixed close cast uses the same loading barrier as level preparation
    // in discover(); no first-use LOD0 bake/index/simplification during the war.
    if (!this.staged) for (const model of viewConfigOf(this.world).crowd.heroModels) this.loadHero(model);
    loadMeasure('view:civilian-crowd', started);
    this.update(1, this.staged ? camera : undefined);
  }
  update(alpha = 1, camera?: import('three').Camera, lodCamera = camera): void {
    // People retain their model through infection. EntityStore revisions
    // cover births, replacement and checkpoint restore; live poses still update.
    const membershipChanged = !viewConfigOf(this.world).crowd.fixedCast || this.figureRevision !== this.world.entities.revision;
    for (const [id, position] of this.conversationPositions)
      if (!this.world.entities.get(id) || position.tick > this.world.tick) this.conversationPositions.delete(id);
    const player = this.world.entities.get(1)?.transform;
    const streamMoved = this.staged && this.streaming && player && Math.hypot(player.x - this.streamX, player.z - this.streamZ) >= 4;
    this.footwork.begin(Math.max(0, this.world.tick + alpha - 1) / 60);
    this.visibility.begin(camera, typeof innerHeight === 'number' ? innerHeight : 900, lodCamera);
    this.budgetNear();
    if (membershipChanged || streamMoved) this.discover();
    this.selectHeroes(lodCamera);
    if (this.staged && camera) this.stageInitial();
    this.props.begin();
    for (const [id, pose] of this.props.aiming)
      if (pose.until < this.world.tick || !this.world.entities.get(id)) this.props.aiming.delete(id);
    {
      // Each human belongs to one model (every scenario: the 5x hordes made the per-batch full scan the view cost). All its LOD batches share this frame's
      // list instead of rescanning every prop, light and other crowd model.
      if (membershipChanged) {
        for (const list of this.figures.values()) list.length = 0;
        for (const e of this.world.entities.iterate()) {
          const model = crowdModelOf(e);
          if (!model) continue;
          let list = this.figures.get(model);
          if (!list) this.figures.set(model, (list = []));
          list.push(e);
        }
        this.figureRevision = this.world.entities.revision;
      }
      for (const b of this.batches) b.update(alpha, this.low, undefined, this.figures.get(b.model) ?? noFigures);
    }
    for (const e of this.world.entities.iterate()) if (e.droppedProp) this.props.dropped(e.droppedProp, e.transform);
    this.props.finish();
  }
  snapshot() {
    const states = this.batches.map(b => b.snapshot());
    return {
      instances: states.reduce((n, s) => n + s.instances, 0),
      draws: states.reduce((n, s) => n + s.draws, 0),
      figures: states.flatMap(s => s.figures),
      muzzles: [...this.props.muzzles].map(([id, position]) => ({ id, position: position.toArray() })),
      layouts: states.map(s => s.layout).filter(Boolean),
      source: 'glb',
    };
  }
  aimGun(id: number, direction: { x: number; y?: number; z: number }): void {
    this.props.aiming.set(id, { until: this.world.tick + 24, direction: { ...direction } });
  }
  shotMuzzle(id: number, direction: { x: number; y?: number; z: number }): Vector3 | null {
    this.aimGun(id, direction);
    const entity = this.world.entities.get(id);
    if (!entity) return null;
    // Firing and hearing remain simulation events. A fully off-screen
    // shooter needs no extra skeleton/footwork solve just to place its flash.
    if (
      this.low &&
      viewConfigOf(this.world).crowd.lowCrowdBudget &&
      !this.visibility.visible(entity.transform.x, entity.transform.y + 0.2, entity.transform.z, 1.8)
    )
      return null;
    const model = crowdModelOf(entity);
    const drawn = this.props.counts();
    for (const batch of this.batches) if (batch.model === model) batch.update(1, this.low, id);
    this.props.restore(drawn);
    return this.muzzle(id);
  }
  muzzle(id: number): Vector3 | null {
    return this.props.muzzles.get(id)?.clone() ?? null;
  }
  /** Spout of the watering can a gardener is pouring from, as drawn this frame. */
  spout(id: number): Vector3 | null {
    return this.props.spouts.get(id)?.clone() ?? null;
  }
  gunMeshes() {
    return this.props.guns.filter(g => (this.props.aiming.get(g.entity)?.until ?? -1) >= this.world.tick);
  }
  heldProps() {
    return this.props.contacts;
  }
  drawnCorpses() {
    return this.batches.flatMap(b => b.drawnCorpses());
  }
  dispose(): void {
    this.disposed = true;
    this.props.dispose();
    void this.propRegistry?.dispose();
    this.batches.forEach(b => b.dispose());
    this.clear();
  }
}
/** A drawn person: a civilian (not a pet, not hidden, not turned). */
type CivilianPerson = EntitySnapshot & { civilian: NonNullable<EntitySnapshot['civilian']> };
type PersonCues = ReturnType<CivilianBatch['personCues']>;
type ConversationStart = ReturnType<CivilianBatch['conversationStart']>;
type ConversationStep = ReturnType<CivilianBatch['conversationStep']>;
type WorkSpot = ReturnType<CivilianBatch['workSpot']>;
type PersonActivity = ReturnType<CivilianBatch['personActivity']>;
type PersonClip = ReturnType<CivilianBatch['personClip']>;
type PersonPhase = ReturnType<CivilianBatch['personPhase']>;
type PersonTransform = ReturnType<CivilianBatch['personTransform']>;
type PersonProp = ReturnType<CivilianBatch['personProp']>;
type PersonLocomotion = ReturnType<CivilianBatch['personLocomotion']>;
type PersonGesture = ReturnType<CivilianBatch['personGesture']>;
type PersonHold = ReturnType<CivilianBatch['personHold']>;
