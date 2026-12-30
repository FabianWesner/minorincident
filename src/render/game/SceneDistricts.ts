/** District dressing, shared scene resources, environment and post-processing preparation and disposal. */
import { MeshGridMaterial } from '../MeshGridMaterial';
import type { EntitySnapshot } from '../../sim/world/types';
import type { Occlusion } from '../Occlusion';
/** Shared district lighting/assets, district loading, streamed preparation and their resource lifecycle. */
import { Mesh, PlaneGeometry, BoxGeometry, MeshBasicNodeMaterial, type Scene, type PerspectiveCamera, type Object3D } from 'three/webgpu';
import type { SimWorld } from '../../sim/root/SimWorld';
import { isLevelId } from '../../sim/level/levelRegistry';
import { viewConfigOf, type LevelViewConfig } from '../../presentation/levelPresentation';
import type { Renderer } from '../Renderer';
import type { View } from '../View';
import type { LookUniforms } from '../LookUniforms';
import type { QualityTier } from '../../core/Quality';
import type { SceneActors } from './SceneActors';
import type { LevelViewRegistry } from '../levelView';
import { viewProbes, type ViewQa } from '../../presentation/ViewQa';
import type { LevelSceneViews } from './LevelSceneViews';
import type { CourierPresenter } from '../characters/CourierPresenter';
import { DistrictView } from '../DistrictView';
import { Lighting } from '../Lighting';
import { Materials } from '../Materials';
import { DistrictAssets } from '../assets/DistrictAssets';
import { Grass, type windPhase } from '../Grass';
import { Environment } from '../lighting/Environment';
import { CharacterView } from '../characters/CharacterView';
import { fieldSleeves } from '../characters/wardrobe';
import { PostFx } from '../PostFx';
import { layoutLights } from '../WorldLights';
import { loadMeasure } from '../../assets/loadTiming';
import { loadGate } from '../assets/loadGate';
import { lodPolicy } from '../lodPolicy';
import { pickBodies } from '../characters/PickBodies';
interface DistrictHost {
  readonly meshes: Mesh[];
  readonly occlusion: Occlusion;
  readonly world: SimWorld;
  readonly scene: Scene;
  readonly view: View;
  readonly camera: PerspectiveCamera;
  readonly renderer: Renderer;
  readonly look: LookUniforms;
  readonly quality: QualityTier;
  readonly actors: SceneActors;
  readonly levelViews: LevelViewRegistry;
  readonly missionHidden: boolean;
  readonly qa: ViewQa | null;
  readonly generation: number;
  readonly playSeconds: number;
  readonly levelScene: LevelSceneViews;
  readonly courier: CourierPresenter;
  config(): LevelViewConfig;
  warmHidden(batch: Object3D): Promise<void>;
  swapSlot(): Promise<void>;
}
export class SceneDistricts {
  constructor(private readonly host: DistrictHost) {}
  environment?: Environment;
  lighting: Lighting | null = null;
  materials: Materials | null = null;
  districtResources: {
    lighting: Lighting;
    materials: Materials;
    registry: DistrictAssets;
    phase: ReturnType<typeof windPhase>;
    grassMaterial: ReturnType<typeof Grass.material>;
  } | null = null;
  resourceDistricts = '';
  resourceKey(): string | undefined {
    const districts = this.host.world.systems.districts?.composition.districts
      .map(d => `${d.id}:${d.origin.join(',')}`)
      .sort()
      .join('|');
    if (!districts) return undefined;
    // Beside the models at the placements (DistrictAssets.useModels) these two are built into the shared resources.
    const { tiledWalls, courierLettering } = this.host.config().district;
    return JSON.stringify([districts, tiledWalls, courierLettering]);
  }
  districts: DistrictView | null = null;
  postFx: PostFx | null = null;
  retiredPostFx: ReturnType<PostFx['diagnostics']> | null = null;
  dofEnabled = false;
  readonly preparedDistrictViews = new Map<SimWorld['systems']['districts'], DistrictView>();
  pendingPreparation: { shared: NonNullable<SceneDistricts['districtResources']>; instanceCapacity?: number } | null = null;
  async loadDistrictScene(player: ReturnType<SimWorld['entities']['get']>): Promise<{ actors: Promise<unknown> }> {
    const shared = this.installDistrictLighting();
    const townInstancing = this.host.config().district.townInstancing;
    const instanceCapacity = townInstancing ? this.host.renderer.attributeInstanceCapacity() : undefined;
    const t = performance.now();
    this.districts = new DistrictView(
      this.host.world.systems.districts!,
      this.materials!,
      shared.registry,
      shared.phase,
      shared.grassMaterial,
      this.host.quality === 'low',
      instanceCapacity,
      isLevelId(this.host.world.systems.districts!.composition.id)
        ? this.host.levelViews[this.host.world.systems.districts!.composition.id]?.overview
        : undefined,
    );
    this.host.actors.character = new (viewProbes.figures?.CharacterView ?? CharacterView)();
    // Objective transitions swap to prepared decay variants without a hitch (M1-22): they load
    // with the level (sharing its prototypes) and are warmed below; their LOD0 streams later.
    const variants = [...this.host.world.preparedDistricts.values()]
      .filter(prepared => prepared !== this.host.world.systems.districts!)
      .map(prepared => new DistrictView(prepared, this.materials!, shared.registry, shared.phase, shared.grassMaterial,
        this.host.quality === 'low', instanceCapacity));
    // E19: the first level is played as the courier (white cap, orange tee, teal bag); same rig/animations.
    const budget = this.host.config().courier.characterVariantBudget[this.host.missionHidden ? 'background' : 'foreground'];
    const preferred = player?.survivor?.variant;
    const characterVariants: ('female' | 'male')[] = preferred && budget < 2
      ? [preferred, preferred === 'female' ? 'male' : 'female'] : ['female', 'male'];
    const character = this.host.actors.character.init(
      this.materials!,
      Boolean(this.host.world.systems.combat),
      this.host.quality === 'low',
      this.host.world.systems.districts!.composition.scene?.courier ? 'courier' : this.host.config().courier.outfit,
      this.host.qa?.skinnedCourier ?? true,
      viewConfigOf(this.host.world).courier.storyProp,
      characterVariants.slice(0, budget),
      this.host.config().courier.headAccessories,
      this.host.config().courier.sleeveSkins ?? (this.host.view.perspective ? fieldSleeves : undefined),
    );
    // Actor models download and bake while the district loads (they do not depend on it).
    const actors = this.host.actors.start(character);
    actors.catch(() => {}); // a district failure must not leave it unhandled
    const initialFocus =
      townInstancing || this.host.world.systems.districts!.districts.some(d => !!d.layout.terrainChunks?.length)
        ? this.host.view.cameraTarget
        : undefined;
    const heroAtSpawn = this.host.quality === 'high' && this.host.renderer.selectedBackend === 'webgl';
    await Promise.all([
      this.districts.load(1, initialFocus, heroAtSpawn),
      shared.lighting.loadCanopy(),
      character,
      ...variants.map(variant => variant.load(1, initialFocus, heroAtSpawn)),
    ]);
    if (this.districts.terrainState()) {
      this.districts.warmHero = batch => this.host.warmHidden(batch);
      this.districts.swapSlot = () => this.host.swapSlot();
    }
    loadMeasure('view:districts+character', t);
    if (townInstancing) await this.prepareDistrictViews(variants, shared, instanceCapacity);
    this.host.scene.add(this.districts);
    this.lighting!.field.setStatic(layoutLights(this.host.world.systems.districts!));
    this.lighting!.practicalEffects.install(this.host.world.systems.districts!);
    this.postFx = new PostFx(
      this.host.renderer,
      this.host.scene,
      this.host.camera,
      this.host.quality,
      this.host.look,
      this.host.config().lighting.indoorGrade,
      this.host.config().lighting.contactSamples[this.host.quality],
    );
    this.postFx.setDof(this.dofEnabled);
    this.host.scene.add(this.host.actors.character);
    return { actors };
  }
  configurePostEffect(configure: (effect: PostFx) => void): void {
    if (!this.postFx) return;
    configure(this.postFx);
    this.dofEnabled = this.postFx.snapshot().dof;
  }
  /** The shared district lighting/materials/assets (created once per resource key) installed into the scene. */
  private installDistrictLighting(): NonNullable<SceneDistricts['districtResources']> {
    this.host.renderer.shadowMap.enabled = true;
    if (!this.districtResources) {
      const lighting = new Lighting(
          this.host.scene,
          this.host.look,
          this.host.renderer,
          (this.environment ??= new Environment(this.host.renderer)),
        ),
        district = this.host.config().district,
        materials = new Materials(lighting, this.host.renderer, district.tiledWalls),
        registry = new DistrictAssets(materials, this.host.renderer, undefined, undefined, district.courierLettering),
        phase = materials.wind;
      this.districtResources = { lighting, materials, registry, phase, grassMaterial: Grass.material(materials, phase) };
    }
    const shared = this.districtResources;
    shared.registry.useModels(this.host.config().district.modelAssets);
    this.lighting = shared.lighting;
    this.materials = shared.materials;
    this.host.scene.add(
      this.lighting.sun,
      this.lighting.sun.target,
      this.lighting.hemisphere,
      this.lighting.spot,
      this.lighting.spot.target,
      this.lighting.practicalEffects,
    );
    this.lighting.set(this.host.world.systems.districts!.composition.timeOfDay);
    this.lighting.lamps.state = this.host.world.systems.lightPower;
    this.lighting.lamps.update();
    return shared;
  }
  /** Town instancing: register the prepared variants and warm the spawn's route LODs (or defer them to preparation). */
  private async prepareDistrictViews(
    variants: DistrictView[],
    shared: NonNullable<SceneDistricts['districtResources']>,
    instanceCapacity: number | undefined,
  ): Promise<void> {
    this.preparedDistrictViews.set(this.host.world.systems.districts!, this.districts!);
    for (const variant of variants) {
      variant.visible = false;
      this.preparedDistrictViews.set(variant.world, variant);
      this.host.scene.add(variant);
    }
    const loading = this.host.config().loading, low = this.host.quality === 'low';
    const radius = low ? loading.routeLodCap : this.host.renderer.selectedBackend === 'webgl'
      ? loading.initialRouteRadiusM.webgl : loading.initialRouteRadiusM.webgpu;
    if (radius > 0) {
      const start = performance.now();
      await Promise.all([this.districts!, ...variants].map(view => view.prepare(this.host.view.cameraTarget, () => false, radius)));
      loadMeasure(low || radius > lodPolicy.lod1From ? 'view:route-lods' : 'view:hero-lod0', start);
    }
    if (!low && radius < loading.streamingPrepareRadiusM) this.pendingPreparation = { shared, instanceCapacity };
  }
  startPreparation(): void {
    const pending = this.pendingPreparation,
      current = this.districts,
      generation = this.host.generation;
    this.pendingPreparation = null;
    if (!current) return;
    const quality = this.host.quality;
    const stale = () => generation !== this.host.generation || this.host.quality !== quality;
    const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    this.host.levelScene.preparation = (async () => {
      // Let the loading screen close and the first playable frames settle before streaming starts.
      for (let i = 0; i < 30; i++) await frame();
      if (stale()) return;
      // A preload may finish while a briefing is still open. Downloads start only after
      // the first five seconds of gameplay have settled; test mode keeps readiness with a paused sim.
      while (this.host.world.systems.missions?.state.phase === 'briefing' || (this.host.playSeconds < 5 && !this.host.qa?.testMode)) {
        await frame();
        if (stale()) return;
      }
      loadGate.setPaced(true);
      this.host.actors.npcs?.startStreaming();
      this.host.actors.crowd?.startStreaming();
      if (!pending) return;
      for (const view of this.preparedDistrictViews.values()) view.swapSlot = () => this.host.swapSlot();
      const start = performance.now();
      // The decay variants follow: their swap at an objective transition then finds LOD0 batches ready.
      for (const view of [current, ...[...this.preparedDistrictViews.values()].filter(view => view !== current)]) {
        await view.prepare(this.host.view.cameraTarget, stale, this.host.config().loading.streamingPrepareRadiusM);
        if (stale()) break;
      }
      if (!stale()) loadMeasure('view:background-preparation', start);
    })().catch(error => {
      if (generation === this.host.generation) console.error(error);
    });
  }
  /** A prepared decay swap retains characters, crowd pools, GPU programs, camera and audio. */
  switchPreparedDistrict(): boolean {
    const next = this.preparedDistrictViews.get(this.host.world.systems.districts);
    if (!next) return false;
    if (this.districts) this.districts.visible = false;
    this.districts = next;
    next.visible = true;
    next.setQuality(this.host.quality);
    next.updateLods(this.host.view);
    this.lighting?.set(next.world.composition.timeOfDay);
    this.lighting?.field.setStatic(layoutLights(next.world));
    this.lighting?.practicalEffects.install(next.world);
    return true;
  }
  disposeDistrictViews(): void {
    if (this.postFx) {
      this.postFx.dispose();
      this.retiredPostFx = this.postFx.diagnostics();
    }
    this.postFx = null;
    this.dofEnabled = false;
    for (const district of this.preparedDistrictViews.values()) {
      this.host.scene.remove(district);
      district.dispose();
    }
    if (this.districts && !this.preparedDistrictViews.has(this.districts.world)) {
      this.host.scene.remove(this.districts);
      this.districts.dispose();
    }
    this.preparedDistrictViews.clear();
    this.districts = null;
    this.host.courier.reset();
    pickBodies.reset();
  }
  /** Level materials/lighting go; the shared district resources stay when the next level uses the same districts. */
  releaseLighting(retain: boolean): void {
    if (this.materials !== this.districtResources?.materials) this.materials?.dispose();
    this.materials = null;
    if (this.lighting === this.districtResources?.lighting)
      this.host.scene.remove(
        this.lighting.sun,
        this.lighting.sun.target,
        this.lighting.hemisphere,
        this.lighting.spot,
        this.lighting.spot.target,
        this.lighting.practicalEffects,
      );
    else this.lighting?.dispose();
    this.lighting = null;
    if (retain && this.districtResources) {
      this.districtResources.lighting.field.reset();
      this.districtResources.lighting.setGloom(1);
    } else {
      this.districtResources?.registry.dispose();
      this.districtResources?.grassMaterial.dispose();
      this.districtResources?.materials.dispose();
      this.districtResources?.lighting.dispose();
      this.districtResources = null;
      this.resourceDistricts = '';
    }
  }
  async loadBaseScene(player: EntitySnapshot | undefined): Promise<{ actors: Promise<unknown> | null }> {
    let actors: Promise<unknown> | null = null;
    if (this.host.world.systems.districts) {
      ({ actors } = await this.loadDistrictScene(player));
    } else if (this.host.world.systems.player) {
      this.host.renderer.shadowMap.enabled = true;
      this.lighting = new Lighting(
        this.host.scene,
        this.host.look,
        this.host.renderer,
        (this.environment ??= new Environment(this.host.renderer)),
      );
      this.materials = new Materials(this.lighting, this.host.renderer);
      const ground = new Mesh(
        new PlaneGeometry(
          this.host.world.systems.combat?.definition.ground.width ?? 100,
          this.host.world.systems.combat?.definition.ground.depth ?? 100,
        ),
        this.materials.get('sidewalk'),
      );
      ground.rotation.x = -Math.PI / 2;
      ground.receiveShadow = true;
      this.host.meshes.push(ground);
      this.host.scene.add(ground);
      if (this.host.qa?.labScene(this.host.world.scenario) === 'overlay') {
        this.host.actors.labView = this.host.qa.lookdev(this.materials, this.host.occlusion, false);
        this.host.scene.add(this.host.actors.labView);
      }
      // Isolated survivor labs use the production composite too: courier scene
      // alpha carries grade protection and must be consumed before presentation.
      this.postFx = new PostFx(this.host.renderer, this.host.scene, this.host.camera, this.host.quality, this.host.look);
      this.host.actors.character = new (viewProbes.figures?.CharacterView ?? CharacterView)();
      await this.host.actors.character.init(
        this.materials,
        Boolean(this.host.world.systems.combat),
        this.host.quality === 'low',
        'survivor',
        false,
        undefined,
        this.host.world.scenario === 'survivor' && player?.survivor?.variant ? [player.survivor.variant] : undefined,
      );
      this.host.scene.add(this.host.actors.character);
    } else if (this.host.qa?.labScene(this.host.world.scenario) === 'full') {
      this.host.renderer.shadowMap.enabled = true;
      this.lighting = new Lighting(
        this.host.scene,
        this.host.look,
        this.host.renderer,
        (this.environment ??= new Environment(this.host.renderer)),
      );
      this.materials = new Materials(this.lighting, this.host.renderer);
      this.host.actors.labView = this.host.qa.lookdev(this.materials, this.host.occlusion);
      this.host.scene.add(this.host.actors.labView);
      this.postFx = new PostFx(this.host.renderer, this.host.scene, this.host.camera, this.host.quality, this.host.look);
    } else {
      const ground = new Mesh(new PlaneGeometry(100, 100), new MeshGridMaterial());
      ground.rotation.x = -Math.PI / 2;
      this.host.actors.cube = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicNodeMaterial({ color: '#ed935c' }));
      this.host.meshes.push(ground, this.host.actors.cube);
      this.host.scene.add(...this.host.meshes);
    }
    return { actors };
  }
  /** E25 lighting-pass counters for perf(): light-field CPU ms and pools, shadow maps, the promoted hero shadow light. */
  lightingPerf() {
    const field = this.lighting?.field.snapshot();
    return field
      ? {
          lightFieldMs: field.ms,
          lightPools: field.drawn,
          lightCandidates: field.candidates,
          shadowMaps: this.host.renderer.shadowMap.enabled
            ? Number(this.lighting!.sun.visible && this.lighting!.sun.castShadow && this.lighting!.sun.shadow.autoUpdate) +
              Number(this.lighting!.spot.visible && this.lighting!.spot.castShadow && this.lighting!.spot.shadow.autoUpdate)
            : 0,
          heroLights: Number(this.lighting!.spot.visible && this.lighting!.spot.shadow.intensity > 0),
          heroShadow: Number(this.lighting!.spot.visible && this.lighting!.spot.castShadow && this.lighting!.spot.shadow.autoUpdate),
          preset: this.lighting!.preset,
        }
      : null;
  }
}
