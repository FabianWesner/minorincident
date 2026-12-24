import { poseSlackBody } from '../characters/motion/slackBody';
import { poseSlackCollapse } from '../characters/motion/slightAlpha';
import { detailPortrait } from '../assets/figureAlbedo';
import { infectedScale } from '../npc/figureHeight';
/** Infected crowd geometry baking, batch preparation and mesh construction. */
import { crowdTexture, interleaveTexturedCrowd, crowdSurfaceBindings } from '../characters/crowdTexture';
import { dogCoat } from '../../data/dogAppearance';
import { markCrowdAppearance } from '../characters/CrowdAppearance';
import { corpsePoses } from '../characters/CorpseLayout';
import { deinterleaveGeometry } from 'three/addons/utils/BufferGeometryUtils.js';
import { crowdAlbedoPath, infectedSurface } from '../assets/figure';
import { restoreStanding } from '../npc/prepareCivilianGeometry';
import { crowdBakeId, crowdModelKey, crowdSkinName } from '../crowdModels';
import { preparePartSurface } from '../characters/combat/PartSurface';
import { measureWoundFrame } from '../characters/combat/WoundAnchors';
import { compactCrowdGeometry } from '../characters/compactCrowdGeometry';

import { repairDeathPoses } from '../characters/deathPose';
import { groundFalls } from '../characters/fallGround';
import { poseBentKnees } from '../characters/motion/crouched';
import { seatLimbs } from '../characters/motion/armSockets';
import { clearHead } from '../characters/motion/headRoom';
import { settleLimpFalls } from '../characters/motion/limpFalls';
import { settleBroadFalls } from '../characters/motion/broadFalls';
import { poseInfectedGround } from '../characters/motion/supportedRise';
import { assetView } from '../../assets/viewTraits';
import { CrowdLocomotion } from '../characters/CrowdLocomotion';
import { CrowdFigureProbe } from '../characters/CrowdFigureProbe';
import {
  Color,
  Group,
  InstancedInterleavedBuffer,
  InterleavedBufferAttribute,
  InstancedMesh,
  MeshLambertNodeMaterial,
  StreamDrawUsage,
} from 'three/webgpu';
import { fitAlphaNeck, markJointCuts, packCrowdParts } from '../assets/crowdParts';
import { markRawEnds } from '../assets/rawEnds';
import { looseClothJoint } from '../characters/motion/apron';
import { bakeInfectedAsync, framesPerClip, infectedClips } from '../characters/bakeInfected';
import { alphaCrowdClips } from '../characters/crowdClipNames';
import { loadGate } from '../assets/loadGate';
import { CrowdPosePalette } from '../characters/CrowdPosePalette';
import { loadMeasure } from '../../assets/loadTiming';
import { alphaLooks, alphaLookAssets } from '../../data/alphaLooks';
import { mergeCrowdVertices } from '../characters/mergeCrowdVertices';
import { infectedReach } from '../characters/motion/infectedReach';
import { streetPerformance } from '../characters/motion/infectedPoses';
import { animalPerformance } from '../characters/motion/animalPoses';
import { loadSkinnedCrowdBake } from '../assets/civilianBake';
import { awaitBakeDelivery } from './bakeDelivery';
import {
  BakedBatch,
  preparedBatches,
  preparedBatchLimit,
  cloneBatchGeometry,
  BatchLook,
  BatchSurface,
  CrowdMaterial,
  SharedSkin,
} from './shared';
import type { CrowdState } from './CrowdState';
import type { CrowdServices } from './CrowdServices';
export class CrowdBatches {
  private preStreamWarmed = 0;
  constructor(
    private readonly state: CrowdState,
    private readonly services: CrowdServices,
  ) {}

  private async batchAtlas(def: BatchLook['def'], lod: BatchLook['lod'], model: Group, portrait: boolean) {
    const path = crowdAlbedoPath(this.state.registry, crowdBakeId(def), lod, portrait);
    const atlas = path
      ? await this.state.registry.skinAlbedo(path)
      : model.userData.assetTextureMode === 'baseColor'
        ? crowdTexture(model)
        : undefined;
    return { atlas, skinAlbedo: !!path };
  }

  private async warm(mesh: InstancedMesh, donor?: CrowdMaterial) {
    // Prepare the detached surface before a streamed humanoid can appear.
    // Initial batches are traversed by the full scene warm-up under the card.
    const part = donor && preparePartSurface(mesh.geometry, donor);
    if (part) {
      this.state.add(part);
      if (this.state.streaming) await this.state.warmBatch?.(part);
      if (this.state.disposed) return;
    }
    // Encounter models can be demanded before the background stream starts.
    // The owner skips these calls until the initial scene is prepared.
    if (this.state.streaming) await this.state.warmBatch?.(mesh);
    else if (this.preStreamWarmed < this.state.crowd.preStreamWarmBudget) {
      this.preStreamWarmed++;
      await this.state.warmBatch?.(mesh);
    }
  }

  private corpseTier(role: string, asset: string, costume: string) {
    // The tier owning the retained body must also supply its clip and UV atlas.
    if (alphaLookAssets.includes(asset) || role === 'dog' || role === 'firefighter') return 'lod0';
    const registry = this.state.registry;
    const preferred = costume !== asset && registry.has(costume) ? registry.definition(costume).corpseLod : undefined;
    return preferred ?? registry.definition(asset).corpseLod;
  }

  private standingScale({ human, healthy, role, def }: BatchLook) {
    if (role === 'dog') return 0.76;
    if (!human || healthy || role === 'crawler') return 1;
    const costume = crowdBakeId(def);
    const skinId = 'skin.' + crowdSkinName(costume);
    if (!this.state.registry.has(skinId)) return 1;
    return infectedScale(costume, this.state.registry.definition(skinId).dimensions.y);
  }

  async loadBatch(
    def: { id: string; asset: string; windup: number; decay?: string; enclosureAnimal?: true },
    lod: 'lod0' | 'lod1' | 'lod2',
  ): Promise<void> {
    const key = crowdModelKey(def);
    const { crowd } = this.state;
    const role = dogCoat(def.id) ? 'dog' : def.id.startsWith('infected.') ? def.id.slice(9) : 'runner',
      asset = def.asset;
    const preparedKey = `${def.id}|${asset}|${def.decay ?? ''}|${lod}|${this.state.low ? 'low' : 'high'}`;
    const requiredCorpseLod = this.corpseTier(role, asset, crowdBakeId(def));
    // Keep the selected CPU data across the async model load. The zoo can
    // evict it from the bounded cache meanwhile; a second lookup then used
    // neither the cached body nor a delivery and rebaked every Alpha.
    const prepared = preparedBatches.get(preparedKey);
    const prebuilt = !prepared ? loadSkinnedCrowdBake(crowdBakeId(def), lod) : undefined;
    const [model, delivered] = await Promise.all([
      this.state.registry.loadAsset(asset, lod, def.decay) as Promise<Group>,
      awaitBakeDelivery(prebuilt, crowd.bakeDeliveryWaitMs),
    ]);
    await loadGate.foreground();
    // Delivered skin batches are already baked. They need foreground admission,
    // but no extra render-frame wait for CPU baking at each new horde LOD.
    if (!delivered) await loadGate.wait();
    if (this.state.disposed) return;
    if (model.userData.placeholder) throw new Error(`${asset} is required for the skinned crowd`);
    const delivery = delivered ?? (lod === 'lod0' ? await prebuilt : undefined);
    const { atlas, skinAlbedo } = await this.batchAtlas(def, lod, model, !!(prepared ?? delivery)?.geometry.userData.portraitAtlas);
    if (this.state.disposed) return;
    const healthy = def.id.startsWith('healthy.'),
      human = !dogCoat(def.id) && !/^(infected|healthy)\.(dog|cat|crow|lion|gorilla|elephant|zebra|flamingo|monkey|lioness)$/.test(def.id);
    const alpha = alphaLookAssets.includes(asset),
      regularAlpha = alphaLooks['inf.alpha'].includes(asset) || alphaLooks['inf.mega-alpha'].includes(asset),
      capacity = role === 'crow' ? 800 : 350;
    // Animal bosses are dark coats too: the full night figure fill turned the gorilla into a flat pale-blue blob; same Alpha value as the Mega.
    const enclosureBoss = !healthy && !!def.enclosureAnimal;
    if (requiredCorpseLod && lod !== requiredCorpseLod) {
      await this.services.requestBatch(def, requiredCorpseLod);
      if (this.state.disposed) return;
    }
    // Level handover (10-20): the finished batch geometry (baked, merged, simplified, packed, appearance-marked) is
    // immutable CPU data that depends only on the model, LOD and tier. Reusing it across levels skips ~1 s of main-thread
    // work per level at 1x (bake + mergeVertices + marking), four times that on a throttled CPU; the scene gets clones.
    const textured = model.userData.assetTextureMode === 'baseColor';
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
      enclosureBoss,
      textured,
      skinAlbedo,
      infectedAtlas: textured && human && !healthy,
      corpseLod: requiredCorpseLod ?? 'lod2',
      model,
    };
    // Texture ownership stays with this.state view's registry, never the CPU geometry cache.
    const baked = prepared ? this.reusePrepared(look, prepared, preparedKey) : await this.bakeBatch(look, preparedKey, delivery, prebuilt);
    if (!baked) return;
    baked.geometry.userData.crowdLod = lod;
    // Keep an uninstanced wrapper around the same immutable fitted arrays for
    // both fresh and cached bodies. The source tier owns the pose and atlas.
    if (lod === look.corpseLod) {
      const body = cloneBatchGeometry(baked.geometry);
      const definition = this.state.registry.definition(asset);
      body.userData.corpseSource = lod === 'lod0' ? definition.glb : (definition.lods?.[lod] ?? definition.glb);
      this.state.corpseGeometry.set(key, body);
    }
    const { locomotion, probe } = this.batchLocomotion(look, baked);
    if (!baked.clip.binds || !baked.geometry.hasAttribute('_skin')) throw new Error(`${asset} is missing the v2 skinned crowd contract`);
    this.state.accessories?.registerSkull(asset, baked.geometry);
    const poses = new CrowdPosePalette(baked.clip, capacity, undefined, this.state.epoch),
      texture = poses.texture;
    const spec = this.services.materials.batchSurface(look, baked, poses);
    const { tint, state } = spec;
    const { material, sharedSkin } = this.services.materials.batchMaterial(look, spec, baked, poses);
    const mesh = this.batchMesh(look, spec, baked, poses, material, sharedSkin);
    Object.defineProperty(mesh, 'isInstancedMesh', { value: false, writable: true });
    mesh.userData.staticInstanceAttributes = true;
    mesh.userData.staticInstancePosition = material.positionNode;
    mesh.onAfterRender = () => probe.draw();
    const standingScale = this.standingScale(look);
    this.state.batches.set(`${key}:${lod}`, {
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
      standingScale,
      strideScale: baked.strideScale * standingScale,
      windup: def.windup,
      asset,
      texture,
      count: 0,
    });
    await this.warm(mesh, human && !healthy ? material : undefined);
    if (this.state.disposed) return;
    this.state.add(mesh);
    await this.prepareCorpsePages(look, baked, mesh, material);
  }
  /** The batch's foot locomotion and its figure probe (animal soles for quadrupeds and the Mega). */
  private batchLocomotion({ model, lod, asset, human }: BatchLook, baked: BakedBatch) {
    // Primates also have a biped skeleton. Use the same species decision
    // for procedural reach as for the baked walk and contact poses.
    const reach = human && baked.geometry.userData.sculptedCrown ? infectedReach(asset) : undefined;
    const locomotion = new CrowdLocomotion(model, baked.clip, this.state.footwork, reach);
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
  reusePrepared(look: BatchLook, prepared: BakedBatch, preparedKey: string): BakedBatch {
    const { atlas, model } = look;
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
    return {
      ...prepared,
      texture: atlas,
      geometry: cloneBatchGeometry(prepared.geometry),
      shirtColor: prepared.shirtColor?.clone(),
    };
  }
  /** Weld, pack and mark the delivered or locally baked surface before instancing. */
  async bakeBatch(
    look: BatchLook,
    preparedKey: string,
    delivered: BakedBatch | undefined,
    prebuilt: Promise<BakedBatch | undefined> | undefined,
  ): Promise<BakedBatch | null> {
    const { lod, role, asset, crowd, atlas, human, alpha, textured, model } = look;
    // The finished geometry is cached below (preparedBatches), so the raw bake is not kept a second time.
    const args = [
      model,
      this.state.registry.definition(asset).animatedNodes,
      role === 'crawler',
      alphaLooks['inf.alpha'].includes(asset) ? alphaCrowdClips : undefined,
      undefined,
      true,
      textured,
    ] as const;
    const bakeStarted = performance.now();
    const shipped = delivered ?? (await prebuilt);
    const skin = crowdBakeId(look.def);
    const fitted = this.state.registry.has('skin.' + crowdSkinName(skin));
    if (!shipped && asset.startsWith('npc.')) restoreStanding(model);
    const baked = shipped
      ? { ...shipped, texture: atlas }
      : await bakeInfectedAsync(() => loadGate.wait(), crowd.bakeSliceMs, ...args, await infectedSurface(this.state.registry, skin, lod));
    if (look.skinAlbedo) baked.texture = atlas;
    baked.clip.borrowedRig = !!assetView(asset)?.ownMotion && look.def.id !== asset && !assetView(look.def.id)?.rigMotion;
    baked.clip.ownStrikes = assetView(look.def.id)?.ownStrikes;
    const sockets = assetView(skin);
    baked.clip = seatLimbs(baked.clip, sockets);
    if (fitted)
      baked.clip = human
        ? streetPerformance(baked.clip, asset, baked.geometry)
        : animalPerformance(baked.clip, !look.healthy, asset, baked.geometry);
    let sliceStarted = performance.now();
    const yieldIfNeeded = async (): Promise<void> => {
      if (performance.now() - sliceStarted < crowd.bakeSliceMs) return;
      await loadGate.wait();
      sliceStarted = performance.now();
    };
    for (const name of baked.clip.parts)
      if (!model.getObjectByName(name)) {
        const joint = model.clone(false);
        joint.name = name;
        joint.position.set(0, 0, 0);
        model.add(joint);
      }
    loadMeasure(`bake:${asset}:${lod}`, bakeStarted);
    if (this.state.disposed) {
      baked.geometry.dispose();
      return null;
    }
    // An outfit on a borrowed rig carries its own traits.
    const traits = assetView(look.def.id) ?? assetView(asset);
    baked.clip.headSink = traits?.headSinkM;
    baked.clip.limpFalls = traits?.limpFalls;
    baked.clip.softShins = traits?.softShins;
    baked.clip.wristCut = traits?.wristCut;
    baked.clip.shoulderCut = traits?.shoulderCut;
    baked.clip.headCut = traits?.headCut;
    baked.clip.palmForeArm = traits?.palmForeArm;
    baked.clip.straightPalms = traits?.straightPalms;
    baked.clip.wristBend = traits?.wristBend;
    baked.clip.handRaise = traits?.handRaise;
    baked.clip.stumpCaps = traits?.stumpCaps;
    baked.clip.hipCut = traits?.hipCut;
    baked.clip.cutInset = traits?.cutInset;
    baked.clip.looseCloth = looseClothJoint(traits, baked.clip.parts);
    baked.clip.drapedSkirt = traits?.hangingSkirt === 'draped';
    baked.clip.lapApron = traits?.lapApron;
    baked.clip.shinDrop = traits?.shinDrop;
    // Alphas fall onto their faces (live and frozen share the clip).
    repairDeathPoses(baked.clip, baked.geometry, {
      prone: alpha || !!traits?.proneDeath,
      supineFalls: traits?.supineFalls,
    });
    baked.clip.fistCrawl = traits?.kneeCrawl === 'fists';
    if (traits?.bentKnees) poseBentKnees(baked.clip);
    if (traits?.headRoom) clearHead(baked.clip, traits.headRoom);
    const slack = traits?.slackCollapse;
    if (slack === 'loose') poseSlackBody(baked.clip, baked.geometry, traits?.crumpleBack, traits?.pacedFalls, !!traits?.kneeCrawl, traits?.firmNeck);
    else if (slack) poseSlackCollapse(baked.clip, slack === 'crumple', traits?.kneeFold, traits?.forearmsAhead);
    // The repaired deaths bend the donor's limbs anew.
    baked.clip = seatLimbs(baked.clip, sockets);
    if (human) groundFalls(baked.clip, baked.geometry);
    if (human) settleLimpFalls(baked.clip, baked.geometry, traits?.pacedFalls && slack !== 'loose');
    if (slack === 'crumple') settleBroadFalls(baked.clip, baked.geometry);
    if (human) poseInfectedGround(baked.clip, baked.geometry, traits);
    await yieldIfNeeded();
    if (this.state.disposed) {
      baked.geometry.dispose();
      return null;
    }
    // Weld identical vertices before instanced attributes are attached, retaining
    // the authored indices through the bake: same triangles and vertex values.
    if (!shipped) {
      deinterleaveGeometry(baked.geometry);
      const indexed = mergeCrowdVertices(baked.geometry);
      baked.geometry.dispose();
      baked.geometry = indexed;
    }
    await yieldIfNeeded();
    if (this.state.disposed) {
      baked.geometry.dispose();
      return null;
    }
    packCrowdParts(baked.geometry);
    baked.clip.woundFrame ??= measureWoundFrame(baked.geometry, baked.clip);
    if (human) markCrowdAppearance(baked.geometry);
    compactCrowdGeometry(baked.geometry);
    if (human) baked.clip.rawEnds = markRawEnds(baked.geometry, baked.clip);
    if (traits?.stumpCaps === 'joints') markJointCuts(baked.geometry, baked.clip);
    if (alpha) fitAlphaNeck(baked.geometry, baked.clip, this.standingScale(look), assetView(asset)?.ownHead);
    if (preparedKey) this.cachePrepared(preparedKey, baked);
    return baked;
  }
  /** Keep the finished CPU batch for the next level that loads the same model, LOD and tier. */
  cachePrepared(preparedKey: string, baked: BakedBatch): void {
    preparedBatches.set(preparedKey, {
      ...baked,
      texture: undefined,
      geometry: cloneBatchGeometry(baked.geometry),
      shirtColor: baked.shirtColor?.clone(),
    });
    if (preparedBatches.size > preparedBatchLimit) {
      const oldest = preparedBatches.keys().next().value!;
      const old = preparedBatches.get(oldest)!;
      old.geometry.dispose();
      preparedBatches.delete(oldest);
    }
  }
  /** The instanced mesh of the batch (or the reserved hero slot): atlas accounting, per-draw matrix and surface binding. */
  batchMesh(
    look: BatchLook,
    spec: BatchSurface,
    baked: BakedBatch,
    poses: CrowdPosePalette,
    material: CrowdMaterial,
    sharedSkin: SharedSkin | undefined,
  ) {
    const texture = poses.texture;
    const { lod, key, capacity, corpseLod } = look;
    const { sharedPose, inlineAccessories } = spec;
    const slot = lod === 'lod0' ? this.state.heroSlots.get(key) : undefined;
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
      this.state.heroSlots.delete(key);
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
    mesh.onBeforeRender = (_renderer, _scene, camera) => {
      if (lod === 'lod0') detailPortrait(baked.texture, mesh, camera);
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
      const surface = { bind: bindSurface, textures: [atlas], pose: texture, bindRow: poses.bindRow, figure: spec.figure };
      crowdSurfaceBindings.set(mesh.geometry, surface);
      const body = this.state.corpseGeometry.get(key);
      // Never rebind frozen UVs when a different live tier finishes streaming.
      if (body && lod === corpseLod) crowdSurfaceBindings.set(body, surface);
    }
    return mesh;
  }
  /** Static corpse pages of the batch (far deaths, the Alpha body, near detail), warmed when the level asks. */
  async prepareCorpsePages(look: BatchLook, baked: BakedBatch, mesh: InstancedMesh, material: CrowdMaterial): Promise<void> {
    const { lod, key, role, asset, crowd, human, alpha } = look;
    const corpsePages = new Set<InstancedMesh>();
    // Ordinary deaths use the retained far surface; Alphas keep the authored body. Warm in
    // every combat scene so the first settled blast victims cannot link it
    // synchronously during play. Waiting for this.state batch also guarantees the
    // intact corpse geometry exists before the loading draw.
    if (lod === look.corpseLod) {
      // Alphas use one corpse: a side fall reads as a red lump at the game camera. The Mega's ends face up
      // (supineFalls), so its vest, face and fists stay readable; the other Alphas lie prone.
      const deaths: (typeof infectedClips)[number][] = alpha ? ['death-back'] : role === 'crawler' ? ['death-side'] : [...corpsePoses];
      const source = this.state.corpseGeometry.get(key) ?? mesh.geometry.userData.inlineBody ?? mesh.geometry;
      for (const death of deaths) {
        const frame = infectedClips.indexOf(death) * framesPerClip + framesPerClip - 1;
        corpsePages.add(this.state.staticCorpses.prepare(`${key}:${death}:0`, source, material, baked.clip, frame));
      }
    }
    if (lod !== look.corpseLod && lod === this.state.nearCorpseTier(key, asset, human && !alpha))
      for (const death of corpsePoses) {
        const frame = infectedClips.indexOf(death) * framesPerClip + framesPerClip - 1;
        corpsePages.add(this.state.staticCorpses.prepare(`${key}:${death}:0:near`, mesh.geometry, material, baked.clip, frame, true));
      }
    // A streamed actor's static corpse pages are siblings of its living batch.
    // Warm them after preparation; warming only `mesh` leaves the first settled
    // body to compile its corpse_* palette graph during gameplay.
    // A first dead animal/Alpha linked its corpse_* graph mid-fight (a 130-230 ms frame at the first kill).
    if (crowd.warmCorpsePages) {
      for (const page of corpsePages) {
        if (this.state.disposed) return;
        await this.state.warmBatch?.(page);
      }
    }
  }
}
