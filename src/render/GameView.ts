import type { VfxSettings } from './vfx/effects/shared';
import type { RenderSettings } from './game/renderSettings';
import { SceneRenderFrame } from './game/SceneRenderFrame';
import { SceneDistricts } from './game/SceneDistricts';
import { SceneReveal } from './game/SceneReveal';
import { SceneActors } from './game/SceneActors';
import { LevelSceneViews } from './game/LevelSceneViews';
import { SceneWarmup } from './game/SceneWarmup';
import { SceneCameraFrame } from './game/SceneCameraFrame';
import { sceneSnapshot } from './game/sceneSnapshot';
import { SceneLightFrame } from './game/SceneLightFrame';
import type { LevelViewHost, LevelViewRegistry } from './levelView';
import { type LevelViewConfig, presentationOf, viewConfigOf } from '../presentation/levelPresentation';
import { carTransitionPose } from './characters/carTransition';
import { CourierPresenter } from './characters/CourierPresenter';
import { WeatherView } from './WeatherView';
import { ContactShadows } from './ContactShadows';
import { LookUniforms } from './LookUniforms';
import type { LookPatch } from '../data/lookPatch';
import { qualityBudgets, type QualityTier } from '../core/Quality';
import { MissionUI } from '../ui/MissionUI';
import { corpseLayout } from './characters/CorpseLayout';
import { Color, Mesh, MeshBasicNodeMaterial, Scene } from 'three/webgpu';
import type { Lifecycle } from '../core/Lifecycle';
import type { SimWorld } from '../sim/root/SimWorld';
import type { Transform } from '../sim/world/types';
import { View } from './View';
import { Renderer } from './Renderer';
import { incrementalPreRender } from './PreRenderer';
import { Occlusion } from './Occlusion';
import { PostFx } from './PostFx';
import { Vector3, Vector4 } from 'three';
import { Vfx } from './vfx/Vfx';
import { DistrictView } from './DistrictView';
import type { ProbeTargets, RenderProbes } from './RenderProbes';
import type { ViewQa } from './ViewQa';
import { loadMeasure } from '../assets/loadTiming';
import { loadGate } from './assets/loadGate';
import { layoutLights } from './WorldLights';
import { timeOfDay as timeOfDayPresets } from '../data/timeOfDay';
import { applyPowerChange, backdropHaze, syncArmyBoom, syncDistrictDoors } from './game/levelFrame';

/** Presentation composition: E01 fixture or E02 lookdev, with state flowing only from sim to view. */
export class GameView implements Lifecycle {
  // The scene root stays at identity; moving views update their own matrices.
  readonly scene = Object.assign(new Scene(), { matrixAutoUpdate: false });
  private missionUI: MissionUI | null = null;
  /** A story shot holds the camera (src/sim/missions/story.ts). */
  private cameraStops: (() => void)[] = [];
  /** Queue an explicit relocation; consume it after the simulation finishes restoring its pose and flags. */
  snapCamera(): void {
    this.cameraFrame.snap = true;
  }
  readonly view = new View();
  readonly camera = this.view.camera;
  renderer: Renderer;
  contextLost = false;
  private lostRendererDisposal: Promise<void> | null = null;
  renderedFrames = 0;
  updateCpuMs = 0;
  renderCpuMs = 0;
  private readonly meshes: Mesh[] = [];
  private readonly courier: CourierPresenter;
  private readonly barScene = new Scene();
  private readonly barOccluded = (target: Vector3) => this.districtScene.districts?.occludesBar(this.camera, target) ?? false;
  private panoramaWarmup: ReturnType<typeof incrementalPreRender> | undefined;
  /** Pending shader warm-up while the briefing is shown (see load()). */
  warming: Promise<void> | null = null;
  loadProgress?: (completed: number, total: number) => void;
  /** Speculative menu-time level load: keep the mission UI hidden until the player picks the level. */
  missionHidden = false;
  /** Menu-time (speculative) load: pace heavy steps one per frame and yield to player input. */
  background = false;
  private scenePrepared = false;
  freeze(keepUpdates = false): void {
    this.renderFrame.freeze(keepUpdates);
  }
  unfreeze(): void {
    this.renderFrame.unfreeze();
  }
  get frozen(): boolean {
    return this.renderFrame.frozen;
  }
  presentLoading(): void {
    this.renderFrame.presentLoading();
  }
  private generation = 0;
  get propUploads(): number {
    return this.actors.fixtureProps?.uploads ?? this.districtScene.districts?.propUploads ?? 0;
  }
  weather: WeatherView | null = null;
  vfx: Vfx | null = null;
  private readonly vfxSettings: VfxSettings = {};
  /** Subtle courier locator, depth-tested against bodies and props and drawn above ground decals. */
  readonly look = new LookUniforms();
  private gloomShown = 1;
  private readonly cellarBounds = new Vector4();
  private cellarBlend = 0;
  private readonly occlusion = new Occlusion();
  private readonly playerPosition = new Vector3();
  /** Rifle torch: world lens position and drawn barrel heading, filled by ActionView.rifleTorchBeam each frame. */
  private readonly lightFrame = new SceneLightFrame();
  private readonly projection = new Vector3();
  private weatherPowerRevision = 0;
  /** Scene Lab / e2e render probes (QA builds only). */
  private readonly probes: RenderProbes | null;
  weatherMask(asset: string | null): void {
    if (this.probes) this.probes.weatherAsset = asset;
  }
  private readonly flashOverlay = document.createElement('div');
  /** The active level's views (src/levels/LN/views), created from the registry at their stage. */
  private readonly levelScene: LevelSceneViews;
  private readonly cameraFrame: SceneCameraFrame;
  private readonly sceneWarmup: SceneWarmup;
  private readonly actors: SceneActors;
  private readonly districtScene: SceneDistricts;
  private readonly renderFrame: SceneRenderFrame;
  private readonly revealState: SceneReveal;
  constructor(
    private readonly world: SimWorld,
    private quality: QualityTier = 'high',
    /** QA switches and probes (src/debug/viewQa); null in production. */
    readonly qa: ViewQa | null = null,
    /** Every level's views by id (src/levels/views.ts, passed by the composition root). */
    private readonly levelViews: LevelViewRegistry = {},
  ) {
    this.renderer = new Renderer(undefined, qa?.renderer);
    this.renderFrame = this.createRenderFrame();
    this.districtScene = this.createDistrictScene();
    this.cameraFrame = new SceneCameraFrame(world, this.view, this.playerPosition, () => this.levelScene.story());
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- warm-up reads the current per-level scene across awaits
    const owner = this;
    this.actors = this.createActorViews();
    this.revealState = new SceneReveal(world, this.view, this.actors, {
      districts: () => this.districtScene.districts,
      probes: () => this.probes,
      levels: () => this.levelScene.list,
    });
    this.sceneWarmup = new SceneWarmup({
      get panoramaWarmup() {
        return owner.panoramaWarmup;
      },
      get actors() {
        return owner.actors;
      },
      get renderer() {
        return owner.renderer;
      },
      scene: this.scene,
      camera: this.camera,
      get lighting() {
        return owner.districtScene.lighting;
      },
      view: this.view,
      get character() {
        return owner.actors.character;
      },
      get vfx() {
        return owner.vfx;
      },
      get levelViewList() {
        return owner.levelScene.list;
      },
      get postFx() {
        return owner.districtScene.postFx;
      },
      get background() {
        return owner.background;
      },
      get loadProgress() {
        return owner.loadProgress;
      },
      get vehicles() {
        return owner.actors.vehicles;
      },
      get entityAssets() {
        return owner.actors.entityAssets;
      },
      world: this.world,
      get healthBars() {
        return owner.actors.healthBars;
      },
      barScene: this.barScene,
      get generation() {
        return owner.generation;
      },
      get districts() {
        return owner.districtScene.districts;
      },
      config: () => this.config(),
      updateLights: () => this.updateLights(),
      renderBars: () => this.renderFrame.renderBars(),
    });
    this.levelScene = new LevelSceneViews(world, levelViews, this.levelViewHost(), () => this.generation);
    this.probes = qa?.probes(this.probeTargets()) ?? null;
    this.courier = new CourierPresenter(world);
    this.scene.background = new Color('#293447');
  }
  private createRenderFrame(): SceneRenderFrame {
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- render submission reads the current renderer and scene
    const owner = this;
    return new SceneRenderFrame({
      get background() {
        return owner.background;
      },
      get warming() {
        return owner.warming;
      },
      update: alpha => this.update(alpha),
      get renderer() {
        return owner.renderer;
      },
      scene: this.scene,
      view: this.view,
      camera: this.camera,
      get actors() {
        return owner.actors;
      },
      get districtScene() {
        return owner.districtScene;
      },
      get vfx() {
        return owner.vfx;
      },
      get probes() {
        return owner.probes;
      },
      barScene: this.barScene,
      get panoramaWarmup() {
        return owner.panoramaWarmup;
      },
      stats: this,
    });
  }
  private createDistrictScene(): SceneDistricts {
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- district loading follows current resources across awaits
    const owner = this;
    return new SceneDistricts({
      meshes: this.meshes,
      occlusion: this.occlusion,
      world: this.world,
      scene: this.scene,
      view: this.view,
      camera: this.camera,
      get renderer() {
        return owner.renderer;
      },
      look: this.look,
      get quality() {
        return owner.quality;
      },
      get actors() {
        return owner.actors;
      },
      levelViews: this.levelViews,
      get missionHidden() {
        return owner.missionHidden;
      },
      get qa() {
        return owner.qa;
      },
      get generation() {
        return owner.generation;
      },
      get playSeconds() {
        return owner.playSeconds;
      },
      get levelScene() {
        return owner.levelScene;
      },
      get courier() {
        return owner.courier;
      },
      config: () => this.config(),
      warmHidden: batch => this.sceneWarmup.hidden(batch),
      swapSlot: () => this.swapSlot(),
    });
  }
  private createActorViews(): SceneActors {
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- actor loading reads the current per-level resources
    const owner = this;
    return new SceneActors({
      get probes() {
        return owner.probes;
      },
      advance: seconds => this.advance(seconds),
      update: alpha => this.update(alpha),
      resetStoryCamera: () => {
        this.cameraFrame.storyCamera = false;
      },
      get districtScene() {
        return owner.districtScene;
      },
      get vfxSettings() {
        return owner.vfxSettings;
      },
      setVfx: vfx => {
        this.vfx = vfx;
      },
      get courier() {
        return owner.courier;
      },
      get vfx() {
        return owner.vfx;
      },
      get levelScene() {
        return owner.levelScene;
      },
      playerPosition: this.playerPosition,
      occlusion: this.occlusion,
      get missionUI() {
        return owner.missionUI;
      },
      get missionHidden() {
        return owner.missionHidden;
      },
      meshes: this.meshes,
      get hideCourier() {
        return owner.probes?.hide.courier;
      },
      get hideCrowd() {
        return owner.probes?.hide.crowd;
      },

      get renderer() {
        return owner.renderer;
      },
      world: this.world,
      scene: this.scene,
      view: this.view,
      camera: this.camera,
      get quality() {
        return owner.quality;
      },
      get materials() {
        return owner.districtScene.materials;
      },
      get scenePrepared() {
        return owner.scenePrepared;
      },
      barScene: this.barScene,
      config: () => this.config(),
      ground: this.drawnGround,
      get aimCone() {
        return !!owner.qa?.aimCone;
      },
      warmHidden: batch => this.sceneWarmup.hidden(batch),
    });
  }
  onMissionChange: () => void = () => this.update(1);
  refreshMissionUI(): void {
    if (!this.missionHidden) this.missionUI?.update(this.camera, innerWidth, innerHeight);
  }
  async init(): Promise<void> {
    await this.renderer.init();
    this.resize();
    this.renderer.domElement.style.display = 'block';
    document.querySelector('#game')!.appendChild(this.renderer.domElement);
    this.missionUI = new MissionUI(this.world, () => this.onMissionChange());
    this.flashOverlay.style.cssText = 'position:fixed;inset:0;background:white;opacity:0;pointer-events:none;z-index:3';
    document.querySelector('#game')!.appendChild(this.flashOverlay);
    window.addEventListener('resize', this.resize);
  }
  private readonly resize = (): void => {
    const dpr = Number(this.qa?.dpr ?? devicePixelRatio);
    this.renderer.setPixelRatio(Math.min(Number.isFinite(dpr) && dpr > 0 ? dpr : 1, qualityBudgets[this.quality].pixelRatio));
    const width = document.documentElement.clientWidth,
      height = document.documentElement.clientHeight;
    this.renderer.setSize(width, height);
    this.view.resize(width, height);
    this.update(1);
  };
  /** Apply inexpensive tier controls without rebuilding the level or interrupting its simulation. */
  setQuality(tier: QualityTier): void {
    const changed = this.quality !== tier;
    this.quality = tier;
    this.resize();
    if (changed) this.levelScene.prepared = null;
    if (changed && this.districtScene.postFx) {
      const enabled = this.districtScene.postFx.bloomEnabled.value;
      this.districtScene.postFx.dispose();
      this.districtScene.retiredPostFx = this.districtScene.postFx.diagnostics();
      this.districtScene.postFx = new PostFx(this.renderer, this.scene, this.camera, tier, this.look, this.config().lighting.indoorGrade);
      this.districtScene.postFx.bloomEnabled.value = enabled;
      this.districtScene.postFx.setDof(this.districtScene.dofEnabled);
      this.districtScene.postFx.applyLook();
    }
    this.districtScene.lighting?.setQuality(tier);
    this.districtScene.districts?.setQuality(tier);
    this.vfx?.set({ quality: tier });
    this.actors.crowd?.setQuality(tier);
    this.actors.npcs?.setQuality(tier);
  }
  /** Three's WebGL fallback reports loss but does not rebuild its backend on restore.
   * Recreate renderer GPU state on the same canvas so touch/pointer listeners survive. */
  retireLostRenderer(): void {
    this.lostRendererDisposal = this.renderer.dispose().catch(error => console.warn('Lost renderer disposal failed', error));
  }
  async restoreContext(): Promise<void> {
    const canvas = this.renderer.domElement;
    this.reset();
    this.districtScene.environment?.dispose();
    this.districtScene.environment = undefined;
    await this.lostRendererDisposal;
    this.lostRendererDisposal = null;
    this.renderer = new Renderer(canvas, this.qa?.renderer);
    await this.renderer.init();
    this.resize();
    await this.load();
    this.contextLost = false;
    this.update(1);
  }
  async load(): Promise<void> {
    this.prepareLoad();
    // A live handover keeps its frame budget while assets and batches assemble.
    // A cold menu load has no live scene to update: use the foreground policy.
    const cooperative = this.config().loading.cooperativeLoad && this.renderFrame.frozenUpdates;
    if (cooperative) loadGate.setPaced(true);
    const player = this.world.entities.get(1);
    this.view.framing = this.levelFraming();
    this.view.reset(player?.transform ?? { x: 0, z: 0 }, true);
    for (const type of ['checkpoint.restored', 'player.respawned'] as const)
      this.cameraStops.push(this.world.events.on(type, () => this.snapCamera()));
    // The actors' load stays pending (wrapped: an awaited promise would adopt it) until assembleActors.
    const { actors } = await this.districtScene.loadBaseScene(player);
    if (this.actors.character) {
      this.actors.contactShadows = new ContactShadows(this.world);
      this.scene.add(this.actors.contactShadows);
    }
    await this.levelScene.add('early');
    if (player) this.actors.addCourierMarkers();
    let t = performance.now();
    await this.actors.assembleActors(actors);
    t = loadMeasure('view:actors', t);
    this.applyLoadedLook();
    await this.actors.warmResidents();
    const { restorePrewarmed, corgiPrewarmed } = await this.sceneWarmup.prewarmHidden();
    for (const view of this.levelScene.list) view.prewarm?.();
    t = loadMeasure('view:lod-ready', t);
    const warm = async (): Promise<void> => {
      try {
        await this.sceneWarmup.warmUp(cooperative, restorePrewarmed, corgiPrewarmed);
      } finally {
        restorePrewarmed();
      }
    };
    const finish = (): void => {
      loadMeasure('view:warm-up', t);
      this.scenePrepared = true;
      // Camera/paused-step LOD requests can precede the deferred five-second
      // stream. Prepare their GPU buffers before any replacement becomes visible.
      for (const view of this.districtScene.preparedDistrictViews.values()) view.warmHero = batch => this.sceneWarmup.hidden(batch);
      if (this.probes) this.probes.idPass = !!this.qa?.idPass;
      this.update(1);
      this.missionUI?.prepare();
      // High can request street LOD1 before deferred preparation starts.
      // Pace those batches from the first playable frame too: the station approach
      // otherwise runs an unsliced static batch just before the five-second gate.
      if (this.config().loading.pacedLoadHigh && this.quality === 'high') loadGate.setPaced(true);
      this.districtScene.startPreparation();
    };
    // Combat scenes can reveal pooled blast materials long after loading (including
    // delayed secondary blasts). Warm their HDR/MSAA draws before accepting input.
    // E20/E21: the town levels run the same crowd and outbreak look, so they use the same full shader warm-up.
    // Also reveals hidden movement/mission meshes on approach. Compile their
    // graphs behind the loading card, rather than linking cold WebGL programs in play.
    const fullWarmUp = !!this.vfx || this.config().loading.fullShaderWarmUp || viewConfigOf(this.world).loading.missionShaderWarmUp;
    if (fullWarmUp && this.background) {
      const generation = this.generation;
      this.warming = warm().then(() => {
        if (generation === this.generation) {
          this.warming = null;
          finish();
        }
      });
      void this.warming.catch(error => console.error(error));
      return;
    }
    // Any scene with VFX takes the full warm-up on both backends (hidden blast/fireball/debris/puff/flame pools,
    // and the PostFx heat-haze graph compile behind the loading card, WebGL programs and WebGPU pipelines alike).
    try {
      if (fullWarmUp) await warm();
      else await (this.districtScene.postFx ? this.districtScene.postFx.compile() : this.renderer.compileAsync(this.scene, this.camera));
      // The horizon's rocks enter the view well after departure. Warm every coarse
      // material in the gameplay HDR context before control, rather than linking
      // a cold WebGL sidewalk shader synchronously at the first crossing seam.
      const horizon = this.districtScene.districts?.horizonForWarmup();
      if (horizon) await this.sceneWarmup.hidden(horizon);
    } finally {
      restorePrewarmed();
    }
    finish();
  }
  /** Camera range, district resources and the cellar grade bounds for the level being loaded. */
  private prepareLoad(): void {
    // The crossing survey views span hundreds of metres, including portrait framing.
    this.camera.far = this.world.districts?.districts.some(d => !!d.layout.terrainChunks?.length) ? 1600 : 600;
    this.camera.updateProjectionMatrix();
    const districts = this.world.districts?.composition.districts
      .map(d => `${d.id}:${d.origin.join(',')}`)
      .sort()
      .join('|');
    const districtKey = districts ? `${districts}|departure:${this.config().lighting.skylineBackdrop}` : undefined;
    this.reset(districtKey);
    this.districtScene.resourceDistricts = districtKey ?? '';
    this.cellarBounds.set(0, 0, 0, 0);
    if (this.config().lighting.indoorGrade)
      for (const district of this.world.districts?.districts ?? []) {
        const bounds = district.layout.placements.find(p => p.assetId === 'int.basement-cellar')?.visualAabb;
        if (bounds)
          this.cellarBounds.set(
            (bounds.min[0] + bounds.max[0]) / 2 + district.origin[0],
            (bounds.min[2] + bounds.max[2]) / 2 + district.origin[1],
            (bounds.max[0] - bounds.min[0]) / 2,
            (bounds.max[2] - bounds.min[2]) / 2,
          );
      }
    this.cellarBlend = this.inCellar() ? 1 : 0;
  }
  /** Districts, an isolated survivor/lab scene or the empty grid; returns the district actors' load when it started one. */
  private applyLoadedLook(): void {
    if (this.world.combat && this.districtScene.materials) this.actors.createVfx(this.districtScene.materials);
    if (this.qa?.labScene(this.world.scenario) === 'composite')
      this.districtScene.postFx = new PostFx(this.renderer, this.scene, this.camera, this.quality, this.look);
    if (this.qa?.physicsDebug) {
      this.actors.wireframe = this.qa.wireframe(this.world.physics);
      this.scene.add(this.actors.wireframe.lines);
    }
    this.districtScene.lighting?.applyLook();
    this.districtScene.materials?.applyLook();
    this.districtScene.postFx?.applyLook();
    this.districtScene.districts?.applyLook();
    this.districtScene.lighting?.setQuality(this.quality);
    this.districtScene.districts?.setQuality(this.quality);
    this.actors.crowd?.setQuality(this.quality);
    // The shutter first appears at level completion; include its hidden surface
    // in the same loading warm-up as the rest of the story scene.
    this.levelScene.story();
    // Warm the level's actual surface graph, including haze/ash/rain, rather
    // than clear weather. A daylight fire adds the field bit to that graph;
    // compiling field-only here left haze + field shaders cold at fallback.
    if (!this.weather && this.districtScene.lighting && this.world.weather) {
      this.weather = new WeatherView(this.world, this.districtScene.lighting);
      this.scene.add(this.weather);
      this.weather.update(this.view, this.quality, this.vfxSettings.flashReduction ?? false);
    }
  }
  switchPreparedDistrict(): boolean {
    return this.districtScene.switchPreparedDistrict();
  }
  private levelViewHost(): LevelViewHost {
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- the host reads the live fields
    const view = this;
    return {
      world: this.world,
      scene: this.scene,
      get materials() {
        return view.districtScene.materials;
      },
      view: this.view,
      camera: this.camera,
      quality: () => this.quality,
      vfx: () => this.vfx,
      flashReduction: () => !!this.vfxSettings.flashReduction,
      districts: () => this.districtScene.districts,
      lighting: () => this.districtScene.lighting,
      warmHidden: batch => this.sceneWarmup.hidden(batch),
      stageWarmup: root => this.stageWarmup(root),
      prepareAround: (key, target, radius) => this.levelScene.prepareAround(key, target, radius),
    };
  }
  private stageWarmup(root: import('three/webgpu').Object3D): void {
    this.panoramaWarmup = this.sceneWarmup.stage(root);
  }
  /** Real render seconds, deliberately independent of sim ticks/time scale. */
  frame(seconds: number): void {
    const dt = Math.min(1, seconds);
    this.playSeconds += dt;
    this.vfx?.advance(dt);
    for (const view of this.levelScene.list) view.frame?.(dt);
    const target = this.inCellar() ? 1 : 0;
    this.cellarBlend += (target - this.cellarBlend) * (1 - Math.exp(-8 * dt));
    if (Math.abs(target - this.cellarBlend) < 0.001) this.cellarBlend = target;
  }
  private inCellar(): boolean {
    return !!presentationOf(this.world).lighting?.indoor?.(this.world);
  }
  /** The static view switches of the loaded scenario's level. */
  private config(): LevelViewConfig {
    return viewConfigOf(this.world);
  }
  /** Seconds of running play since the level loaded (menus/briefing/pause excluded). */
  private playSeconds = 0;
  /** Network-only extras wait until the first playable frames have been presented. */
  get backgroundReady(): boolean {
    return (
      this.world.missions?.state.phase !== 'briefing' &&
      (!!this.qa?.testMode || (!this.warming && !this.background && this.playSeconds > 0.25))
    );
  }
  /** Required tiers must swap within its two-second walking prefetch horizon.
   * Other levels retain their startup admission; all swaps use the load gate. */
  private async swapSlot(): Promise<void> {
    while (!this.config().loading.skipPlayWarmup && this.playSeconds < 4 && !this.qa?.testMode)
      await new Promise(resolve => setTimeout(resolve, 250));
    await loadGate.wait();
  }
  /** Living, shown people (courier, pedestrians, story actors, infected) for the automatic street doors. */
  private *doorBodies(): Generator<{ x: number; z: number }> {
    for (const e of this.world.entities.iterate())
      if (!e.hidden && e.health.current > 0 && (e.id === 1 || e.civilian || e.infected)) yield e.transform;
  }
  advance(seconds: number): void {
    this.cameraFrame.advance(seconds, {
      districts: this.districtScene.districts,
      entityAssets: this.actors.entityAssets,
      vehicles: this.actors.vehicles,
      levels: this.levelScene.list,
      companionId: this.revealState.subject.companionId,
      labView: this.actors.labView,
      occlusion: this.occlusion,
    });
  }
  /** The level's camera framing by position; QA builds accept `l10cam=<scale>,<fovDeg>` to compare wide framings. */
  private levelFraming(): ((x: number, z: number) => { scale: number; fovDeg: number }) | null {
    const qa = this.qa?.wideFraming;
    const wide = qa && qa.every(Number.isFinite) ? { scale: qa[0], fovDeg: qa[1] } : undefined;
    return presentationOf(this.world).camera?.framing?.(this.world, wide) ?? null;
  }
  preset(name: string): void {
    this.cameraFrame.preset(name, { qa: this.qa, actors: this.actors, districts: this.districtScene, update: alpha => this.update(alpha) });
  }
  setLook(patch: LookPatch): void {
    this.look.set(patch);
    this.applyLook();
  }
  resetLook(): void {
    this.look.reset();
    this.applyLook();
  }
  private applyLook(): void {
    this.districtScene.lighting?.applyLook();
    this.districtScene.materials?.applyLook();
    this.districtScene.postFx?.applyLook();
    this.districtScene.districts?.applyLook();
    this.update(1);
  }
  settings(patch: RenderSettings): void {
    this.actors.settings(patch);
  }
  /** Scene Lab reference: disable only solid discard, retaining placement eligibility and interior visibility. */
  probeSolidCut(off: boolean, lensPlacements: string[] | null = null, raw = false): void {
    if (this.probes) {
      this.probes.solidCutOff = off;
      this.probes.solidCutLensPlacements = lensPlacements;
      this.probes.solidCutRaw = raw;
    }
    this.update(1);
  }
  /** Scene Lab: hide the courier / the crowd (Mega included) and redraw, for the courier-visible-share probe. */
  probeVisibility(hide: { courier: boolean; crowd: boolean; environment?: boolean; bars?: boolean }): number {
    this.probes?.setHidden(hide);
    this.update(1);
    const player = this.world.entities.get(1);
    return player ? this.revealState.megaDistance(player.transform) : Infinity;
  }
  /** Scene Lab: depth-tested CrowdView silhouette (including retained bodies), preserving the submitted instance/pose and accessory masks. */
  probeCrowdMask(enabled: boolean, species?: string): void {
    if (this.probes) {
      this.probes.infectedIdPass = enabled;
      this.probes.infectedMaskSpecies = enabled ? species : undefined;
    }
    this.update(1);
  }
  /** Project a world point to viewport-normalized coordinates, for masks and input integration. */
  project(x: number, y: number, z: number): number[] {
    return this.projection.set(x, y, z).project(this.camera).toArray();
  }
  crowdFigures() {
    return [...(this.actors.crowd?.getState().figures ?? []), ...(this.actors.npcs?.snapshot().civilians.figures ?? [])];
  }
  /** Scene Lab probes (src/debug/scenelab): the presentation objects it measures. Test/debug use only. */
  /** Drawn ground of the current district view (roads 5 cm above the sim plane, paving, road paint) for tyre contacts. */
  private readonly drawnGround = (x: number, z: number) => this.districtScene.districts?.groundAt(x, z) ?? null;
  labProbes() {
    return this.actors.labProbes();
  }
  renderDiagnostics() {
    return {
      renderer: this.renderer.diagnostics(),
      postFx: this.districtScene.postFx?.diagnostics() ?? null,
      retiredPostFx: this.districtScene.retiredPostFx,
      generation: this.generation,
    };
  }
  renderProbe() {
    return this.probes?.renderProbe(this.renderDiagnostics()) ?? {};
  }
  /** The objects the QA render probes read; getters, since each level replaces them. */
  private probeTargets(): ProbeTargets {
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- the getters read this view's private, per-level fields
    const view = this;
    return {
      get scene() {
        return view.scene;
      },
      get renderer() {
        return view.renderer;
      },
      get camera() {
        return view.camera;
      },
      get occlusion() {
        return view.occlusion;
      },
      get districts() {
        return view.districtScene.districts;
      },
      get character() {
        return view.actors.character;
      },
      get crowd() {
        return view.actors.crowd;
      },
      get labView() {
        return view.actors.labView;
      },
      get npcs() {
        return view.actors.npcs;
      },
      get interactions() {
        return view.actors.interactions;
      },
      get fixtureProps() {
        return view.actors.fixtureProps;
      },
      get bicycle() {
        return view.actors.bicycle;
      },
      get vehicles() {
        return view.actors.vehicles;
      },
      get entityAssets() {
        return view.actors.entityAssets;
      },
      get riding() {
        return (view.world.entities.get(1) as { riding?: number } | undefined)?.riding !== undefined;
      },
      get courierForeground() {
        return view.revealState.courierForeground;
      },
    };
  }
  getState() {
    return sceneSnapshot(this.probeTargets(), {
      weather: this.weather,
      bicycle: this.actors.bicycle,
      postFx: this.districtScene.postFx,
      courierMark: this.actors.courierMark,
      destination: this.actors.destination,
      marker: this.actors.marker,
      view: this.view,
      lighting: this.districtScene.lighting,
      accessories: this.actors.accessories,
      vehicleFeedback: this.actors.vehicleFeedback,
      contactShadows: this.actors.contactShadows,
      healthBars: this.actors.healthBars,
      actions: this.actors.actions,
      vfx: this.vfx,
      quality: this.quality,
      project: (x, y, z) => this.project(x, y, z),
    });
  }
  private syncMission(): void {
    const mission = this.world.missions;
    if (mission?.state.timeOfDay && this.districtScene.lighting?.preset !== mission.state.timeOfDay)
      this.districtScene.lighting?.set(mission.state.timeOfDay);
    // E23: the sunset fades with the story (the sim owns the target; the picture eases toward it).
    const target =
      this.districtScene.lighting && timeOfDayPresets[this.districtScene.lighting.preset].storyGloom
        ? (presentationOf(this.world).lighting?.gloom?.(this.world) ?? 1)
        : 1;
    this.gloomShown += (target - this.gloomShown) * (Math.abs(target - this.gloomShown) < 0.002 ? 1 : 0.04);
    this.districtScene.lighting?.setGloom(this.gloomShown);
  }
  /** Game reports render failures (log once, telemetry). */
  onRenderError: ((kind: string, error: unknown) => void) | null = null;
  /** One failing subsystem must never stop the whole view. A throw in the frame's update work still draws the
   * scene as it stands (the failed part keeps its last state) and is reported; a throwing draw is reported too. */
  /** Frames whose update or draw threw (never reset). l4-weapon-litter: one view threw every frame after a checkpoint restore and the
   * frame tail (NPC props, accessories, flame jets) silently stopped for the rest of the level while only the first message was logged.
   * Smoke and the real-input playtest fail on any increase (`perf().renderErrors`); repeats are logged again at 2, 60 and 3600 frames. */
  renderErrors = 0;
  lastRenderError = '';
  private renderFailure(kind: string, error: unknown): void {
    const n = ++this.renderErrors;
    this.lastRenderError = `${kind}: ${error instanceof Error ? error.message : String(error)}`;
    if (n === 2 || n === 60 || n === 3600) console.error(`Render ${kind} failed on ${n} frames (last: ${this.lastRenderError})`);
    this.onRenderError?.(kind, error);
  }
  update(alpha = 1): void {
    try {
      this.updateFrame(alpha);
    } catch (error) {
      this.renderFailure('update', error);
      if (this.warming || this.renderFrame.frozenFrame || this.contextLost) return;
      try {
        this.renderer.render(this.scene, this.camera);
      } catch (error) {
        this.renderFailure('render', error);
      }
    }
  }
  private updateFrame(alpha: number): void {
    this.vfx?.updateSpecialState();
    if (this.missionHidden && this.missionUI) this.missionUI.root.hidden = true;
    if (this.warming || (this.renderFrame.frozenFrame && !this.renderFrame.frozenUpdates)) {
      if (!this.missionHidden) this.missionUI?.update(this.camera, innerWidth, innerHeight);
      return;
    }
    if (this.contextLost) return;
    corpseLayout(this.world).beginFrame();
    for (const view of this.levelScene.list) if (view.stage === 'early') view.update?.(alpha);
    this.updateDestinationRing();
    const profileStart = this.renderer.profile ? performance.now() : 0;
    // The rig steps with the sim; render it between the last two tick poses like every other transform.
    if (this.cameraFrame.snap) this.advance(0);
    this.view.present(alpha);
    this.syncMission();
    if (this.view.inspectionPose) this.view.present(alpha);
    this.vfx?.blasts.refreshStreetCamera();
    const current = this.world.entities.get(1)?.transform;
    this.districtScene.postFx?.setCellarMask(this.cellarBlend, this.cellarBounds);
    const survivor = this.world.entities.get(1)?.survivor;
    const carPose = carTransitionPose(this.world, alpha);
    this.actors.presentCourier(alpha, carPose);
    this.revealState.updateCourierMark(alpha, carPose);
    this.actors.updateEntityViews(alpha);
    this.updateSceneryAndLights(current, survivor?.velocity);
    this.revealState.updateOcclusion(current);
    this.revealState.updateCourierForeground(current);
    this.updateOverlays();
    this.renderFrame.draw(profileStart);
  }
  /** The click-to-move ring, red while the sim refuses the move. */
  private updateDestinationRing(): void {
    if (!this.actors.destination) return;
    const blocked = this.world.controls.blockedMove,
      active = blocked && blocked.until > this.world.tick;
    const target = active ? blocked.point : null;
    this.actors.destination.visible = target != null;
    (this.actors.destination.material as MeshBasicNodeMaterial).color.set(active ? '#ff704f' : '#64ffce');
    this.actors.destination.scale.setScalar(active ? 1.4 : 1);
    // The cursor ray meets the ground at the courier's height (Game.ts setGroundHeight); the ring sits on that same ground, not at y 0.
    if (target)
      this.actors.destination.position.set(target.x, (this.world.districts?.groundHeight(target.x, target.z) ?? 0) + 0.12, target.z);
  }
  /** Flash overlay, hazards, props, destruction, power, lighting, weather and district LOD/culling. */
  private updateSceneryAndLights(current: Transform | undefined, walkVelocity: Parameters<DistrictView['updateLods']>[1]): void {
    this.vfx?.refreshFlameJet();
    const flashOpacity = String(
      Math.max(this.weather?.flash ?? 0, this.vfx?.flash ?? 0, ...this.levelScene.list.map(view => view.flash?.() ?? 0)) *
        (1 - this.cellarBlend),
    );
    if (this.flashOverlay.style.opacity !== flashOpacity) this.flashOverlay.style.opacity = flashOpacity;
    this.actors.fixtureProps?.update();
    if (this.world.hazards?.fieldFire) this.districtScene.districts?.syncFieldFire(this.world.hazards.fieldFire.cells);
    if (this.world.hazards?.vegetationFire) this.districtScene.districts?.syncVegetationFire(this.world.hazards.vegetationFire.objects);
    for (const view of this.levelScene.list) view.scenery?.();
    if (this.world.props) this.districtScene.districts?.syncProps(this.world.props.items);
    if (this.world.destruction) this.districtScene.districts?.syncDestruction(this.world.destruction);
    if ((this.world.weather?.powerRevision ?? 0) !== this.weatherPowerRevision) {
      this.weatherPowerRevision = this.world.weather!.powerRevision;
      if (this.world.districts) this.districtScene.lighting?.field.setStatic(layoutLights(this.world.districts));
      applyPowerChange(this.levelScene.list, this.districtScene.districts);
    }
    if (this.districtScene.lighting) this.districtScene.lighting.backdropHaze.value = backdropHaze(this.world);
    this.districtScene.lighting?.update(this.view);
    this.updateLights();
    if (!this.weather && this.districtScene.lighting && this.world.weather) {
      this.weather = new WeatherView(this.world, this.districtScene.lighting);
      this.scene.add(this.weather);
    }
    this.weather?.update(this.view, this.quality, this.vfxSettings.flashReduction ?? false);
    // Weather restores the authored night key each frame; a level's lighting is the final write.
    for (const view of this.levelScene.list) view.lighting?.(current, !!this.weather);
    const drivenCar = this.world.vehicles?.cars.get(this.world.vehicles.active ?? -1);
    this.districtScene.districts?.updateLods(this.view, drivenCar?.physics.body.linvel() ?? walkVelocity);
    this.districtScene.districts?.cull(this.view, this.quality);
  }
  /** Health bars and the district set pieces and doors synced after them. */
  private updateOverlays(): void {
    this.actors.healthBars?.update(
      this.camera,
      this.view.viewportHeight * this.camera.aspect,
      this.view.viewportHeight,
      this.barOccluded,
      !!this.districtScene.lighting && !!timeOfDayPresets[this.districtScene.lighting.preset].cityNight,
    );
    syncArmyBoom(this.world, this.districtScene.districts);
    if (!this.qa?.doorsFrozen) this.districtScene.districts?.updateDoors(this.doorBodies(), this.world.doors.opened.values());
    syncDistrictDoors(this.world, this.districtScene.districts);
    this.actors.wireframe?.update();
  }
  /** Compact E18 effect counters without actor/pose snapshots. */
  effectPerf() {
    return this.vfx?.snapshot() ?? null;
  }
  terrainPerf() {
    return this.districtScene.districts?.terrainState() ?? null;
  }
  lightingPerf() {
    return this.districtScene.lightingPerf();
  }
  /** E25 light field of the loaded scene (E27 transients hook in here). */
  get lightField() {
    return this.districtScene.lighting?.field ?? null;
  }
  private updateLights(): void {
    this.lightFrame.update({
      world: this.world,
      lighting: this.districtScene.lighting,
      actions: this.actors.actions,
      character: this.actors.character,
      vehicles: this.actors.vehicles,
      districts: this.districtScene.districts,
      view: this.view,
      renderer: this.renderer,
      config: () => this.config(),
    });
  }
  async prepareCharacterVariant(): Promise<void> {
    if (this.config().courier.variantFromSurvivor && this.missionHidden) return;
    const variant = this.world.entities.get(1)?.survivor?.variant;
    if (variant && this.actors.character && (await this.actors.character.readyVariant(variant)))
      await this.sceneWarmup.hidden(this.actors.character);
  }
  async ready(): Promise<void> {
    await this.warming;
    await this.prepareCharacterVariant();
    // Once a test has begun the mission, snapshots/heap checks settle the same streamed
    // residency on every load. A briefing snapshot waits only for its visible assets.
    if (this.qa?.testMode && this.world.missions?.state.phase !== 'briefing') await this.levelScene.preparation;
    await this.sceneWarmup.settle();
  }
  /** Same-district transitions reuse decoded prototypes; leaving the district retires the cache. */
  reset(nextDistricts?: string): void {
    this.panoramaWarmup?.cancel();
    this.panoramaWarmup = undefined;
    this.scenePrepared = false;
    for (const stop of this.cameraStops) stop();
    this.cameraStops = [];
    this.cameraFrame.snap = false;
    this.probes?.reset();
    const retain = !!nextDistricts && nextDistricts === this.districtScene.resourceDistricts;
    this.weatherPowerRevision = 0;
    if (this.weather) {
      this.scene.remove(this.weather);
      this.weather.dispose();
      this.weather = null;
    }
    this.playSeconds = 0;
    this.generation++;
    this.districtScene.pendingPreparation = null;
    this.levelScene.preparation = null;
    this.levelScene.prepared = null;
    this.warming = null;
    if (this.background) {
      loadGate.setPaced(true);
      loadGate.background = true;
    } else loadGate.setPaced(false);
    this.actors.disposeActorViews();
    this.districtScene.disposeDistrictViews();
    this.disposeCharacterViews();
    this.districtScene.releaseLighting(retain);
    this.actors.clearSceneMeshes();
    this.renderer.releaseLevelCaches();
  }
  private disposeCharacterViews(): void {
    this.actors.disposeCharacterViews(() => {
      this.levelScene.dispose();
      this.renderFrame.panoramaHidden.clear();
    });
  }
  async synchronizeInteractions(): Promise<void> {
    await this.actors.interactions?.synchronize();
  }
  dispose(): void {
    this.reset();
    this.districtScene.environment?.dispose();
    this.districtScene.environment = undefined;
    this.missionUI?.dispose();
    this.missionUI = null;
    window.removeEventListener('resize', this.resize);
    this.probes?.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.flashOverlay.remove();
  }
}
