import { humanKnockdown } from '../../../data/motionTimings';
import { bodyPose, removedJoints, residentStumps } from '../../characters/combat/ChangedBody';
import { charred } from '../../characters/combat/Burning';
import { preparePartSurface } from '../../characters/combat/PartSurface';
import { combatMotion } from '../../characters/combat/CombatMotion';
import { crowdAlbedoPath } from '../../assets/figure';
import { emotionField } from '../../characters/emotion/field';
import { coffeeLips } from '../../characters/motion/coffee';
import { fitCupGrip } from '../civilianGrip';
import { fitForearms } from '../fitForearms';
import { detailPortrait } from '../../assets/figureAlbedo';
import { bindFace, carryFace, faceElevation } from '../../characters/facialMotion';
import { portraitCode } from '../../characters/portrait';
import { crowdSkinName } from '../../crowdModels';
import { handHull, palmHulls } from '../../characters/handHull';
import { cutWounds, markRawEnds } from '../../assets/rawEnds';
import { crowdShoes, rootHeight } from '../../characters/footSupport';
import { lookOf } from '../../../sim/world/AgentKeys';
import { crowdTexture, crowdSurfaceBindings, interleaveCrowdSurface } from '../../characters/crowdTexture';
import { idleOffset } from '../waitingIdle';
import { viewConfigOf } from '../../../presentation/levelPresentation';
import {
  resolveCrowdAppearance,
  markCrowdAppearance,
  crowdShirt,
  writeCrowdAppearance,
  renderedCrowdLook,
  crowdVertexLayout,
} from '../../characters/CrowdAppearance';
import type { CrowdAccessories } from '../../characters/CrowdAccessories';
import { infectedContactDistance } from '../../../sim/ai/CharacterSeparation';
import { canHoldCrowdPose, isSimpleCrowdPose } from '../../lodPolicy';
import { CrowdVisibility } from '../../CrowdVisibility';
import { corpseLayout, corpsePoses } from '../../characters/CorpseLayout';
import { CrowdFootwork, CrowdLocomotion } from '../../characters/CrowdLocomotion';
import { InfectedMoves, getUpSpan } from '../../characters/InfectedMoves';
import { infectedTraits } from '../../../data/infected';
import { GaitPhase } from '../../characters/GaitPhase';
import {
  Group,
  Matrix4,
  InstancedMesh,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  type MeshLambertNodeMaterial,
  StreamDrawUsage,
} from 'three/webgpu';
import type { Materials } from '../../Materials';
import { civilianMaterial } from '../CivilianMaterial';
import { AssetRegistry } from '../../assets/registry';
import { staggerSpanSeconds } from '../../characters/InfectedMoves';
import type { SimWorld } from '../../../sim/root/SimWorld';
import { framesPerClip, civilianClips } from '../../characters/bakeInfected';
import { loadGate } from '../../assets/loadGate';
import { RoutineProps } from '../RoutineProps';
import { sitHipHeight } from '../../../sim/district/seats';
import { CrowdPosePalette } from '../../characters/CrowdPosePalette';
import { MotionPresentation, crowdTurnRate } from '../../characters/MotionPresentation';
import { CrowdGunAim } from '../../characters/GunAim';
import { authoredClips, strides } from '../../characters/clips';
import { loadCivilianBake } from '../../assets/civilianBake';
import { keepsLook } from '../../../sim/outbreak/appearance';
import type { EntitySnapshot } from '../../../sim/world/types';
import { prepareCivilianGeometry, prepareCivilianRig, type PreparedCivilian } from '../prepareCivilianGeometry';
import { EntityCache, fixedEpoch } from '../../EntityCache';
import { campaignTuning } from '../../../data/campaignTuning';
import { civilianPoseAtlas } from '../../characters/motion/civilianPoses';
import { lungeLayer, restlessYaw } from '../../characters/motion/infected';
import { bindNeighbor } from '../paintedCivilian';
import { assetView } from '../../../assets/viewTraits';
import {
  jogStepM,
  finishedPose,
  preparedCrowds,
  rememberPreparedCrowd,
  Clip,
  ConversationPosition,
  crowdModelOf,
  windups,
  infectedClip,
  toyEyeModels,
  CivilianPerson,
} from './shared';
import { CivilianState } from './batch/CivilianState';
import type { CivilianServices } from './batch/CivilianServices';
import { CivilianRoutine } from './batch/CivilianRoutine';
export class CivilianBatch extends CivilianState {
  private readonly services: CivilianServices;
  constructor(
    world: SimWorld,
    model: string,
    lod: 'lod0' | 'lod1' | 'lod2',
    visibility: CrowdVisibility,
    shading?: Materials,
    props?: RoutineProps,
    gait = new GaitPhase(),
    footwork = new CrowdFootwork(),
    moves = new InfectedMoves(),
    presentation = new MotionPresentation(crowdTurnRate),
    accessories?: CrowdAccessories,
    sharedRegistry?: AssetRegistry,
    conversationPositions = new EntityCache<ConversationPosition>(fixedEpoch),
    lowTier: () => boolean = () => false,
  ) {
    super(
      world,
      model,
      lod,
      visibility,
      shading,
      props,
      gait,
      footwork,
      moves,
      presentation,
      accessories,
      sharedRegistry,
      conversationPositions,
      lowTier,
    );
    const services = (this.services = {} as CivilianServices);
    services.routine = new CivilianRoutine(this, services);
    services.tintOf = (...args) => this.tintOf(...args);
    this.registry = sharedRegistry;
    const config = viewConfigOf(world);
    this.matrixAutoUpdate = this.matrixWorldAutoUpdate = false;
    this.corpses.matrixAutoUpdate = this.corpses.matrixWorldAutoUpdate = false;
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
    this.strideScale = baked.strideScale;
    if (key) rememberPreparedCrowd(key, cached, baked);
    const fitted = !!baked.geometry.userData.vertexSkin;
    this.sculpted = fitted;
    if (fitted) {
      fitForearms(baked);
      if (coffeeLips[this.model]) this.cupHands = { L: fitCupGrip(baked, 'L'), R: fitCupGrip(baked, 'R') };
      baked.clip = civilianPoseAtlas(baked, model, this.model);
      baked.clip.rawEnds = markRawEnds(baked.geometry, baked.clip);
      baked.clip.hands = handHull(baked.geometry, baked.clip);
      baked.clip.palms = palmHulls(baked.geometry, baked.clip);
      baked.geometry.userData.cutWounds = cutWounds(baked.geometry, baked.clip);
    }
    this.gunAim = new CrowdGunAim(model, baked.clip.parts, faceElevation(this.model));
    // Retargeted bodies have different pelvis heights. Seat anchors describe
    // the shared authored rig; compensate once from this body's baked sit pose.
    const hip = baked.clip.parts.indexOf('hip');
    if (hip >= 0)
      this.seatHipCorrection =
        sitHipHeight - baked.clip.matrices[(civilianClips.indexOf('npc-sit') * framesPerClip * baked.clip.parts.length + hip) * 16 + 13];
    const soles = fitted ? crowdShoes(baked, () => this.street) : undefined;
    this.locomotion = new CrowdLocomotion(model, baked.clip, this.footwork, fitted ? lungeLayer : undefined, soles);
    this.probe.sole = this.locomotion.sole;
    this.gripTriangles = baked.gripTriangles!;
    this.gripReach = baked.gripReach!;
    baked.geometry.userData.crowdLod = this.lod;
    this.accessories?.registerSkull(this.model, baked.geometry);
    baked.geometry.setAttribute('_clip_frame', this.frame);
    baked.geometry.setAttribute('_variant', this.tint);
    baked.geometry.setAttribute('_overlay', this.overlay);
    if (baked.texture && fitted) {
      const head = baked.clip.parts.indexOf('head');
      if (head >= 0) bindFace(baked.geometry, this.model, new Matrix4().fromArray(baked.clip.binds!, head * 16), this.lod);
    }
    this.bakedClip = baked.clip;
    this.poses = new CrowdPosePalette(baked.clip, this.capacity, undefined, this.epoch);
    this.texture = this.poses.texture;
    const material = this.buildInstancedMesh(baked);
    // Turned pedestrians keep this batch's atlas and can become cut donors.
    const part = preparePartSurface(baked.geometry, material);
    if (part) this.add(part);
    // Every cast can die; warm all three frozen poses in the exact LOD band
    // used by settled bodies so first deaths never bake geometry or shaders.
    if (this.lod === this.corpseLod)
      for (const death of corpsePoses) {
        // Stream the same poses one at a time; baking all three beside shader
        // compilation can otherwise consume a whole gameplay frame.
        if (this.world.systems.missions?.state.phase === 'playing') await loadGate.wait();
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
      albedoFigures: true,
    })).loadAsset(this.model, this.lod);
    const cached = preparedCrowds.get(key) ?? (await loadCivilianBake(this.model, this.lod));
    // Level handover (10-20): the appearance marking is a pure function of the baked vertices. Mark the retained copy
    // once; every level then clones an already marked geometry instead of re-marking it (~50-150 ms per model at 1x).
    if (cached && !cached.marked) {
      // Painted bakes carry separate vertex streams. Pack the retained surface once, before cloning for each level.
      if (cached.geometry.userData.vertexSkin) interleaveCrowdSurface(cached.geometry);
      else markCrowdAppearance(cached.geometry);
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
    const skin = crowdSkinName(this.model);
    if (!baked.geometry.userData.vertexSkin && this.registry.has('skin.' + skin)) {
      bindNeighbor(baked, await this.registry.loadSkin(skin, this.lod), this.model);
      interleaveCrowdSurface(baked.geometry);
    }
    if (baked.geometry.userData.vertexSkin) {
      const surfaceId = 'skin.' + skin;
      const path = crowdAlbedoPath(this.registry, this.model, this.lod, !!baked.geometry.userData.portraitAtlas);
      this.panicPanel = !!path && !!this.registry.definition(surfaceId).panicPanel;
      baked.texture = path ? await this.registry.skinAlbedo(path) : undefined;
      // The textured body includes its own hair and headwear. A fitted cap
      // cannot hide a bun or helmet that shares the head's UV surface.
      if (baked.texture) this.accessories = undefined;
      baked.marked = true;
    } else baked.texture = crowdTexture(model);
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
      sculpted: this.sculpted,
      numberedHelmet: assetView(this.model)?.numberedHelmet,
      edgeLight: assetView(this.model)?.edgeLight,
      outline: assetView(this.model)?.outline,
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
    this.mesh.onBeforeRender = (_renderer, _scene, camera) => {
      if (this.lod === 'lod0') detailPortrait(baked.texture, this.mesh, camera);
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
      combatMotion.get(this.world),
    );
    if (!this.mesh) return;
    let index = 0,
      shadowPixels = 0;
    const renderTick = Math.max(0, this.world.tick + alpha - 1);
    this.services.routine.beginBatch();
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
    const caster = !this.visibility.crowded || this.lod === 'lod0';
    this.mesh.castShadow = caster && !low && !this.distant && shadowPixels > (this.mesh.castShadow ? 128 : 156);
    this.mesh.count = index;
    this.mesh.visible = index > 0;
    if (index) {
      this.poses.submit(index);
      this.mesh.instanceMatrix.clearUpdateRanges();
      this.mesh.instanceMatrix.addUpdateRange(0, index * 16);
      this.mesh.instanceMatrix.needsUpdate = true;
      const data = this.frame.data;
      data.clearUpdateRanges();
      data.addUpdateRange(0, index * data.stride);
      data.needsUpdate = true;
    }
  }
  private visiblePixels(e: EntitySnapshot, drawTransform: EntitySnapshot['transform'], shotId?: number) {
    // Conservative animated bounds retain limbs, falling bodies and interpolated motion.
    if (shotId === undefined && !this.visibility.visible(drawTransform.x, drawTransform.y + 0.2, drawTransform.z, 1.8)) return undefined;
    const pixels = this.visibility.pixels(drawTransform.x, drawTransform.y, drawTransform.z, e.civilian?.adult === false ? 1.3 : 1.8);
    // Downed figures keep the same projected detail band as their living
    // neighbours; halving their size estimate made close bodies look shredded.
    if (
      (shotId !== undefined && !this.visibility.visible(e.transform.x, e.transform.y + 0.2, e.transform.z, 1.8)
        ? 'lod1'
        : this.visibility.band(e.id, pixels, this.model)) !== this.lod
    )
      return undefined;
    return pixels;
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
    const routine = this.services.routine;

    if (index >= this.capacity && !e.corpse) return undefined;
    // Match once before projection: the other nineteen model/LOD batches
    // need no culling work for this person (or for ordinary infected).
    const c = e.civilian;
    const model = crowdModelOf(e);
    if (model !== this.model) return undefined;
    // A turned person uses the authoritative body. Do not prepare conversation,
    // gesture and work poses for every detail tier of a background horde.
    if (!c) {
      if (!e.infected || !keepsLook(e) || e.ashDeath) return undefined;
      if (e.corpse) {
        if (this.lod === this.corpseLod) this.place(e, index, alpha);
        return undefined;
      }
      const pixels = this.visiblePixels(e, this.props?.stagedPoses?.get(e.id) ?? e.transform, shotId);
      return pixels !== undefined && this.place(e, index, alpha, low) ? pixels : undefined;
    }
    const personCues = routine.personCues(e, c);
    const conversationStart = routine.conversationStart(e, c, personCues);
    const conversationStep = routine.conversationStep(e, personCues, conversationStart);
    const workSpot = routine.workSpot(e, c, personCues, conversationStep);
    const { drawTransform } = workSpot;
    // Permanently dead civilians use the same ground-body layer as settled infected. Keep their final fall pose,
    // appearance and position; leaving them in the living batch lets them cover a passer-by's legs.
    if (c?.state === 'finished' && !e.infected && e.health.current <= 0 && this.world.tick - c.entered >= 120) {
      if (this.lod === this.corpseLod && !e.hidden && !this.corpses.has(e.id)) {
        const pose = finishedPose(e);
        this.transform.makeRotationY(pose.yaw).setPosition(pose.x, rootHeight(pose.x, pose.y, pose.z, this.street), pose.z);
        this.tintOf(e, index);
        const source =
          this.accessories?.corpseSource(e, this.mesh.geometry, this.model, this.bakedClip.parts.indexOf('head')) ?? this.mesh.geometry;
        if (this.surface) crowdSurfaceBindings.set(source, this.surface);
        carryFace(this.mesh.geometry, source);
        const hidden = removedJoints(e.body?.missing ?? []);
        this.corpses.place(
          e,
          `${this.model}:death-side:${hidden.join(",")}`,
          source,
          this.mesh.material as MeshLambertNodeMaterial,
          this.bakedClip,
          civilianClips.indexOf('death-side') * framesPerClip + framesPerClip - 1,
          this.transform,
          this.shirt,
          [c.veins, 0, 0],
          String(e.id),
          hidden,
          resolveCrowdAppearance(e),
        );
      }
      return undefined;
    }
    if (e.corpse || e.ashDeath) return undefined;
    const pixels = this.visiblePixels(e, drawTransform, shotId);
    if (pixels === undefined) return undefined;
    const staged = personCues.stagedPose && e.pendingAdmission && !e.pendingAdmission.hidden;
    if (c.pet || (e.hidden && !staged) || c.state === 'infected') return undefined;
    const person = e as CivilianPerson;
    const personActivity = routine.personActivity(person, c, personCues, conversationStep, workSpot);
    const personClip = routine.personClip(person, c, personCues, conversationStep, workSpot, personActivity);
    const personPhase = routine.pose.personPhase(person, c, alpha, renderTick, conversationStep, workSpot, personActivity, personClip);
    const personTransform = routine.pose.personTransform(
      person,
      c,
      alpha,
      conversationStep,
      workSpot,
      personActivity,
      personClip,
      personPhase,
    );
    const personProp = routine.pose.personProp(person, c, low, personActivity, personClip, personTransform);
    const personLocomotion = routine.pose.personLocomotion(
      person,
      renderTick,
      personCues,
      personActivity,
      personClip,
      personPhase,
      personTransform,
      personProp,
    );
    const personGesture = routine.pose.personGesture(person, c, renderTick, personCues, personActivity, personLocomotion, personProp);
    const personHold = routine.pose.personHold(person, c, renderTick, personActivity, personGesture, personProp, personLocomotion);
    routine.pose.personWrite(
      person,
      c,
      index,
      personActivity,
      personClip,
      personPhase,
      personTransform,
      personHold,
      personProp,
      personLocomotion,
    );
    return pixels;
  }
  private tintOf(e: EntitySnapshot, index: number): void {
    if (e.appearance) this.shirt.set(e.appearance.tint);
    else this.shirt.copy(crowdShirt(lookOf(e)));
    writeCrowdAppearance(
      this.tint,
      index,
      lookOf(e),
      this.shirt,
      this.accessories?.slot(e),
      this.accessories?.hidesHair(e, this.lod),
      charred(e),
      portraitCode(e.id) + (e.infected ? emotionField(this.world).infectedFace(e) : 0),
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
  /** Scene Lab probe: dead pedestrian-look infected as drawn (feet position), frozen corpses included. */
  drawnCorpses(): { id: number; x: number; y: number; z: number }[] {
    return this.corpses.drawnWithAnimated(this.deadFeet.values(), id => this.world.entities.get(id));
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
      pose.procedural = !e.infectionRise;
      const stagger = low ? canHoldCrowdPose(e, tick) : this.visibility.crowded && this.lod !== 'lod0' && isSimpleCrowdPose(e, tick);
      pose.cadence = stagger ? 2 : 1;
      pose.holdDistanceM = this.visibility.crowded && this.lod !== 'lod0' ? jogStepM : undefined;
      frame = this.locomotion.present(e.id, this.poses, pose);
    }
    // The rig keys the gaze, jaw, brow and eyes as a family. Adjusting just
    // the head matrix leaves those features behind in the old pose.
    if (!e.corpse && !heavy && !this.sculpted) frame = this.keepGazeForward(e.id, frame, blend, presented.yaw);
    if (!e.corpse) frame = combatMotion.get(this.world)?.crowd(e, this.poses, frame, blend, this.transform) ?? frame;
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
    this.poses.publish(index, frame, ...blend);
    this.overlay.setW(index, index);
    this.tintOf(e, index);
    this.overlay.setXYZ(index, 0.4, b.state === 'dead' && b.recoverAt < 0 ? 0 : 1, this.sculpted ? residentStumps(e.body, this.poses.clip) : 1);
    if (e.body?.missing.length) combatMotion.get(this.world)?.parts.donor(e, this.bakedClip, this.mesh, index);
    return true;
  }
  /** Retain the original story cane through the frozen pose using the same held-prop geometry and hand matrix as the live figure. */
  private holdCorpseCane(e: EntitySnapshot): void {
    const resting = corpseLayout(this.world).place(e),
      frame = civilianClips.indexOf(bodyPose(e)) * framesPerClip + framesPerClip - 1;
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
    let clip: Clip = infectedClip(b.strike && b.state === 'attack' ? 'idle' : b.state, motion.speed, e.appearance!.tier, tick < b.until);
    if (b.state === 'dead') clip = bodyPose(e);
    // Heavy reactions (deaths, finishers, blasts) knock the body down and get it up again; light hits flinch (InfectedMoves).
    const heavy = !!reaction?.heavy && tick < reaction.until && b.state !== 'dead';
    const biting = this.sculpted && b.state === 'bite' && b.grabUntil > tick;
    if (biting) clip = 'swing';
    if (heavy) clip = age < 0.7 + (reaction!.downS ?? 0) ? 'knockdown' : 'get-up';
    const stagger = motion.speed <= 0.06 ? InfectedMoves.staggerClip(e, tick, e.transform.yaw) : undefined;
    if (stagger) clip = stagger;
    if (b.legLost && b.state !== 'dead') clip = 'crawl';
    const duration = authoredClips.get(clip)!.duration,
      renderTick = Math.max(0, tick + alpha - 1),
      rise = e.infectionRise;
    // A newborn takes over from its fallen body and gets up, as other infected do (CrowdFigures).
    if (rise && b.state !== 'dead')
      return { clip: 'infection-rise' as Clip, phase: Math.max(0, Math.min(1, (renderTick - rise.started) / (rise.until - rise.started))), heavy: true, renderTick };
    if (biting && clip === 'swing') {
      const phase = Math.max(0, Math.min(1, 1 - (b.grabUntil - renderTick) / (60 * campaignTuning.civilians.grabS)));
      return { clip, phase, heavy, renderTick };
    }
    const phase =
      b.state === 'dead'
        ? (reaction?.groundDeath ? 1 : Math.min(1, (tick - b.deadAt) / 60 / (e.body?.lying ? humanKnockdown.fallS : duration))) - InfectedMoves.stir(e, renderTick, duration)
        : clip === 'windup'
          ? Math.max(0, Math.min(1, 1 - (b.until - this.world.tick) / ((windups.get(e.archetype) ?? 0.5) * 60)))
          : clip === 'get-up'
            ? Math.min(1, (age - 0.7 - (reaction!.downS ?? 0)) / getUpSpan(reaction!))
            : heavy && !b.legLost
              ? Math.min(1, age / humanKnockdown.fallS)
              : stagger && !b.legLost
                ? Math.min(1, age / staggerSpanSeconds(reaction!))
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
      this.world,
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
    const biting = this.sculpted && b.state === 'bite';
    const sway = still && !biting ? restlessYaw(t) : 0;
    this.transform.makeRotationY(presented.yaw + sway);
    if (b.state !== 'dead' && !heavy && still) {
      // The hunch bends at the hips over planted feet (a standing clip is always on the near path).
      // The authored pose already hunches. A second whole-body bend at contact
      // sent heads through hull panels and forearms through the courier's pack.
      layers.lean = contact ? -0.15 : 0.34 + 0.14 + Math.abs(Math.sin(t * 2.3)) * 0.1;
      layers.roll = (e.id % 2 ? 0.17 : -0.17) + Math.sin(t * 1.3) * 0.04;
      if (this.sculpted) {
        layers.lean = biting ? 0 : layers.lean * 0.53;
        layers.roll *= biting ? 0.16 : 0.67;
      }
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
    if (this.street) {
      const m = this.transform.elements;
      m[13] = rootHeight(m[12], m[13], m[14], this.street);
    }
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
    this.tintOf(e, index);
    const source =
      this.accessories?.corpseSource(e, this.mesh.geometry, this.model, this.bakedClip.parts.indexOf('head')) ?? this.mesh.geometry;
    const death = bodyPose(e);
    const hidden = removedJoints(e.body?.missing ?? []);
    if (this.surface) crowdSurfaceBindings.set(source, this.surface);
    this.corpses.place(
      e,
      `${this.model}:${death}${hidden.length ? ":" + hidden.join(",") : ""}`,
      source,
      this.mesh.material as MeshLambertNodeMaterial,
      this.bakedClip,
      civilianClips.indexOf(death) * framesPerClip + framesPerClip - 1,
      this.transform,
      this.shirt,
      [0.4, 0, this.sculpted ? 2 : 1],
      String(e.id),
      hidden,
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
