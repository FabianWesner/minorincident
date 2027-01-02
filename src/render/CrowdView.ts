import { combatMotion } from './characters/combat/CombatMotion';
import { K9Vest } from './characters/K9Vest';
import { EmotionField, emotionField } from './characters/emotion/field';
import { shareDogCoatPalette } from './characters/shareDogCoatPalette';
import { dogCoat } from '../data/dogAppearance';
import { appearanceSample, regularInfectedModels } from '../data/crowdAppearance';
import { crowdVertexLayout } from './characters/CrowdAppearance';
import type { CrowdAccessories } from './characters/CrowdAccessories';
import { ashPosition, corpseLayout } from './characters/CorpseLayout';
import { crowdVariant, usesCivilianBody, crowdModelKey, outfitRigs, registerCrowdModel, streetOutfit } from './crowdModels';
import { animalPixels, crowdLod, crowdStandingLodHeight, portraitPixels, proneBodyPixels, residentLodPixels } from './lodPolicy';
import { contactShadowMaterial } from './ContactShadows';
import { qualityBudgets, type QualityTier } from '../core/Quality';
import { BufferGeometry, PlaneGeometry, InstancedMesh, Mesh, MeshLambertNodeMaterial, MeshBasicNodeMaterial } from 'three/webgpu';
import { vec3 } from 'three/tsl';
import type { Materials } from './Materials';
import { AssetRegistry } from './assets/registry';
import { civilianRoles } from '../data/npcs';
import { infectedTraits } from '../data/infected';
import { assetView } from '../assets/viewTraits';
import type { EntitySnapshot } from '../sim/world/types';
import { isOutbreakDistrict } from '../content/districts/types';
import type { SimWorld } from '../sim/root/SimWorld';
import type { View } from './View';
import { isMega } from '../data/megaPresentation';
import { alphaTypes } from '../data/alphaTypes';
import { loadMeasure } from '../assets/loadTiming';
import { alphaLook, alphaLooks, alphaLookAssets } from '../data/alphaLooks';
import {
  CrowdDef,
  CrowdLod,
  hitFlashTicks,
  bossHitFlashTicks,
  denseCrowdLod2,
  denseNearLod1,
  humanRoles,
  dogAsset,
  alphaAsset,
  crowdDefinitions,
  CrowdFigure,
} from './crowd/shared';
import type { StreetHeight } from './GroundField';
import { CrowdState, foregroundLimit } from './crowd/CrowdState';
import type { CrowdServices } from './crowd/CrowdServices';
import { CrowdBatches } from './crowd/CrowdBatches';
import { CrowdMaterials } from './crowd/CrowdMaterials';
import { CrowdFigures } from './crowd/CrowdFigures';
import { FigureClips } from './crowd/FigureClips';

export class CrowdView extends CrowdState {
  street?: StreetHeight;
  private readonly services: CrowdServices;
  constructor(world: SimWorld, low = false, shading?: Materials, accessories?: CrowdAccessories, sharedRegistry?: AssetRegistry) {
    super(world, low, shading, accessories, sharedRegistry);
    const services = (this.services = {} as CrowdServices);
    services.batches = new CrowdBatches(this, services);
    services.materials = new CrowdMaterials(this);
    services.figures = new CrowdFigures(this, services);
    services.clips = new FigureClips(this);
    services.requestBatch = (...args) => this.requestBatch(...args);
    services.figureKey = (...args) => this.figureKey(...args);
    services.corpsePosition = (...args) => this.corpsePosition(...args);
    services.flashStrength = (...args) => this.flashStrength(...args);
    services.limbPosition = (...args) => this.limbPosition(...args);
    this.name = 'infected-crowd';
    this.add(this.staticCorpses);
    // Figures carry world-space instance matrices. These identity roots
    // must not force every permanent corpse page's world matrix each frame.
    this.matrixAutoUpdate = this.matrixWorldAutoUpdate = false;
    this.staticCorpses.matrixAutoUpdate = this.staticCorpses.matrixWorldAutoUpdate = false;
    // Allocate the colour attribute before shader compilation, including warm-up draws.
    this.ashHeaps.setColorAt(0, this.ashSwatch.set('#77746d'));
    for (const mesh of [this.caps, this.ashHeaps, this.ashBones]) {
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.add(mesh);
    }
    this.registry =
      sharedRegistry ?? new AssetRegistry(event => this.logs.push(event), { materials: this.shading, textureSize: this.low ? 512 : 1024, albedoFigures: true });
    const shadow = new PlaneGeometry(this.shadowDiameterM, this.shadowDiameterM);
    shadow.rotateX(-Math.PI / 2);
    this.shadows = new InstancedMesh(shadow, contactShadowMaterial(), 350);
    this.shadows.frustumCulled = false;
    this.shadows.count = 0;
    this.add(this.shadows);
  }

  setQuality(tier: QualityTier): void {
    this.cullDistance = qualityBudgets[tier].cullDistance;
    this.low = tier === 'low';
    this.footwork.cap = this.low ? 12 : 40;
    this.registry.setTextureTier(tier);
  }
  async init(view?: View): Promise<void> {
    const started = performance.now(),
      crowd = this.crowd;
    const models = new Set(
      [...this.world.entities.iterate()].flatMap(e =>
        e.civilian?.schedule && !e.civilian.pet && !e.civilian.enclosureAnimal && e.civilian.model ? [e.civilian.model] : [],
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
    this.registerDefinitions(definitions, roles);
    if ([...roles].some(id => assetView(id)?.k9Vest)) {
      this.k9Vest = new K9Vest();
      this.add(this.k9Vest);
      this.k9Vest.init(this.shading);
    }
    await this.planBatches(definitions);
    // With only infected roles, overlap the remaining animal tiers with the film load.
    if (this.staged && crowd.infectedOnlyCast && definitions.some(def => this.replacedAsset?.(def.asset)))
      this.startStreaming();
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
      this.world.systems.npcs?.civilians.outbreak ||
      this.world.systems.districts?.districts.some(d => isOutbreakDistrict(d.id))
        ? ['infected.runner']
        : ['infected.runner', ...civilianRoles.map(role => role.variant), ...models],
    );
    if (regularCrowd) for (const model of regularInfectedModels) roles.add(model);
    // Roles that enter after loading (waves, scripted packs, encounters) and the level's looks register now,
    // rather than galloping a runner fallback.
    for (const role of crowd.castRoles?.(this.low ? 'low' : 'high') ?? []) roles.add(role);
    for (const look of crowd.castLooks) roles.add(look);
    // Ordinary and turned pedestrians keep their CivilianCrowd batches.
    // Only explicit infected model overrides need this view's NPC assets.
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
    // Register future Alpha looks before their encounters become resident: every look, or the ones the level's rules deal out.
    for (const type of this.world.rules.infected.alphaMix ?? []) roles.add(alphaTypes[type].look);
    if (crowd.futureAlphas) for (const def of allDefinitions) if (alphaLooks['inf.alpha'].includes(def.asset)) roles.add(def.id);
    if (regularCrowd) {
      for (const outfit of Object.keys(outfitRigs)) roles.add(outfit);
    } else {
      for (const role of roles) {
        const costume = infectedTraits(role)?.asset;
        if (costume && outfitRigs[costume]) roles.add(costume);
      }
    }
    return roles;
  }
  /** Registers each definition under its crowd model key and, on high, an empty hero slot. A dog in a vest is the dog plus the vest. */
  private registerDefinitions(definitions: ReturnType<typeof crowdDefinitions>, roles: ReadonlySet<string>): void {
    for (const def of definitions) {
      // Registrations must not remove the asset spelling used by model overrides.
      const independent = def.id.startsWith('healthy.') || dogCoat(def.id) || outfitRigs[def.id];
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
    for (const role of roles) if (assetView(role)?.k9Vest) this.modelAliases.set(role, this.modelAliases.get('infected.dog')!);
  }
  /** Records each model's LOD prewarm plan; unstaged loads request all of it now. */
  private async planBatches(definitions: ReturnType<typeof crowdDefinitions>): Promise<void> {
    const crowd = this.crowd,
      heroTiers = crowd.heroTiers,
      alphaLevel = crowd.futureAlphas;
    // Both tiers need a clean near silhouette; Alpha bodies and corpses retain the authored model.
    const lods: ('lod0' | 'lod1' | 'lod2')[] = !this.low && heroTiers ? ['lod0', 'lod1', 'lod2'] : ['lod1', 'lod2'];
    // Preserve the full prewarm plan for each model. Campaign startup requests
    // only the selected visible tiers; the rest follow after Begin.
    const residents = new Set<string>();
    for (const entity of this.world.entities.iterate()) {
      const role = entity.civilian?.enclosureAnimal ? `healthy.${entity.civilian.enclosureAnimal}` : entity.archetype;
      const variant = crowdVariant(entity);
      const key = (variant && this.modelAliases.get(variant)) || this.modelAliases.get(role);
      if (key) residents.add(key);
    }
    await Promise.all(
      definitions.flatMap(def => {
        const warmHero = !this.low && !heroTiers && residents.has(this.modelAliases.get(def.id)!);
        // A conversion can put the infected body in the close band immediately.
        // Prepare both forms behind the loading card, including their LOD0 material.
        const parts = def.id.split('.'),
          [kind, species] = parts;
        const pairedAnimalHero =
          parts.length === 2 && (kind === 'infected' || kind === 'healthy') && crowd.pairedAnimalSpecies.includes(species);
        // perf-w6: Alpha bodies draw LOD0 (heroes, and their corpses on both tiers). The Alphas arrive during play
        // (the waves); the first death baked that batch synchronously (~200 ms at low/4x CPU). Bake it while loading there too.
        const alpha =
          (alphaLooks['inf.alpha'].includes(def.asset) || alphaLooks['inf.mega-alpha'].includes(def.asset)) &&
          (residents.has(this.modelAliases.get(def.id)!) || alphaLevel);
        const planned = [...new Set(warmHero || pairedAnimalHero || alpha ? ['lod0' as const, ...lods] : lods)];
        const key = crowdModelKey(def);
        if (pairedAnimalHero) this.pairedAnimalModels.add(key);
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
  protected replacedAsset?(asset: string): boolean;

  /** Same authored tiers, prepared after the first gameplay frames. Visible
   * arrivals can join these deduplicated requests ahead of the background queue. */
  startStreaming(): void {
    if (this.streaming || !this.staged) return;
    this.streaming = true;
    // On-demand tier requests remain available even when the background budget is exhausted.
    this.streamingReady = (async () => {
      let remaining = this.crowd.backgroundBatchBudget;
      for (const [key, lods] of this.plannedLods) {
        if (this.disposed || remaining <= 0) return;
        // Keep the on-demand requests and opening tiers for every model.
        // A replaced body needs no second speculative bake behind the film cast.
        if (this.replacedAsset?.(this.definitions.get(key)!.asset)) continue;
        await Promise.all(lods.slice(0, remaining).map(lod => this.requestBatch(this.definitions.get(key)!, lod)));
        remaining -= lods.length;
      }
    })().catch(error => {
      if (!this.disposed) console.error(error);
    });
  }
  protected requestBatch(def: CrowdDef, lod: CrowdLod): Promise<void> {
    const key = `${crowdModelKey(def)}:${lod}`;
    if (this.batches.has(key)) return Promise.resolve();
    const previous = this.pending.get(key);
    if (previous) return previous;
    const pending = this.services.batches.loadBatch(def, lod).finally(() => this.pending.delete(key));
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
        usesCivilianBody(e)
      )
        continue;
      const nearby = !player || Math.hypot(e.transform.x - player.x, e.transform.z - player.z) <= radius;
      if (!nearby && view && !this.visibility.visible(e.transform.x, e.transform.y + 0.2, e.transform.z, 3)) continue;
      const role = e.civilian?.enclosureAnimal ? `healthy.${e.civilian.enclosureAnimal}` : e.archetype;
      const variant = crowdVariant(e);
      const key = (variant && this.modelAliases.get(variant)) || this.modelAliases.get(role);
      if (!key) continue;
      needed.add(key);
      // outfitKey draws a typed Alpha with its own type look; the scripted Mega keeps its authored costume.
      const look = this.outfitKey(key, e);
      if (this.definitions.has(look)) needed.add(look);
    }
    return needed;
  }
  private modelKey(id: string): string | undefined {
    const key = this.modelAliases.get(id);
    return key && this.definitions.has(key) ? key : undefined;
  }
  /** The registered model that draws this body. A role or look the level never registered would silently wear the runner's
   * body instead of its own figure: say so once (`npm run qa:figures` plays every level against the same rule). */
  protected figureKey(e: EntitySnapshot): string {
    const role = e.civilian?.enclosureAnimal ? `healthy.${e.civilian.enclosureAnimal}` : e.archetype,
      variant = crowdVariant(e);
    const roleKey = this.modelKey(role),
      variantKey = variant ? this.modelKey(variant) : roleKey;
    if (!variantKey) this.reportUnregistered(variant ?? role);
    return this.outfitKey(variantKey ?? roleKey ?? this.modelKey('infected.runner')!, e);
  }
  private readonly unregistered = new Set<string>();
  private reportUnregistered(look: string): void {
    if (this.unregistered.has(look)) return;
    this.unregistered.add(look);
    console.warn(`[crowd] ${this.world.scenario}: ${look} has no registered figure (add it to the level's crowd cast)`);
  }
  /** Street costumes use stable entity IDs. Alpha types choose their own
   * silhouettes. Explicit models and scripted Mega costumes stay intact. */
  private outfitKey(key: string, e: EntitySnapshot): string {
    // Match the explicit Scene Lab specimen on the scripted actor and its corpse.
    if (e.infected?.model || outfitRigs[key]) return key;
    const asset = this.definitions.get(key)?.asset ?? key;
    if (alphaLooks['inf.mega-alpha'].includes(asset)) {
      const mission = isMega(e) ? this.world.systems.missions?.state : undefined,
        look = mission && this.crowd.megaLooks?.find(({ state }) => !state || mission.states[state])?.look;
      return (look && this.modelKey(look)) ?? key;
    }
    const costume = infectedTraits(e.archetype)?.asset;
    if (costume && outfitRigs[costume]) return this.modelKey(costume) ?? key;
    const outfit = streetOutfit(asset, appearanceSample(e.id, 6));
    if (outfit !== asset) return this.modelKey(outfit) ?? key;
    if (alphaLooks['inf.alpha'].includes(asset)) {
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
    emotionField(this.world).bodies.begin(EmotionField.unbudgeted ? undefined : view?.camera, typeof innerHeight === 'number' ? innerHeight : 900);
    const heroDrawBudget = this.selectHeroes(view, focus);
    // Dense mixed crowds trade a few dog triangles for one fewer draw, retaining
    // both authored coats and the exact higher-detail LOD1 surfaces/poses.
    const shareDogs = this.sharedDogCoats && heroDrawBudget === 0 && this.rolePixels.has('inf.dog') && this.rolePixels.has('inf.dog.cream');
    for (const e of this.figures) this.drawFigure(e, view, alpha, focus, this.heroIds, shareDogs);
    this.finishFrame(view, focus);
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
      combatMotion.get(this.world),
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
    const dense = !this.low && (this.world.systems.infected?.active.length ?? 0) >= denseCrowdLod2;
    for (const e of this.figures) {
      if (
        (e.faction !== 'infected' && !e.civilian?.enclosureAnimal) ||
        !e.combat ||
        e.hidden ||
        e.infected?.hidden ||
        e.corpse ||
        usesCivilianBody(e)
      )
        continue;
      if (e.health.current <= 0 && this.world.tick - (e.infected?.deadAt ?? 0) >= this.corpseTicks) continue;
      const distance = Math.hypot(e.transform.x - focus.x, e.transform.z - focus.z);
      if (distance > this.cullDistance) continue;
      const key = this.figureKey(e);
      const asset = this.definitions.get(key)!.asset;
      const d = this.registry.definition(asset).dimensions;
      if (!this.visibility.visible(e.transform.x, e.transform.y - 0.7 + d.y / 2, e.transform.z, Math.hypot(d.x, d.y, d.z) / 2 + 0.75))
        continue;
      const human = humanRoles.has(e.archetype) || alphaLookAssets.includes(asset);
      const prone = human && (e.infected?.legLost || infectedTraits(e.archetype)?.view?.crawls);
      const portrait = human || this.pairedAnimalModels.has(key);
      const projected = this.visibility.pixels(
        e.transform.x,
        e.transform.y,
        e.transform.z,
        human ? Math.max(d.y, d.x, crowdStandingLodHeight) : d.y,
      );
      const pixels = prone ? proneBodyPixels(projected, distance) : projected;
      this.rolePixels.set(key, Math.max(this.rolePixels.get(key) ?? 0, pixels));
      if ((this.low || dense) && crowdLod(pixels, this.footBands.get(e.id), portrait ? residentLodPixels : undefined) === 'lod1')
        this.nearBodies.push({ id: e.id, distance });
      if (this.low && !portrait && !infectedTraits(e.archetype)?.alpha) continue;
      if (distance > (this.previousHeroes.has(e.id) ? 13 : 12)) continue;
      const band = this.pairedAnimalModels.has(key) ? animalPixels : human ? portraitPixels : { enter: 196, leave: 164 };
      const hero = !view || pixels > (this.heroBands.get(e.id) ? band.leave : band.enter);
      this.heroBands.set(e.id, hero);
      if (!hero) continue;
      // Hold an existing hero until a replacement is clearly closer.
      const score = distance - (this.previousHeroes.has(e.id) ? 0.75 : 0);
      let at = 0;
      while (at < this.nearest.length && this.nearest[at].distance <= score) at++;
      if (at < foregroundLimit) {
        this.nearest.splice(at, 0, { id: e.id, distance: score, role: key });
        if (this.nearest.length > foregroundLimit) this.nearest.pop();
      }
    }
    // Bound phone geometry while retaining near detail for the closest sixteen bodies.
    this.nearBodies.sort((a, b) => a.distance - b.distance || a.id - b.id);
    for (const body of this.nearBodies.slice(0, this.low ? 16 : denseNearLod1)) this.nearIds.add(body.id);
    // One background tier per role protects the largest visible silhouette and
    // avoids a third active draw for every archetype in a mixed horde.
    for (const [role, pixels] of this.rolePixels) this.roleLods.set(role, crowdLod(pixels, this.roleLods.get(role)));
    return this.assignForeground();
  }
  /** Frame end: static corpse detail and culling, instance counts and buffer update ranges. */
  private finishFrame(view: View | undefined, focus: { x: number; z: number }): void {
    this.staticCorpses.updateDetail(focus, this.low ? this.crowd.humanCorpseDetailBudget : Infinity);
    if (view) this.staticCorpses.cull(this.frustum, view.heroLevel);
    if (this.pairedAnimalModels.size) this.staticCorpses.addGroundContacts(this.shadows, this.shadowDiameterM);
    for (const batch of this.batches.values()) {
      batch.mesh.count = batch.count;
      batch.mesh.visible = batch.count > 0;
      if (batch.count) {
        batch.poses.submit(batch.count);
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
    for (const mesh of [this.ashHeaps, this.ashBones]) {
      mesh.visible = mesh.count > 0;
      if (mesh.count) mesh.instanceMatrix.needsUpdate = true;
    }
    if (this.ashHeaps.instanceColor && this.ashHeaps.count) this.ashHeaps.instanceColor.needsUpdate = true;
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
    const ashProgress = this.drawAsh(e);
    if (ashProgress === null || this.drawKeptLook(e)) return;
    const pick = this.services.figures.figureBatch(figure, view, heroes, shareDogs);
    if (!pick) return;
    const state = this.services.figures.figureState(figure, pick, alpha, distance);
    const clip = this.services.clips.figureClip(figure, pick, state);
    const animal = this.services.clips.animalClip(figure, pick, state, clip.clip, clip.heavy);
    const phase = this.services.clips.figurePhase(figure, pick, state, clip, animal);
    const place = this.services.figures.figurePlace(figure, pick, state, animal, phase, alpha);
    if (!this.services.figures.drawBody(figure, distance, ashProgress, pick, state, clip, animal, phase, place)) return;
    this.transform.makeTranslation(e.transform.x, this.shadowHeight(e.transform.x, e.transform.z), e.transform.z);
    this.shadows.setMatrixAt(this.shadows.count++, this.transform);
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
      const ground = this.world.systems.districts?.groundHeight(x, z) ?? 0;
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
  private readonly shadowDiameterM = 1.2;
  protected shadowHeight(x: number, z: number) {
    const h = this.street?.(x, z);
    return h == null ? (this.world.systems.districts?.groundHeight(x, z) ?? 0) + 0.018 : h + 0.006;
  }
  /** A pedestrian who turned keeps its own body and clothes (NpcView's civilian crowd); only the contact shadow is drawn here. */
  private drawKeptLook(e: EntitySnapshot): boolean {
    if (!e.ashDeath && usesCivilianBody(e)) {
      if (!e.corpse && this.shadows.count < 350) {
        this.transform.makeTranslation(e.transform.x, this.shadowHeight(e.transform.x, e.transform.z), e.transform.z);
        this.shadows.setMatrixAt(this.shadows.count++, this.transform);
      }
      return true;
    }
    return false;
  }
  drawnCorpses(): { id: number; x: number; y: number; z: number }[] {
    return this.staticCorpses.drawnWithAnimated(this.deadFeet.values(), id => this.world.entities.get(id));
  }
  /** Keep settled bodies on clear ground, giving each a readable footprint.
   * This is presentation only; damage and revive continue to use sim transforms. */
  private corpsePosition(e: EntitySnapshot, deadAtTick: number, prone?: number) {
    return corpseLayout(this.world).place(e, deadAtTick, prone);
  }
  /** alpha-white: the hit flash a figure draws. A pulse lasts 0.1 s of render time (Vfx), and never more than
   * hitFlashTicks of simulation: paused stepping (QA drivers, e2e) froze the render clock, so every Alpha hit
   * under fire stayed at peak white. Downed and dead bodies never flash: a corpse keeps its own look. */
  protected flashStrength(e: { health: { current: number } }, feedback: { strength: number; at: number } | undefined): number {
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
    for (const mesh of [this.shadows, this.caps, this.ashHeaps, this.ashBones]) {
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
