import { LevelTenEndingView } from './LevelTenEndingView';
import { cureDust } from './CureDust';
import { updateCorn } from './Corn';
import { solidLargeCorpse } from '../sim/world/SolidRegistry';
import { l6Doors, l6Entries } from '../levels/L6/data';
import { MilitaryPerimeter } from './MilitaryPerimeter';
import { l3, l3AttackView } from '../levels/L3/data';
import { l2RescueView, l2Station } from '../levels/L2/data';
import { epiloguePull } from '../sim/missions/LevelTenEpilogue';
import { l10Framing, l10RoadFraming } from '../levels/L10/cameraFraming';
import { CrowdAccessories } from './characters/CrowdAccessories';
import { carTransitionPose } from './characters/carTransition';
import { CourierPresenter } from './characters/CourierPresenter';
import { WeatherView } from './WeatherView';
import { PropFixtureView } from './PropFixtureView';
import { pickBodies } from './characters/PickBodies';
import { ContactShadows } from './ContactShadows';
import { NpcView } from './npc/NpcView';
import { AssetRegistry } from '../assets/registry';
import { lookViewpoints } from '../data/lookViewpoints';
import { LookUniforms } from './LookUniforms';
import type { LookPatch } from '../data/lookPatch';
import { qualityBudgets, type QualityTier } from '../core/Quality';
import { NoToneMapping, ColorManagement } from 'three/webgpu';
import { HealthBars } from './HealthBars';
import { CrowdView } from './CrowdView';
import { MissionUI } from '../ui/MissionUI';
import { ObjectiveMarker } from './ObjectiveMarker';
import { VehicleView } from './VehicleView';
import { L2Props } from './L2Props';
import { L3Props } from './L3Props';
import { L9Props } from './L9Props';
import { L8FlamingoLandings } from './L8FlamingoLandings';
import { L8Gates } from './L8Gates';
import { L10Perimeter } from './L10Perimeter';
import { BicycleView } from './BicycleView';
import { l8BossArenas } from '../levels/L8/data/bosses';
import { combatPhotoSpots } from '../../tests/fixtures/scenarios/combat-arena';
import { ActionView } from './ActionView';
import { CharacterView } from './characters/CharacterView';
import { useSkinnedCourier } from './characters/RiderContacts';
import { corpseLayout } from './characters/CorpseLayout';
import {
  Box3,
  BoxGeometry,
  Color,
  Group,
  InstancedMesh,
  Mesh,
  MeshBasicNodeMaterial,
  PlaneGeometry,
  RingGeometry,
  Scene,
  MeshLambertNodeMaterial,
  MeshStandardMaterial,
  Shape,
  ShapeGeometry,
} from 'three/webgpu';
import type { Lifecycle } from '../core/Lifecycle';
import { lerp } from '../core/maths';
import type { SimWorld } from '../sim/world/SimWorld';
import { MeshGridMaterial } from './MeshGridMaterial';
import { PhysicsWireframe } from './PhysicsWireframe';
import { View, playerSteers } from './View';
import { Renderer } from './Renderer';
import { compileLanes, incrementalPreRender, preRender } from './PreRenderer';
import { Lighting } from './Lighting';
import { Materials } from './Materials';
import { Lookdev } from './Lookdev';
import { photoSpots } from '../../tests/fixtures/scenarios/lookdev';
import { Occlusion } from './Occlusion';
import { projectHullReveal, projectReveal, seeThrough } from './SeeThrough';
import { PostFx } from './PostFx';
import type { TimeOfDay } from '../data/timeOfDay';
import { Vector2, Vector3, Vector4 } from 'three';
import { VehicleFeedback } from './vfx/VehicleFeedback';
import { Vfx, type VfxSettings } from './vfx/Vfx';
import { LabAccidentFx } from './vfx/labAccident';
import { labAccidentTargets, anchorLookup } from './vfx/labAccidentView';
import { DistrictAssets } from '../assets/DistrictAssets';
import { Grass, windPhase } from './Grass';
import { DistrictView } from './DistrictView';
import { PaletteMaterial } from './PaletteMaterial';
import { InteractionView } from './InteractionView';
import { MountedGunView } from './MountedGunView';
import { RenderProbes, type ProbeTargets } from './RenderProbes';
import { EntityAssets } from './EntityAssets';
import { loadMeasure } from '../assets/loadTiming';
import { compileShadowMaps } from './ShadowWarmup';
import { loadGate } from '../assets/loadGate';
import { lodPolicy } from './lodPolicy';
import { layoutLights } from './WorldLights';
import { footprint, auraLight, pickupLight } from './LightField';
import { timeOfDay as timeOfDayPresets } from '../data/timeOfDay';
import { Environment } from './lighting/Environment';
import { courierForegroundWanted, courierPinWanted, bodiesOccludeCourier, megaOccludesCourier } from './courierForeground';
import { courierXray } from './characters/courierDepth';

/** Presentation composition: E01 fixture or E02 lookdev, with state flowing only from sim to view. */
export class GameView implements Lifecycle {
  // The scene root stays at identity; moving views update their own matrices.
  readonly scene = Object.assign(new Scene(), { matrixAutoUpdate: false });
  private missionUI: MissionUI | null = null;
  private marker: ObjectiveMarker | null = null;
  private cinematicId: string | null = null;
  private departureShot = false;
  private storyFraming = false;
  private megaRevealFraming = false;
  /** L5 Metro finale framing target (eased), or null while the ordinary follow camera runs. */
  private l5Focus: Vector3 | null = null;
  private readonly l5Offset = new Vector3();
  private l3AttackScale = 1;
  private courierForeground = false;
  private readonly revealSubject = new Box3();
  private readonly revealCourier = new Box3();
  private readonly revealNear: number[] = [];
  private readonly revealVehicle = new Box3();
  private readonly revealPet = new Box3();
  private companionId = -1;
  private companionSearch = 0;
  private readonly storyFocus = new Vector3();
  private readonly rideFocus = new Vector3();
  private readonly storyOffset = new Vector3();
  private cameraSnap = false;
  private cameraStops: (() => void)[] = [];
  /** Queue an explicit relocation; consume it after the simulation finishes restoring its pose and flags. */
  snapCamera(): void {
    this.cameraSnap = true;
  }
  readonly view = new View();
  readonly camera = this.view.camera;
  renderer: Renderer;
  private environment?: Environment;
  contextLost = false;
  private lostRendererDisposal: Promise<void> | null = null;
  renderedFrames = 0;
  updateCpuMs = 0;
  renderCpuMs = 0;
  private readonly meshes: Mesh[] = [];
  private vehicles: VehicleView | null = null;
  private l2Props: L2Props | null = null;
  private l3Props: L3Props | null = null;
  private l9Props: L9Props | null = null;
  private l8Landings: L8FlamingoLandings | null = null;
  private l8Gates: L8Gates | null = null;
  private l10Perimeter: L10Perimeter | null = null;
  private bicycle: BicycleView | null = null;
  private readonly courier: CourierPresenter;
  private actions: ActionView | null = null;
  private contactShadows: ContactShadows | null = null;
  private crowd: CrowdView | null = null;
  private crowdRegistry: AssetRegistry | null = null;
  private healthBars: HealthBars | null = null;
  private readonly barScene = new Scene();
  private readonly barOccluded = (target: Vector3) => this.districts?.occludesBar(this.camera, target) ?? false;
  private readonly preparedDistrictViews = new Map<SimWorld['districts'], DistrictView>();
  private pendingPreparation: { shared: NonNullable<GameView['districtResources']>; instanceCapacity?: number } | null = null;
  private preparation: Promise<void> | null = null;
  private epiloguePrepared: object | null = null;
  private endingView: LevelTenEndingView | null = null;
  private panoramaWarmup: ReturnType<typeof incrementalPreRender> | undefined;
  private panoramaStaged = false;
  private readonly panoramaHidden = new Map<import('three/webgpu').Object3D, boolean>();
  /** Pending L1 shader warm-up while the briefing is shown (see load()). */
  warming: Promise<void> | null = null;
  loadProgress?: (completed: number, total: number) => void;
  /** Speculative menu-time level load: keep the mission UI hidden until the player picks the level. */
  missionHidden = false;
  /** Menu-time (speculative) load: pace heavy steps one per frame and yield to player input. */
  background = false;
  private scenePrepared = false;
  private frozenFrame: HTMLCanvasElement | null = null;
  private frozenUpdates = false;
  /** Show a still copy of the current frame (e.g. the title backdrop) over the canvas while a level
   * loads and warms up behind the menus/briefing; drawing is suspended until unfreeze(). */
  freeze(keepUpdates = false): void {
    if (this.frozenFrame) return;
    this.frozenUpdates = keepUpdates;
    const source = this.renderer.domElement,
      copy = document.createElement('canvas');
    copy.width = source.width;
    copy.height = source.height;
    copy.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none';
    try {
      this.update(1);
      copy.getContext('2d')?.drawImage(source, 0, 0);
    } catch {
      /* best effort */
    }
    source.after(copy);
    this.frozenFrame = copy;
  }
  unfreeze(): void {
    this.frozenFrame?.remove();
    this.frozenFrame = null;
    this.frozenUpdates = false;
    if (!this.warming) this.update(1);
  }
  get frozen(): boolean {
    return this.frozenFrame !== null;
  }
  private loadingPresentedAt = -Infinity;
  /** Keep the compositor presenting during every handover's opaque loading card.
   * A cheap canvas submission avoids Chrome's no-draw RAF pacing (~100 ms),
   * including handovers that do not use a frozen copy of the outgoing picture. */
  presentLoading(): void {
    if (this.background) return;
    const now = performance.now();
    if (now - this.loadingPresentedAt < 1000 / 60) return;
    this.loadingPresentedAt = now;
    const target = this.renderer.getRenderTarget();
    try {
      this.renderer.setRenderTarget(null);
      this.renderer.clear();
    } finally {
      this.renderer.setRenderTarget(target);
    }
  }
  private generation = 0;
  private npcs: NpcView | null = null;
  /** Scene Lab drives the same authored metro leaf as the L5 mission clock. */
  metroShutter(closed: number): void {
    this.districts?.updateMetroShutter(closed);
  }
  get propUploads(): number {
    return this.fixtureProps?.uploads ?? this.districts?.propUploads ?? 0;
  }
  private fixtureProps: PropFixtureView | null = null;
  private interactions: InteractionView | null = null;
  private entityAssets: EntityAssets | null = null;
  private mountedGunView: MountedGunView | null = null;
  weather: WeatherView | null = null;
  vfx: Vfx | null = null;
  private labAccident: LabAccidentFx | null = null;
  private labWindows: ReturnType<typeof labAccidentTargets> | null = null;
  private vehicleFeedback: VehicleFeedback | null = null;
  private readonly vfxSettings: VfxSettings = {};
  private destination: Mesh | null = null;
  /** Subtle courier locator, depth-tested against bodies and props and drawn above ground decals. */
  private courierMark: Group | null = null;
  private militaryPerimeter: MilitaryPerimeter | null = null;
  private cube: Mesh | null = null;
  private character: CharacterView | null = null;
  private wireframe: PhysicsWireframe | null = null;
  readonly look = new LookUniforms();
  private lighting: Lighting | null = null;
  private gloomShown = 1;
  private materials: Materials | null = null;
  private districtResources: {
    lighting: Lighting;
    materials: Materials;
    registry: DistrictAssets;
    phase: ReturnType<typeof windPhase>;
    grassMaterial: ReturnType<typeof Grass.material>;
  } | null = null;
  private resourceDistricts = '';
  private districts: DistrictView | null = null;
  private labView: Lookdev | null = null;
  private postFx: PostFx | null = null;
  private readonly cellarBounds = new Vector4();
  private cellarBlend = 0;
  private retiredPostFx: ReturnType<PostFx['diagnostics']> | null = null;
  private dofEnabled = false;
  private readonly occlusion = new Occlusion();
  private readonly playerPosition = new Vector3();
  private readonly flameOrigin = new Vector3();
  /** L10 rifle torch: world lens position and drawn barrel heading, filled by ActionView.rifleTorchBeam each frame. */
  private readonly torchLens = new Vector3();
  private readonly torchAim = new Vector2();
  private readonly projection = new Vector3();
  private weatherPowerRevision = 0;
  /** QA builds only (__QA_HOOKS__): Scene Lab / e2e render probes. */
  private readonly probes = __QA_HOOKS__ ? new RenderProbes(this.probeTargets()) : null;
  weatherMask(asset: string | null): void {
    if (this.probes) this.probes.weatherAsset = asset;
  }
  private readonly flashOverlay = document.createElement('div');
  /** E19 ending: black fade after the shutter slam, and the rolled-down bay shutter. */
  private shutter: Group | null = null;
  private shutterClosedAt: number | null = null;
  constructor(
    private readonly world: SimWorld,
    private readonly params: URLSearchParams,
    private quality: QualityTier = 'high',
  ) {
    this.renderer = new Renderer(params);
    this.courier = new CourierPresenter(world);
    this.scene.background = new Color('#293447');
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
    const dpr = Number(__QA_HOOKS__ ? (this.params.get('dpr') ?? devicePixelRatio) : devicePixelRatio);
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
    if (changed) this.epiloguePrepared = null;
    if (changed && this.postFx) {
      const enabled = this.postFx.bloomEnabled.value;
      this.postFx.dispose();
      this.retiredPostFx = this.postFx.diagnostics();
      this.postFx = new PostFx(
        this.renderer,
        this.scene,
        this.camera,
        tier,
        this.look,
        this.world.scenario === 'L4' || this.world.scenario === 'L5',
      );
      this.postFx.bloomEnabled.value = enabled;
      this.postFx.setDof(this.dofEnabled);
      this.postFx.applyLook();
    }
    this.lighting?.setQuality(tier);
    this.districts?.setQuality(tier);
    this.vfx?.set({ quality: tier });
    this.crowd?.setQuality(tier);
    this.npcs?.setQuality(tier);
  }
  /** Three's WebGL fallback reports loss but does not rebuild its backend on restore.
   * Recreate renderer GPU state on the same canvas so touch/pointer listeners survive. */
  retireLostRenderer(): void {
    this.lostRendererDisposal = this.renderer.dispose().catch(error => console.warn('Lost renderer disposal failed', error));
  }
  async restoreContext(): Promise<void> {
    const canvas = this.renderer.domElement;
    this.reset();
    this.environment?.dispose();
    this.environment = undefined;
    await this.lostRendererDisposal;
    this.lostRendererDisposal = null;
    this.renderer = new Renderer(this.params, canvas);
    await this.renderer.init();
    this.resize();
    await this.load();
    this.contextLost = false;
    this.update(1);
  }
  async load(): Promise<void> {
    // The crossing survey views span hundreds of metres, including portrait framing.
    this.camera.far = this.world.districts?.districts.some(d => !!d.layout.terrainChunks?.length) ? 1600 : 600;
    this.camera.updateProjectionMatrix();
    const districts = this.world.districts?.composition.districts
      .map(d => `${d.id}:${d.origin.join(',')}`)
      .sort()
      .join('|');
    const districtKey = districts ? `${districts}|departure:${this.world.scenario === 'L7'}` : undefined;
    this.reset(districtKey);
    this.resourceDistricts = districtKey ?? '';
    this.cellarBounds.set(0, 0, 0, 0);
    if (this.world.scenario === 'L4' || this.world.scenario === 'L5')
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
    // A live L7 handover keeps its frame budget while assets and batches assemble.
    // A cold menu load has no live scene to update: use the foreground policy.
    const cooperative = this.world.scenario === 'L8' && this.frozenUpdates;
    if (cooperative) loadGate.setPaced(true);
    const player = this.world.entities.get(1);
    this.view.framing = this.world.scenario === 'L10' ? this.l10Framing() : null;
    this.view.reset(player?.transform ?? { x: 0, z: 0 }, true);
    for (const type of ['checkpoint.restored', 'player.respawned'] as const)
      this.cameraStops.push(this.world.events.on(type, () => this.snapCamera()));
    let actors: Promise<unknown> | null = null;
    if (this.world.districts) {
      ({ actors } = await this.loadDistrictScene(player));
    } else if (this.world.player) {
      this.renderer.shadowMap.enabled = true;
      this.lighting = new Lighting(
        this.scene,
        this.look,
        this.renderer,
        (this.environment ??= new Environment(this.renderer)),
        this.world.scenario === 'L7',
      );
      this.materials = new Materials(this.lighting, this.renderer);
      const ground = new Mesh(
        new PlaneGeometry(this.world.combat?.definition.ground.width ?? 100, this.world.combat?.definition.ground.depth ?? 100),
        this.materials.get('sidewalk'),
      );
      ground.rotation.x = -Math.PI / 2;
      ground.receiveShadow = true;
      this.meshes.push(ground);
      this.scene.add(ground);
      if (__QA_HOOKS__ && this.world.scenario === 'horde-readability') {
        this.labView = new Lookdev(this.materials, this.occlusion, false);
        this.scene.add(this.labView);
      }
      // Isolated survivor labs use the production composite too: courier scene
      // alpha carries grade protection and must be consumed before presentation.
      this.postFx = new PostFx(this.renderer, this.scene, this.camera, this.quality, this.look);
      this.character = new CharacterView();
      await this.character.init(
        this.materials,
        Boolean(this.world.combat),
        this.quality === 'low',
        'survivor',
        false,
        false,
        this.world.scenario === 'survivor' ? player?.survivor?.variant : undefined,
      );
      this.scene.add(this.character);
    } else if (__QA_HOOKS__ && this.world.scenario === 'lookdev') {
      this.renderer.shadowMap.enabled = true;
      this.lighting = new Lighting(this.scene, this.look, this.renderer, (this.environment ??= new Environment(this.renderer)));
      this.materials = new Materials(this.lighting, this.renderer);
      this.labView = new Lookdev(this.materials, this.occlusion);
      this.scene.add(this.labView);
      this.postFx = new PostFx(this.renderer, this.scene, this.camera, this.quality, this.look);
    } else {
      const ground = new Mesh(new PlaneGeometry(100, 100), new MeshGridMaterial());
      ground.rotation.x = -Math.PI / 2;
      this.cube = new Mesh(new BoxGeometry(1, 1, 1), new MeshBasicNodeMaterial({ color: '#ed935c' }));
      this.meshes.push(ground, this.cube);
      this.scene.add(...this.meshes);
    }
    if (this.character) {
      this.contactShadows = new ContactShadows(this.world);
      this.scene.add(this.contactShadows);
    }
    if (this.world.missions?.state.l4) {
      this.militaryPerimeter = new MilitaryPerimeter(this.world);
      this.scene.add(this.militaryPerimeter);
    }
    if (player) {
      // Hollow, paired chevrons read as a small game-world pin. They sit just
      // above the courier and render over bodies, but only while a body volume
      // crosses the camera view to her. Scale with camera distance to hold a
      // steady screen size across zooms.
      const chevron = new Shape();
      chevron.moveTo(-0.5, 0.34);
      chevron.lineTo(-0.35, 0.5);
      chevron.lineTo(0, 0.15);
      chevron.lineTo(0.35, 0.5);
      chevron.lineTo(0.5, 0.34);
      chevron.lineTo(0, -0.16);
      chevron.closePath();
      // The silhouette stays light and narrow; the backing gives it separation
      // from bright hair, lamps and pale clothing without a filled badge.
      const geometry = new ShapeGeometry(chevron);
      this.courierMark = new Group();
      this.courierMark.name = 'courier-occlusion-pin';
      const backing = new Mesh(geometry, new MeshBasicNodeMaterial({ color: '#173b38', depthWrite: false, depthTest: false }));
      backing.scale.setScalar(1.28);
      backing.renderOrder = 1001;
      this.courierMark.add(backing);
      const face = new Mesh(geometry, new MeshBasicNodeMaterial({ color: '#58d6bd', depthWrite: false, depthTest: false }));
      face.scale.setScalar(0.88);
      face.renderOrder = 1002;
      this.courierMark.add(face);
      this.courierMark.visible = false;
      this.scene.add(this.courierMark);
      const material = new MeshBasicNodeMaterial({ color: '#64ffce', depthWrite: false, depthTest: false });
      material.name = 'keep_moveMarker';
      this.destination = new Mesh(new RingGeometry(0.22, 0.32, 32), material);
      this.destination.renderOrder = 10;
      this.destination.rotation.x = -Math.PI / 2;
      this.destination.visible = false;
      this.meshes.push(this.destination);
      this.scene.add(this.destination);
    }
    let t = performance.now();
    await (actors ?? this.startActors(Promise.resolve()));
    if (this.npcs) this.scene.add(this.npcs);
    if (this.entityAssets) this.scene.add(this.entityAssets);
    if (this.actions) {
      this.actions.update();
      this.scene.add(this.actions);
    }
    if (this.world.missions) {
      this.marker = new ObjectiveMarker(this.world);
      this.scene.add(
        this.marker,
      ); /* Q-302 (PO 10-31): L5 survivors are found by their sounds; the search spots keep their trigger but draw no ring. */
    }
    if (this.crowd) this.scene.add(this.crowd);
    if (this.vehicles) this.scene.add(this.vehicles);
    if (this.bicycle) this.scene.add(this.bicycle);
    if (this.world.scenario === 'L2' && this.materials) {
      this.l2Props = new L2Props(this.world, this.materials);
      this.scene.add(this.l2Props);
    }
    if (this.world.scenario === 'L3' && this.materials) {
      this.l3Props = new L3Props(this.world, this.materials);
      await this.l3Props.load();
      this.scene.add(this.l3Props);
    }
    if (this.world.scenario === 'L8' && this.materials) {
      this.l8Landings = new L8FlamingoLandings(this.world);
      this.scene.add(this.l8Landings);
      this.l8Gates = new L8Gates(this.world, this.materials);
      this.scene.add(this.l8Gates);
    }
    if (this.world.scenario === 'L10' && this.materials) {
      this.l10Perimeter = new L10Perimeter(this.world, this.materials);
      this.scene.add(this.l10Perimeter);
    }
    if (this.world.scenario === 'L9' && this.materials) {
      this.l9Props = new L9Props(this.world, this.materials);
      await this.l9Props.load();
      this.scene.add(this.l9Props);
    }
    t = loadMeasure('view:actors', t);
    if (this.world.combat && this.materials) this.createVfx(this.materials);
    if (this.world.scenario === 'drive-course') this.postFx = new PostFx(this.renderer, this.scene, this.camera, this.quality, this.look);
    if (__QA_HOOKS__ && this.params.get('debug') === 'physics') {
      this.wireframe = new PhysicsWireframe(this.world.physics);
      this.scene.add(this.wireframe.lines);
    }
    this.lighting?.applyLook();
    this.materials?.applyLook();
    this.postFx?.applyLook();
    this.districts?.applyLook();
    this.lighting?.setQuality(this.quality);
    this.districts?.setQuality(this.quality);
    this.crowd?.setQuality(this.quality);
    // The shutter first appears at level completion; include its hidden surface
    // in the same loading warm-up as the rest of the story scene.
    this.updateEnding();
    // Warm the level's actual surface graph, including haze/ash/rain, rather
    // than clear weather. A daylight fire adds the field bit to that graph;
    // compiling field-only here left L3's haze + field shaders cold at fallback.
    if (!this.weather && this.lighting && this.world.weather) {
      this.weather = new WeatherView(this.world, this.lighting);
      this.scene.add(this.weather);
      this.weather.update(this.view, this.quality, this.vfxSettings.flashReduction ?? false);
    }
    // Native soft-particle depth samplers must compile with the actual MSAA target
    // bound. The first update below warms those programs in their render context.
    this.districts?.updateLods(this.view);
    this.crowd?.update(this.view);
    // Resolve the authored interaction radius before warming its buffers.
    // The first gameplay sync must not replace the torus that was just warmed.
    this.marker?.update();
    // Instantiate resident companions/escorts before warming. The companion
    // owns courier-depth materials that differ from its asset prototype, and
    // the first update can also request an escort model.
    this.npcs?.update(this.camera);
    await Promise.all([this.crowd?.ready(), this.npcs?.ready(), this.districts?.ready()]);
    // L10's staged crowd plan otherwise starts five seconds into play. Each
    // newly streamed corpse page builds a WebGPU material graph on the main
    // thread during the opening fight. Prepare the same plan before the full
    // loading draw, which warms its living and corpse pages together.
    if (this.world.scenario === 'L10') {
      this.crowd?.startStreaming();
      await this.crowd?.ready();
    }
    this.npcs?.update(this.camera);
    // The resident mounted gun used to load only in update()/screenshotReady(),
    // after the full warm-up. Its white vertex-colour mesh then linked on first
    // camera entry (especially low WebGL). Include it in the same loading pass.
    await this.syncMountedGun();
    this.mountedGunView?.update();
    // One loading scope owns every prewarm restoration: each runs once (a failed acquisition releases the earlier ones,
    // warm-up setup errors and the foreground tail go through the same call).
    const prewarmed: {
      occupants?: () => void;
      crash?: () => void;
      corgi?: () => void;
      held?: () => void;
      medkits?: () => void;
      gates?: () => void;
      vehicleDebris?: () => void;
      debris?: () => void;
    } = {};
    const restorePrewarmed = (): void => {
      const { gates, occupants, crash, corgi, held, medkits, vehicleDebris, debris } = prewarmed;
      for (const key of Object.keys(prewarmed) as (keyof typeof prewarmed)[]) delete prewarmed[key];
      gates?.();
      occupants?.();
      crash?.();
      corgi?.();
      held?.();
      medkits?.();
      vehicleDebris?.();
      debris?.();
    };
    let corgiPrewarmed = false;
    try {
      await this.entityAssets?.prewarmVehicles();
      prewarmed.occupants = await this.vehicles?.prewarmOccupants();
      prewarmed.crash = await this.vehicles?.prewarmCrash();
      // Put the rigid prototype in front of the loading camera, clear of the
      // boarding vehicle/ground that would otherwise hide its first fragments.
      const corgiFocus = this.camera.getWorldDirection(new Vector3()).multiplyScalar(12).add(this.camera.position);
      prewarmed.vehicleDebris = this.vehicles?.prewarmDebris(corgiFocus);
      if (this.world.destruction) prewarmed.debris = this.interactions?.prewarmDebris(corgiFocus);
      if (this.world.destruction && this.world.scenario === 'L10') await this.districts?.prewarmDestruction(this.world.destruction);
      prewarmed.corgi = this.npcs?.prewarmCorgi(corgiFocus);
      corgiPrewarmed = !!prewarmed.corgi;
      // Issued and racked weapons the courier is not holding yet: their held (courier-fill) materials.
      prewarmed.held = this.actions?.prewarmHeld(this.camera.getWorldDirection(new Vector3()).multiplyScalar(10).add(this.camera.position));
      prewarmed.medkits =
        this.world.scenario === 'L5' || this.world.scenario === 'L10' ? await this.interactions?.prewarmMedkits(corgiFocus) : undefined;
      prewarmed.gates = this.world.scenario === 'L6' ? await this.interactions?.prewarmServiceGates() : undefined;
    } catch (error) {
      restorePrewarmed();
      throw error;
    }
    if (this.world.scenario === 'L6') this.districts?.metroPower(true, false);
    t = loadMeasure('view:lod-ready', t);
    const warm = async (): Promise<void> => {
      try {
        await this.warmUp(cooperative, restorePrewarmed, corgiPrewarmed);
      } finally {
        restorePrewarmed();
      }
    };
    const finish = (): void => {
      loadMeasure('view:warm-up', t);
      this.scenePrepared = true;
      // Camera/paused-step LOD requests can precede the deferred five-second
      // stream. Prepare their GPU buffers before any replacement becomes visible.
      for (const view of this.preparedDistrictViews.values()) view.warmHero = batch => this.warmHidden(batch);
      if (this.probes) this.probes.idPass = this.params.get('idpass') === '1';
      this.update(1);
      this.missionUI?.prepare();
      // L3/L5 high can request street LOD1 before deferred preparation starts.
      // Pace those batches from the first playable frame too: the station approach
      // otherwise runs an unsliced static batch just before the five-second gate.
      if ((this.world.scenario === 'L3' || this.world.scenario === 'L5') && this.quality === 'high') loadGate.setPaced(true);
      this.startPreparation();
    };
    // Combat scenes can reveal pooled blast materials long after loading (including
    // delayed secondary blasts). Warm their HDR/MSAA draws before accepting input.
    // E20/E21: L2 and L3 run the same crowd and outbreak look, so they use the same full shader warm-up.
    // L10 also reveals hidden movement/mission meshes on approach. Compile their
    // graphs behind the loading card, rather than linking cold WebGL programs in play.
    const fullWarmUp =
      !!this.vfx ||
      this.world.scenario === 'L1' ||
      this.world.scenario === 'L2' ||
      this.world.scenario === 'L3' ||
      this.world.scenario === 'L4' ||
      this.world.scenario === 'L5' ||
      this.world.scenario === 'L6' ||
      this.world.scenario === 'L7' ||
      this.world.scenario === 'L10' ||
      !!this.world.missions?.l9;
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
      else await (this.postFx ? this.postFx.compile() : this.renderer.compileAsync(this.scene, this.camera));
      // The horizon's rocks enter the view well after departure. Warm every coarse
      // material in the gameplay HDR context before control, rather than linking
      // a cold WebGL sidewalk shader synchronously at the first crossing seam.
      const horizon = this.districts?.horizonForWarmup();
      if (horizon) await this.warmHidden(horizon);
    } finally {
      restorePrewarmed();
    }
    finish();
  }
  /** Actor views are independent of each other and of the districts: create them and start their
   * loads concurrently (one network wave, not six); load() adds them in the established scene order. */
  private accessories: CrowdAccessories | null = null;
  /** The manned minigun is drawn by its own animated view (created when a level installs the gun); returns its load. */
  private syncMountedGun(): Promise<void> | undefined {
    const gun = this.world.mountedGun;
    // The finale gun follows the existing predictive chunk ring; R1 does not fetch an R7 weapon mesh.
    if (!gun || (this.world.chunks && !this.world.chunks.resident(gun.placement.x, gun.placement.z))) {
      if (this.mountedGunView) {
        this.mountedGunView.dispose();
        this.mountedGunView = null;
      }
      return undefined;
    }
    if (!this.mountedGunView && this.materials) {
      this.mountedGunView = new MountedGunView(this.world, this.quality === 'low', this.materials, this.renderer, model =>
        this.warmHidden(model),
      );
      this.scene.add(this.mountedGunView);
    }
    this.mountedGunView?.update();
    return this.mountedGunView?.ready();
  }
  /** District levels: shared lighting/materials/assets, the district views (with L1 decay variants), the courier and
   * the actor loads, which start concurrently; the caller awaits the actors later, in the established scene order. */
  private async loadDistrictScene(player: ReturnType<SimWorld['entities']['get']>): Promise<{ actors: Promise<unknown> }> {
    this.renderer.shadowMap.enabled = true;
    if (!this.districtResources) {
      const lighting = new Lighting(
          this.scene,
          this.look,
          this.renderer,
          (this.environment ??= new Environment(this.renderer)),
          this.world.scenario === 'L7',
        ),
        materials = new Materials(lighting, this.renderer),
        registry = new DistrictAssets(materials, this.renderer),
        phase = materials.wind;
      this.districtResources = { lighting, materials, registry, phase, grassMaterial: Grass.material(materials, phase) };
    }
    const shared = this.districtResources;
    this.lighting = shared.lighting;
    this.materials = shared.materials;
    this.scene.add(
      this.lighting.sun,
      this.lighting.sun.target,
      this.lighting.hemisphere,
      this.lighting.spot,
      this.lighting.spot.target,
      this.lighting.practicalEffects,
    );
    this.lighting.set(this.world.districts!.composition.timeOfDay);
    this.lighting.lamps.state = this.world.lightPower;
    this.lighting.lamps.update();
    // L1 and L2 share D-GROVE (E20), L3 plays the same outbreak town style on D-CORRIDOR (E21): the same instancing
    // path, spawn focus and close-view warm-up.
    const grove =
      this.world.scenario === 'L1' ||
      this.world.scenario === 'L2' ||
      this.world.scenario === 'L3' ||
      this.world.scenario === 'L4' ||
      this.world.scenario === 'L5' ||
      this.world.scenario === 'L6' ||
      this.world.scenario === 'L7';
    const instanceCapacity = grove ? this.renderer.attributeInstanceCapacity() : undefined;
    const t = performance.now();
    this.districts = new DistrictView(
      this.world.districts!,
      this.materials,
      shared.registry,
      shared.phase,
      shared.grassMaterial,
      this.quality === 'low',
      instanceCapacity,
    );
    this.character = new CharacterView();
    // L1 objective transitions swap to prepared decay variants without a hitch (M1-22): they load
    // with the level (sharing its prototypes) and are warmed below; their LOD0 streams later.
    const variants =
      this.world.scenario === 'L1'
        ? [...this.world.preparedDistricts.values()]
            .filter(prepared => prepared !== this.world.districts!)
            .map(
              prepared =>
                new DistrictView(
                  prepared,
                  this.materials!,
                  shared.registry,
                  shared.phase,
                  shared.grassMaterial,
                  this.quality === 'low',
                  instanceCapacity,
                ),
            )
        : [];
    // E19: Level 1 is played as the courier (white cap, orange tee, teal bag); same rig/animations.
    const character = this.character.init(
      this.materials,
      Boolean(this.world.combat),
      this.quality === 'low',
      ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8', 'L9', 'L10'].includes(this.world.districts!.composition.id) ||
        this.world.districts!.composition.scene?.courier
        ? 'courier'
        : 'survivor',
      useSkinnedCourier(this.params),
      this.world.missions?.state?.id === 'L10',
      this.world.scenario === 'L1' ? (this.missionHidden ? null : player?.survivor?.variant) : undefined,
      this.world.scenario === 'L6',
    );
    // Actor models download and bake while the district loads (they do not depend on it).
    const actors = this.startActors(character);
    actors.catch(() => {}); // a district failure must not leave it unhandled
    const initialFocus =
      grove || this.world.districts!.districts.some(d => !!d.layout.terrainChunks?.length) ? this.view.cameraTarget : undefined;
    const heroAtSpawn = this.quality === 'high' && this.renderer.selectedBackend === 'webgl';
    await Promise.all([
      this.districts.load(1, initialFocus, heroAtSpawn),
      character,
      ...variants.map(variant => variant.load(1, initialFocus, heroAtSpawn)),
    ]);
    if (this.districts.terrainState()) {
      this.districts.warmHero = batch => this.warmHidden(batch);
      this.districts.swapSlot = () => this.swapSlot();
    }
    loadMeasure('view:districts+character', t);
    if (grove) {
      this.preparedDistrictViews.set(this.world.districts!, this.districts);
      for (const variant of variants) {
        variant.visible = false;
        this.preparedDistrictViews.set(variant.world, variant);
        this.scene.add(variant);
      }
      // WebGL warms the spawn's close-view LOD0 before play (ANGLE specializes first draws).
      // The rest of the route and its unused LOD1 tier stream after the mission begins.
      if (this.world.scenario === 'L6' || this.quality === 'low') {
        // Phone node builds exceed the frame budget even when compiled asynchronously.
        // Keep its smaller LODs resident and warm them while loading, like the L6 route.
        const route = performance.now();
        await Promise.all(
          [this.districts, ...variants].map(view =>
            view.prepare(this.view.cameraTarget, () => false, this.world.scenario === 'L7' ? 16 : Infinity),
          ),
        );
        loadMeasure('view:route-lods', route);
      } else {
        if (this.quality === 'high' && this.renderer.selectedBackend === 'webgl') {
          const p = performance.now();
          await Promise.all(
            [this.districts, ...variants].map(view => view.prepare(this.view.cameraTarget, () => false, lodPolicy.lod1From)),
          );
          loadMeasure('view:hero-lod0', p);
        }
        this.pendingPreparation = { shared, instanceCapacity };
      }
    }
    this.scene.add(this.districts);
    this.lighting.field.setStatic(layoutLights(this.world.districts!));
    this.lighting.practicalEffects.install(this.world.districts!);
    this.postFx = new PostFx(
      this.renderer,
      this.scene,
      this.camera,
      this.quality,
      this.look,
      this.world.scenario === 'L4' || this.world.scenario === 'L5',
    );
    this.dofEnabled = this.world.districts!.composition.id === 'L1';
    this.postFx.setDof(this.dofEnabled);
    this.scene.add(this.character);
    return { actors };
  }
  /** Combat scenes: vehicle feedback, the effect system with its presentation hooks and the L1 lab accident. */
  private createVfx(materials: Materials): void {
    this.vehicleFeedback = new VehicleFeedback(materials);
    this.scene.add(this.vehicleFeedback);
    this.vfx = new Vfx(this.world, {
      muzzle: (id, direction) => {
        const e = this.world.entities.get(id);
        if (id === 1 && this.world.mountedGun?.mounted) return this.mountedGunView?.muzzle(direction) ?? this.world.mountedGun.muzzle();
        if (id === 1 && e?.survivor && this.character && this.actions) {
          // Events precede the survivor action state; evaluate gait at this tick, then aim.
          this.character.position.set(e.transform.x, e.transform.y - 0.7, e.transform.z);
          this.character.update(e.survivor, this.world.tick, 1);
          this.actions.aimGun(direction);
          this.actions.update();
          return this.actions.muzzle(new Vector3());
        }
        if (e?.civilian && this.npcs) {
          if (e.civilian.ally?.weapon === 'hmg') {
            const mounted = this.districts?.aimMachineGun(e.transform, direction);
            if (mounted) {
              this.npcs.aimGun(id, direction);
              return mounted;
            }
          }
          return this.npcs.shotMuzzle(id, direction);
        }
        return null; // Vehicle weapons carry their own authored event origin.
      },
      drawnMuzzle: id => (id === 1 ? (this.actions?.muzzle(this.flameOrigin) ?? null) : null),
      spout: id => this.npcs?.spout(id) ?? null,
      flash: (id, strength) => {
        this.crowd?.flash(id, strength);
      },
      detach: (id, limb) => this.crowd?.detach(id, limb),
      blood: coverage => {
        this.character?.setBlood(coverage);
        this.actions?.setBlood(coverage);
      },
      vehicle: (event, enabled) => {
        if (this.world.vehicles?.cars.has(event.id)) this.vehicles?.feedback(event, enabled);
        else this.vehicleFeedback?.update(event, enabled);
      },
      vehicleBloodEnabled: enabled => {
        this.vehicles?.setBloodEnabled(enabled);
        this.vehicleFeedback?.setBloodEnabled(enabled);
      },
      clearGore: () => {
        this.crowd?.clearGore();
      },
      shake: strength => this.view.shake(strength),
      camera: () => this.camera,
      roll: strength => this.view.roll(strength),
      focus: () => this.view.focus,
      light: (x, z, hex, intensity, radius, ttl, flicker) =>
        this.lightField?.addTransient({ x, z }, hex, intensity, radius, ttl, flicker) ?? null,
      field: this.lightField ?? undefined,
      ambient: this.lighting?.intensity,
      sunDirection: () => this.lighting!.direction.value,
    });
    this.vfx.set({ ...this.vfxSettings, quality: this.quality });
    this.scene.add(this.vfx);
    if (this.world.scenario === 'L1') {
      const targets = labAccidentTargets(
        this.scene,
        s => this.view.shake(s),
        (x, z, w) => this.view.pull(x, z, w),
      );
      this.labWindows = targets;
      this.labAccident = new LabAccidentFx(this.world, this.vfx, targets, anchorLookup(this.world));
      this.labAccident.flashReduction = !!this.vfxSettings.flashReduction;
      this.labAccident.facing = this.camera.quaternion;
      this.labAccident.column.camera = this.camera;
      this.scene.add(this.labAccident.column);
    }
    this.crowd?.setGoreEnabled(this.vfx.snapshot().enabled && this.vfx.snapshot().gore === 'Full');
    this.courier.capture(this.world.entities.get(1)?.survivor);
  }
  /** Compile every hidden variant of the loaded scene (infected/LOD/VFX/decay, both reveal graphs, the fire branch, the
   * L10 shadow sources) in its real HDR/MSAA pass behind the loading card, then restore the prewarmed objects. */
  private async warmUp(cooperative: boolean, restorePrewarmed: () => void, corgiPrewarmed: boolean): Promise<void> {
    await loadGate.foreground(); // node builds cannot be sliced: never during the menus
    this.lighting?.update(this.view);
    // Compile against the gameplay light list. In particular W6 low disables
    // its city-wide moon pass here; warming with that sun still visible left
    // hidden blast pools cold until the first rocket.
    this.updateLights();
    // PO 10-20 #62: the worn headlamp (and its emissive lens) first draws at the shelter pickup. Compile it here.
    if (this.world.scenario === 'L6') this.character?.showHeadlamp(true);
    // Include hidden infected/LOD/VFX/decay variants, and warm their actual HDR/MSAA pass.
    const focus = this.camera.getWorldDirection(new Vector3()).multiplyScalar(20).add(this.camera.position);
    const unwarm = this.labWindows?.prewarmWindows();
    const restore = this.vfx?.prewarm(focus.x, focus.z);
    this.labAccident?.prewarm();
    const renderWarm = (): void => {
      // Reserved inactive maps can already exist from the loading preview. Warm
      // every caster in both maps, rather than waiting for the first hero lamp.
      if (this.lighting) {
        this.lighting.sun.shadow.needsUpdate = true;
        this.lighting.spot.shadow.needsUpdate = true;
      }
      if (this.postFx) this.postFx.render();
      else this.renderer.render(this.scene, this.camera);
    };
    // L10's larger graph needs more independent native links in flight. The
    // opaque card still runs every ordinary, instanced and solo warm-up draw.
    const foregroundLanes = this.world.scenario === 'L10' ? (this.renderer.selectedBackend === 'webgpu' ? 24 : 12) : compileLanes;
    const prepareVariant = () =>
      preRender(
        this.renderer,
        this.scene,
        this.camera,
        renderWarm,
        async partitions => {
          if (this.postFx) await this.postFx.compile(partitions);
          else
            await Promise.all(
              partitions.map(apply => {
                apply();
                return this.renderer.compileAsync(this.scene, this.camera);
              }),
            );
          if (!this.background && !cooperative) await compileShadowMaps(this.renderer, this.scene, this.postFx ? 2 : 1);
        },
        this.background ? () => loadGate.wait() : () => new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0))),
        this.loadProgress,
        this.background,
        this.world.scenario === 'L3' || this.world.scenario === 'L6' || this.world.scenario === 'L8',
        cooperative,
        foregroundLanes,
        this.world.scenario === 'L7',
      );
    const prepare = async (): Promise<void> => {
      // L4's moving set pieces reveal the courier during combat. Warm both
      // graphs against every loading light/weather variant, before LOD swaps.
      if (this.vehicles || this.entityAssets?.hasVehicles || (this.world.scenario === 'L4' && this.entityAssets)) {
        for (const enabled of [false, true]) {
          const restoreReveal =
            this.world.scenario === 'L4' || this.entityAssets?.hasVehicles ? this.entityAssets?.prewarmReveal(focus, enabled) : undefined;
          const restoreVehicles = this.vehicles?.prewarmReveal(enabled);
          try {
            await prepareVariant();
          } finally {
            restoreVehicles?.();
            restoreReveal?.();
          }
        }
      } else await prepareVariant();
    };
    try {
      // Execute the shared shader's fire branch and its HDR field pass while
      // loading. The final full-size draw also executes the daylight branch.
      if (this.lighting && this.lighting.field.strength.value === 0) {
        const field = this.lighting.field,
          pulse = field.addTransient({ x: focus.x, z: focus.z }, 'light_fire', 0, 1, Infinity);
        try {
          this.lighting.applyLook();
          field.update(focus.x, focus.z, this.world.tick / 60);
          field.render(this.renderer);
          await prepare();
        } finally {
          pulse.remove();
          this.lighting.applyLook();
        }
      } else await prepare();
      // The temporary fire pulse above has now been removed. Execute the
      // daylight graph too, while the rigid prototype still covers pixels;
      // removing it first leaves a hiding corgi cold until its arrival.
      if (corgiPrewarmed) {
        if (this.postFx) this.postFx.render();
        else this.renderer.render(this.scene, this.camera);
        await this.renderer.finishWarmUp();
      }
    } finally {
      restore?.();
      unwarm?.();
      restorePrewarmed();
      if (this.world.scenario === 'L6') this.character?.showHeadlamp(!!this.world.missions?.state.l6?.flashlight);
    }
    if (this.healthBars) await preRender(this.renderer, this.barScene, this.camera, () => this.renderBars());
  }
  private startActors(character: Promise<unknown>): Promise<unknown> {
    // L4 draws these same skinned people healthy and infected. Parse each exact
    // model/LOD once; both views get independent rig clones and share its atlas.
    const registry =
      this.world.scenario === 'L4'
        ? (this.crowdRegistry ??= new AssetRegistry(() => {}, {
            materials: this.materials!,
            textureSize: this.quality === 'low' ? 512 : 1024,
          }))
        : undefined;
    this.accessories = new CrowdAccessories(this.materials!);
    this.scene.add(this.accessories);
    // L7 begins its mission before loading actors. Its initial batches still
    // belong to the full scene warm-up below, rather than the serialized
    // gameplay streaming queue (which otherwise compiles them twice).
    if (this.world.npcs && this.materials) {
      this.npcs = new NpcView(
        this.world,
        this.materials,
        this.accessories,
        batch => (this.scenePrepared ? this.warmHidden(batch) : Promise.resolve()),
        registry,
      );
      this.npcs.setQuality(this.quality);
    }
    if (this.character) this.entityAssets = new EntityAssets(this.world, this.quality === 'low', this.materials!);
    if (this.world.combat && this.character) {
      this.actions = new ActionView(this.world, this.character, this.materials!, this.renderer);
      this.actions.ground = this.drawnGround;
      this.actions.showCone = __QA_HOOKS__ && (this.params.has('debug') || this.params.get('aimcone') === '1');
    }
    if (this.character && this.world.combat) {
      this.crowd = new CrowdView(this.world, this.quality === 'low', this.materials!, this.accessories, registry);
      this.healthBars = new HealthBars(this.world, bounds => this.character?.healthBarBounds(bounds) ?? false);
      this.barScene.add(this.healthBars);
    }
    if (this.world.props && !this.world.districts && this.materials) {
      this.fixtureProps = new PropFixtureView(this.world, this.materials);
      this.scene.add(this.fixtureProps);
    }
    if (this.world.interactables && this.materials) {
      this.interactions = new InteractionView(this.world, this.materials, this.view, this.quality === 'low');
      this.scene.add(this.interactions);
    }
    if (this.world.vehicles?.cars.size && this.materials) {
      this.vehicles = new VehicleView(this.world, this.materials, this.view, this.quality === 'low');
      this.vehicles.ground = this.drawnGround;
    }
    if (this.world.vehicles?.bicycle.entity && this.materials) {
      this.bicycle = new BicycleView(this.world, this.materials, this.quality === 'low');
      this.bicycle.ground = this.drawnGround;
    }
    if (this.npcs) this.npcs.sidecarSeat = out => this.bicycle?.sidecarSeatWorld(out) ?? false;
    const actions = this.actions;
    if (this.crowd) this.crowd.warmBatch = batch => (this.scenePrepared ? this.warmHidden(batch) : Promise.resolve());
    return Promise.all([
      this.accessories.init(),
      this.npcs?.init(this.camera),
      this.entityAssets?.init(this.view),
      actions ? character.then(() => actions.init()) : undefined,
      this.crowd?.init(this.view),
      this.interactions?.synchronize(),
      this.vehicles?.load(),
      this.bicycle?.load(),
    ]);
  }
  /** Deferred L1 work: distant LOD0 and intermediate LOD1 on high, distant buildings' LOD1 on low,
   * nearest first, after the first playable frames. The load gate slices GLB parsing
   * and static batching to one short step per frame, so streaming stays within the frame budget. */
  private startPreparation(): void {
    const pending = this.pendingPreparation,
      current = this.districts,
      generation = this.generation;
    this.pendingPreparation = null;
    if (!current) return;
    const quality = this.quality;
    const stale = () => generation !== this.generation || this.quality !== quality;
    const frame = () => new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    this.preparation = (async () => {
      // Let the loading screen close and the first playable frames settle before streaming starts.
      for (let i = 0; i < 30; i++) await frame();
      if (stale()) return;
      // A preload may finish while a briefing is still open. Downloads start only after
      // the first five seconds of gameplay have settled; test mode keeps readiness with a paused sim.
      while (
        this.world.missions?.state.phase === 'briefing' ||
        (this.playSeconds < 5 && !(__QA_HOOKS__ && this.params.get('test') === '1'))
      ) {
        await frame();
        if (stale()) return;
      }
      loadGate.setPaced(true);
      this.npcs?.startStreaming();
      this.crowd?.startStreaming();
      if (!pending) return;
      for (const view of this.preparedDistrictViews.values()) view.swapSlot = () => this.swapSlot();
      const start = performance.now();
      // The decay variants follow: their swap at an objective transition then finds LOD0 batches ready.
      for (const view of [current, ...[...this.preparedDistrictViews.values()].filter(view => view !== current)]) {
        await view.prepare(this.view.cameraTarget, stale, this.world.scenario === 'L7' ? lodPolicy.lod2From : Infinity);
        if (stale()) break;
      }
      if (!stale()) loadMeasure('view:background-preparation', start);
    })().catch(error => {
      if (generation === this.generation) console.error(error);
    });
  }
  private warmQueue: Promise<void> = Promise.resolve();
  private warmHidden(batch: import('three/webgpu').Object3D): Promise<void> {
    const generation = this.generation;
    const warm = this.warmQueue.then(async () => {
      if (generation !== this.generation) return;
      // A bake finishing its gate slot must not immediately start another
      // graph build, or overlap the other streamed tiers' async compiles.
      await loadGate.wait();
      if (generation === this.generation) await this.compileHidden(batch);
    });
    this.warmQueue = warm.catch(() => {});
    return warm;
  }
  /** Build a detached batch's render objects (programs, pipelines, vertex buffers) without drawing it:
   * three collects the render list synchronously, then compiles and uploads asynchronously, yielding
   * between objects. The batch joins the scene afterwards. */
  private async compileHidden(batch: import('three/webgpu').Object3D): Promise<void> {
    const previousParent = batch.parent,
      parent = this.districts ?? this.scene;
    const saved: { object: import('three/webgpu').Object3D; culled: boolean; visible: boolean; count?: number }[] = [];
    // A newly discovered civilian's near tier can still be empty while its far
    // tier is drawn. Compile that hidden tier before it reaches the camera.
    // Restore synchronously: the temporary representative never enters a game draw.
    batch.traverse(object => {
      if (object.userData.preventPreRender || (object instanceof Mesh && !object.geometry.hasAttribute('position'))) return;
      saved.push({
        object,
        culled: object.frustumCulled,
        visible: object.visible,
        ...(object instanceof InstancedMesh ? { count: object.count } : {}),
      });
      object.frustumCulled = false;
      object.visible = true;
      if (object instanceof InstancedMesh && object.count === 0) object.count = 1;
    });
    parent.add(batch);
    batch.updateMatrixWorld(true);
    let compiling: Promise<void>;
    try {
      compiling = this.postFx ? this.postFx.compile(undefined, batch) : this.renderer.compileAsync(batch, this.camera, this.scene);
    } finally {
      parent.remove(batch);
      previousParent?.add(batch);
      for (const { object, culled, visible, count } of saved) {
        object.frustumCulled = culled;
        object.visible = visible;
        if (object instanceof InstancedMesh && count !== undefined) object.count = count;
      }
    }
    await compiling;
  }
  /** A prepared decay swap retains characters, crowd pools, GPU programs, camera and audio. */
  switchPreparedDistrict(): boolean {
    const next = this.preparedDistrictViews.get(this.world.districts);
    if (!next) return false;
    if (this.districts) this.districts.visible = false;
    this.districts = next;
    next.visible = true;
    next.setQuality(this.quality);
    next.updateLods(this.view);
    this.lighting?.set(next.world.composition.timeOfDay);
    this.lighting?.field.setStatic(layoutLights(next.world));
    this.lighting?.practicalEffects.install(next.world);
    return true;
  }
  /** Close the bay only after the player enters. No ending camera, fade or scripted movement. */
  private updateEnding(): void {
    const consoleAt = this.world.missions?.def.anchors['cure-console'];
    if (!this.panoramaStaged && this.world.scenario === 'L10' && consoleAt && this.world.chunks?.resident(consoleAt.x, consoleAt.z)) {
      const root = this.districts?.prepareOverview();
      if (root) {
        this.panoramaStaged = true;
        this.panoramaWarmup = incrementalPreRender(
          this.renderer,
          this.scene,
          this.camera,
          () => {
            if (this.postFx) this.postFx.render();
            else this.renderer.render(this.scene, this.camera);
          },
          batch => (this.postFx ? this.postFx.compile(undefined, batch) : this.renderer.compileAsync(batch, this.camera, this.scene)),
          run => run(),
          root,
        );
      }
    }
    if (this.world.scenario === 'L10' && this.world.missions?.state.states['cure-installed'] && this.materials && !this.endingView) {
      this.endingView = new LevelTenEndingView(this.world, this.scene, this.materials, model => this.warmHidden(model));
      this.scene.add(this.endingView);
    }
    const front = this.world.missions?.state.cureFront;
    cureDust.radius.value = front?.radius ?? -1;
    if (front) cureDust.origin.value.set(front.fronts[0].x, front.fronts[0].z);
    this.endingView?.update(this.view);
    const pull = front ? epiloguePull(front.elapsed) : 0;
    const panorama = pull > 0 && this.world.missions?.state.epilogue?.phase !== 'thanks';
    cureDust.cinematic.value = panorama ? pull : 0;
    if (this.districts) {
      this.districts.overview =
        !!front &&
        pull > 0 &&
        this.camera.position.distanceTo(this.view.cameraTarget) > 250 &&
        this.world.missions?.state.epilogue?.phase !== 'thanks';
      const bounds = this.world.districts?.nav;
      if (front && bounds && panorama) {
        const { x, z } = front.fronts[0];
        const distance = Math.hypot(
          Math.max(Math.abs(bounds.min[0] - x), Math.abs(bounds.max[0] - x)),
          Math.max(Math.abs(bounds.min[1] - z), Math.abs(bounds.max[1] - z)),
        );
        const radius = 120 + distance * 1.1 * pull;
        this.districts.setOverviewCureTide(x, z, radius);
        cureDust.radius.value = radius;
      }
    }
    if (this.lighting) {
      this.lighting.panorama = !!front && epiloguePull(front.elapsed) > 0 && this.world.missions?.state.epilogue?.phase !== 'thanks';
    }

    const mission = this.world.missions,
      door = mission?.def.anchors['fire-bay-door'];
    const closed = mission?.def.l1 && mission.state.gates['fire-shutter'] === false;
    if (mission?.def.l1 && door && this.materials) {
      if (!this.shutter) {
        const ground = this.world.districts?.groundHeight(door.x, door.z) ?? 0;
        const group = new Group();
        group.position.set(door.x, ground, door.z);
        // The closing leaf must remain a solid, readable surface in the follow camera's
        // courier reveal. Applying the see-through material here erased it at entry.
        const shutter = new Mesh(new BoxGeometry(3.6, 3.2, 0.12), this.materials.fromColor('story:shutter', new Color('#b44a3e')));
        const seamMaterial = this.materials.fromColor('story:shutter-seam', new Color('#682a28'));
        for (let i = 1; i < 8; i++) {
          const seam = new Mesh(new BoxGeometry(3.56, 0.035, 0.015), seamMaterial);
          seam.position.set(0, -1.6 + i * 0.4, -0.067);
          shutter.add(seam);
        }
        shutter.position.y = 3.5;
        shutter.scale.y = 0.001;
        shutter.name = 'bay-shutter';
        shutter.castShadow = true;
        // Face the shutter across the door -> trigger (inward) axis: the bay may open east or north.
        const inside = mission.def.anchors['fire-bay-trigger'];
        if (inside) group.rotation.y = Math.atan2(inside.x - door.x, inside.z - door.z);
        group.add(shutter);
        this.shutter = group;
        this.scene.add(group);
      }
      if (closed) {
        this.shutterClosedAt ??= this.world.tick;
        const progress = Math.min(1, Math.max(0, (this.world.tick - this.shutterClosedAt) / 60));
        const leaf = this.shutter.children[0];
        leaf.scale.y = Math.max(0.001, progress);
        leaf.position.y = 3.5 - 1.6 * progress;
        this.shutter.visible = true;
      } else {
        this.shutterClosedAt = null;
        this.shutter.visible = false;
      }
    }
  }
  /** Real render seconds, deliberately independent of sim ticks/time scale. */
  frame(seconds: number): void {
    const dt = Math.min(1, seconds);
    this.playSeconds += dt;
    this.vfx?.advance(dt);
    this.labAccident?.advance(dt);
    const target = this.inCellar() ? 1 : 0;
    this.cellarBlend += (target - this.cellarBlend) * (1 - Math.exp(-8 * dt));
    if (Math.abs(target - this.cellarBlend) < 0.001) this.cellarBlend = target;
  }
  private inCellar(): boolean {
    return this.world.scenario === 'L4'
      ? !!this.world.missions?.state.l4?.descendAt
      : this.world.scenario === 'L5' && this.world.missions?.state.l5?.phase === 'cellar';
  }
  /** Seconds of running play since the level loaded (menus/briefing/pause excluded). */
  private playSeconds = 0;
  /** Network-only extras wait until the first playable frames have been presented. */
  get backgroundReady(): boolean {
    return (
      this.world.missions?.state.phase !== 'briefing' &&
      ((__QA_HOOKS__ && this.params.get('test') === '1') || (!this.warming && !this.background && this.playSeconds > 0.25))
    );
  }
  /** L10's required tiers must swap within its two-second walking prefetch horizon.
   * Other levels retain their startup admission; all swaps use the load gate. */
  private async swapSlot(): Promise<void> {
    while (this.world.scenario !== 'L10' && this.playSeconds < 4 && !(__QA_HOOKS__ && this.params.get('test') === '1'))
      await new Promise(resolve => setTimeout(resolve, 250));
    await loadGate.wait();
  }
  /** Living, shown people (courier, pedestrians, story actors, infected) for the automatic street doors. */
  private *doorBodies(): Generator<{ x: number; z: number }> {
    for (const e of this.world.entities.iterate())
      if (!e.hidden && e.health.current > 0 && (e.id === 1 || e.civilian || e.infected)) yield e.transform;
  }
  private l9Landings = 0;
  advance(seconds: number): void {
    this.districts?.advance(seconds);
    this.entityAssets?.advance();
    const player = this.world.entities.get(1);
    if (player) {
      const loadout = player.weapons && this.world.combat?.runner.loadout;
      this.view.setEquippedWeapon(
        this.world.mountedGun?.mounted ? undefined : loadout?.current(loadout.state.selectedSide).id,
        !!this.world.vehicles?.active,
      );
      // E20: riding the fire truck as a passenger uses the same 15 % zoom-out as driving.
      // Q-134 (PO: "Wider camera while driving / Yes do that"): the courier steering the bike gets the same driver widening as a car.
      const steering = playerSteers(this.world.vehicles);
      this.view.driving = steering || !!this.world.missions?.state.l2?.seated || !!this.world.missions?.state.l4?.seated;
      this.view.driverWide = steering;
      // r32-l9fun: widen while the APC flies off a ramp, and land with a thump.
      const l9Drive = this.world.missions?.l9?.state.driving;
      this.view.airborne = steering && !!l9Drive?.jump;
      if (l9Drive && l9Drive.jumped.length !== this.l9Landings) {
        if (l9Drive.jumped.length > this.l9Landings) this.view.shake(0.8);
        this.l9Landings = l9Drive.jumped.length;
      }
      // E19 story beats: ease the game camera onto the beat (between courier and the other actor, a little closer),
      // then back to the follow camera; no cut, same isometric angle.
      // L7-E2: the departure shot takes the camera (it follows the bus), then hands it back.
      const shot = this.world.missions?.l9?.cameraPose() ?? this.world.missions?.l8?.cameraPose() ?? this.world.l7Departure?.cameraPose();
      if (shot) {
        this.view.cinematic(shot);
        this.departureShot = true;
      } else if (this.departureShot) {
        this.departureShot = false;
        this.view.follow();
      }
      const beat = this.world.missions?.state.l1?.beat;
      if (beat && this.world.storyLock && !this.view.spot) {
        this.storyFocus.set(beat.fx, 0.8, beat.fz);
        this.storyOffset.setFromSphericalCoords(13, this.view.polar, this.view.azimuth);
        this.view.cinematic({
          position: this.storyFocus.clone().add(this.storyOffset).toArray() as [number, number, number],
          target: this.storyFocus.toArray() as [number, number, number],
        });
        this.storyFraming = true;
      } else if (this.storyFraming) {
        this.storyFraming = false;
        this.view.follow();
      }
      const reveal =
        this.world.scenario === 'L10' && this.world.missions?.state.states['mega-reveal-active'] ? this.world.megaPursuit?.entity() : null;
      if (reveal && !this.view.spot) {
        const focus = this.world.entities.get(1)!.transform;
        // Lean toward the Mega but keep the courier near the centre (PO 2026-11-22: she was pushed off screen while being attacked).
        const dx = reveal.transform.x - focus.x,
          dz = reveal.transform.z - focus.z,
          lean = Math.min(0.35, 6 / Math.max(1, Math.hypot(dx, dz)));
        this.storyFocus.set(focus.x + dx * lean, 0.8, focus.z + dz * lean);
        this.storyOffset.setFromSphericalCoords(Math.max(13, this.view.radius), this.view.polar, this.view.azimuth);
        this.view.cinematic({
          position: this.storyFocus.clone().add(this.storyOffset).toArray() as [number, number, number],
          target: this.storyFocus.toArray() as [number, number, number],
        });
        this.megaRevealFraming = true;
      } else if (this.megaRevealFraming) {
        this.megaRevealFraming = false;
        this.view.follow();
      }
      // l5-finale (PO 11-01: "Check the camera view and needd movements at the end of L5. It'S a bit strange."): the Metro
      // ending retains the player's zoom. It used to cut to a reverse wide shot of the residents (the group filing in was off
      // screen while the HUD asked to stand still), then to a close shot over the shutter, then onto a red shaft. Ease the
      // target toward the group while it files in and turn across the stairs to separate the silhouettes, then frame
      // the kiosk front, so the lowering shutter and the closed entrance end the level.
      const metro = this.world.scenario === 'L5' ? this.world.missions?.state.l5 : null;
      const door = metro?.metroAt ? this.world.missions?.def.anchors['l5-metro-shutter'] : undefined;
      if (door && metro) {
        const p = player.transform,
          feet = Math.max(0, p.y - 0.7);
        let x = p.x,
          z = p.z,
          n = 1;
        if (!metro.shutterAt)
          for (const r of metro.survivors) {
            const e = r.status === 'following' ? this.world.entities.get(r.id) : undefined;
            if (e && !e.hidden) {
              x += e.transform.x;
              z += e.transform.z;
              n++;
            }
          }
        const pet = this.companionId >= 0 ? this.world.entities.get(this.companionId) : undefined;
        if (!metro.shutterAt && pet?.companion && !pet.hidden) {
          x += pet.transform.x;
          z += pet.transform.z;
          n++;
        }
        // Keep the rescued group as the focal subject. Averaging the much
        // larger community below pulled the entrance to the edge of the HUD.
        // Group centre (stragglers still on the street), then just inside the shutter (leaf and the group behind it); the courier
        // stays within a quarter radius of that target.
        x = metro.shutterAt ? door.x : x / n;
        z = metro.shutterAt ? door.z - 1.2 : z / n;
        const reach = 0.25 * this.view.radius,
          d = Math.hypot(x - p.x, z - p.z);
        if (d > reach) {
          x = p.x + ((x - p.x) * reach) / d;
          z = p.z + ((z - p.z) * reach) / d;
        }
        if (!this.l5Focus) this.l5Focus = new Vector3(p.x, feet, p.z);
        const k = 1 - Math.exp(-2.5 * seconds),
          f = this.l5Focus;
        f.x += (x - f.x) * k;
        f.y += (feet - f.y) * k;
        f.z += (z - f.z) * k;
        // Look along the front of the stairs rather than down the queue: the
        // five unchanged simulation slots then have distinct screen silhouettes.
        const arrival = Math.min(1, Math.max(0, (this.world.tick - metro.metroAt) / 120));
        const angle = this.view.azimuth + (Math.PI * 0.43 - this.view.azimuth) * arrival * arrival * (3 - 2 * arrival);
        this.l5Offset.setFromSphericalCoords(this.view.radius, this.view.polar, angle).add(f);
        this.view.cinematic({
          position: this.l5Offset.toArray() as [number, number, number],
          target: f.toArray() as [number, number, number],
        });
      } else if (this.l5Focus) {
        this.l5Focus = null;
        this.view.follow();
      }
      const rescue =
        this.world.scenario === 'L3' &&
        !!this.world.missions?.state.l3?.finaleAt &&
        !this.world.missions.state.l3.barrierClosedAt &&
        player.transform.x >= 195;
      // Brief l3-polish: the station attack pulls back (eased) so the streams at the gates are on screen while the courier holds the yard.
      this.l3AttackScale +=
        ((rescue ? 3.3 : l3AttackView(this.world) ? l3.attack.viewScale : 1) - this.l3AttackScale) * (1 - Math.exp(-4 * seconds));
      // PO 2026-11-21: "Why is there a massive zoom effect? Why are we seeing it from so high now?" The old 4.5x
      // whole-pen framing lost the courier; widen only slightly so lanes near the courier stay readable.
      // PO 2026-11-25: "The camera should not move when I enter an animal [cage]" -> no encounter zoom in L8.
      const l8Scale = 1;
      this.view.encounterScale = this.world.scenario === 'L3' ? this.l3AttackScale : l8Scale;
      this.view.encounterFreeZoom = !rescue && l3AttackView(this.world);
      this.view.zoomFloor = this.world.scenario === 'L2' ? l2RescueView(this.world, this.view.playerZoom, this.view.zoomFloor, seconds) : 0;
      const ending = this.world.missions?.state.epilogue;
      const pull = ending ? epiloguePull(this.world.missions!.state.counters['epilogue-ticks']) : 0;
      this.view.epilogueScale = 1;
      // r31-epilogue: during the playable release beat the camera eases back so the dust column and the tide are in frame.
      const released = this.world.missions?.state.cureFront?.elapsed;
      if (released !== undefined && released < 8 * 60) {
        const k = Math.min(1, released / 120);
        this.view.epilogueScale = 1 + 1.3 * k * k * (3 - 2 * k);
      }
      if (this.world.missions?.l10) {
        const target = this.world.missions.def.anchors['epilogue-camera-target'] ?? player.transform;
        this.view.pull(target.x, target.z, 0.4 * pull);
        if (ending && this.epiloguePrepared !== ending && this.districts) {
          this.epiloguePrepared = ending;
          const district = this.districts,
            generation = this.generation,
            quality = this.quality;
          // Warm only the authored finale camera neighborhood before its later widening reveals close tiers.
          this.preparation = district.prepare(target, () => generation !== this.generation || quality !== this.quality, 32);
          this.preparation.catch(error => {
            if (generation === this.generation) console.error(error);
          });
        }
      }
      // Brief l3-polish (the phone finale cropped the group at the right edge): a portrait screen pulls less toward the line, so
      // the courier and her group stay in frame next to the surge.
      if (this.world.scenario === 'L3') {
        const yardAttack = l3AttackView(this.world);
        // Keep the courier and east gate together in the yard fight. Pull the
        // frame partway toward the gate rather than widening beyond the row's
        // 1.5x attack view or adding a directional player hint.
        this.view.pull(
          rescue ? 202 : -130,
          0,
          rescue ? (this.view.camera.aspect < 1 ? 0.45 : 0.8) : yardAttack ? 0.55 : 0,
          rescue ? 1.6 : undefined,
        );
      }
      // PO 2026-11-25 (gorilla below the screen edge, "I cannot move around and zoom freely here"): no arena-centre pull in L8.
      // The camera follows the courier with free zoom; a pull made the view 'scripted' and locked the zoom.
      if (this.world.scenario === 'L8') this.view.pull(0, 0, 0, 0);
      this.updateEnding();
      const l2 = this.world.missions?.state.l2;
      const truck = l2?.phase === 'alarm' && l2.seated ? this.world.entities.get(l2.truckId) : undefined;
      const focus = truck
        ? this.rideFocus.set(
            truck.transform.x - Math.cos(truck.transform.yaw) * 2.5,
            player.transform.y,
            truck.transform.z + Math.sin(truck.transform.yaw) * 2.5,
          )
        : this.vehicles?.rideFocus(this.rideFocus)
          ? this.rideFocus
          : player.transform;
      if (this.cameraSnap) {
        this.cameraSnap = false;
        this.view.snapTo(focus);
      } else this.view.update(focus, seconds);
      this.playerPosition.set(player.transform.x, player.transform.y - 0.5, player.transform.z);
      if (__QA_HOOKS__ && this.labView) this.occlusion.update(this.camera, this.playerPosition, seconds, this.labView.playerMeshes);
    }
  }
  /** PO 10-30 wider L10 road camera; QA builds accept `l10cam=<scale>,<fovDeg>` to compare framings. */
  private l10Framing(): (x: number, z: number) => { scale: number; fovDeg: number } {
    const qa = __QA_HOOKS__ ? this.params.get('l10cam')?.split(',').map(Number) : undefined;
    const wide =
      qa && qa.every(Number.isFinite) ? { scale: qa[0] ?? l10RoadFraming.scale, fovDeg: qa[1] ?? l10RoadFraming.fovDeg } : l10RoadFraming;
    return (x, z) => {
      const state = this.world.missions?.state;
      return l10Framing(x, z, !!state && (!!state.states['cure-installed'] || !!state.epilogue), wide);
    };
  }
  /** Photo spots are only registered by the current scenario. */
  preset(name: string): void {
    const reviewSpot = lookViewpoints.find(spot => spot.id === name);
    if (reviewSpot) {
      this.view.reset(reviewSpot);
      this.view.spot = name;
      // Crowd physics may push the survivor; the stress fixture must still measure the fixed worst view.
      if (this.world.scenario === 'perf-l1-foliage-200')
        this.view.preset(name, {
          position: [this.camera.position.x, this.camera.position.y, this.camera.position.z],
          target: [reviewSpot.x, 0, reviewSpot.z],
        });
      this.update(1);
      return;
    }
    if (name === 'hud-golden') {
      const player = this.world.entities.get(1)!.transform;
      this.view.preset(name, { position: [player.x + 15, 18, player.z + 15], target: [player.x, 0.4, player.z] });
      this.update(1);
      return;
    }
    if (this.npcs && (name === 'turning-probe' || name === 'corgi')) {
      this.view.preset(name, { position: name === 'corgi' ? [5, 3, 6] : [8, 5, 8], target: name === 'corgi' ? [0, 0.4, 2] : [5, 0.6, 0] });
      this.update(1);
      return;
    }
    if (name === 'perf-horde' && this.crowd) {
      this.view.preset(name, { position: [24, 28, 18], target: [0, 0.5, -5] });
      this.update(1);
      return;
    }
    if (name === 'horde-readability' && this.crowd) {
      this.view.preset(name, { position: [15, 15, 19], target: [0, 0.5, -1] });
      this.update(1);
      return;
    }
    if (name === 'interact-ui' && this.world.interactables) {
      const p = this.world.entities.get(1)!.transform;
      this.view.preset(name, { position: [p.x + 15, 18, p.z + 15], target: [p.x, 0.4, p.z] });
      this.update(1);
      return;
    }
    if (this.world.vehicles && name === 'vehicle') {
      this.view.preset(name, { position: [-9, 6, 21], target: [0, 0.8, 12] });
      this.update(1);
      return;
    }
    // E27 labs: the game camera geometry (radius 19, default player zoom) centred on the blast origin.
    if (
      (this.world.scenario?.startsWith('blast') || this.world.scenario === 'smoke-lab') &&
      (name === 'blast' || name === 'blast-wide' || name === 'blast-car')
    ) {
      const k = name === 'blast-wide' ? 1.45 : 1,
        [x, z] = name === 'blast-car' ? [7, -3] : [0, 0];
      this.view.preset(name, { position: [x + 10.9 * k, 11.2 * k, z + 10.9 * k], target: [x, 0, z] });
      this.update(1);
      return;
    }
    if (this.world.combat && name === 'aim') {
      this.view.preset(name, combatPhotoSpots.aim);
      this.update(1);
      return;
    }
    if (this.world.scenario?.startsWith('vfx') || this.world.scenario === 'blood-probe' || this.world.scenario === 'gore-probe') {
      if (!['blood-probe', 'gore-probe', 'vfx-stress', 'vfx-showcase', 'L4', 'L6', 'lunge', 'charge', 'splash', 'bloated'].includes(name))
        throw new Error(`Unknown VFX photo spot: ${name}`);
      if (name === 'L4' || name === 'L6') this.lighting?.set(name);
      this.view.preset(name, { position: [15, 18, 15], target: [0, 0, 0] });
      this.update(1);
      return;
    }
    if (this.districts) {
      const pose = this.districts.spots.get(name);
      if (!pose) throw new Error(`Unknown district photo spot: ${name}`);
      this.view.preset(name, pose);
      this.update(1);
      return;
    }
    if (this.character) {
      const poses = { front: [7, 2.5, 0], back: [-7, 2.5, 0], left: [0, 2.5, -7], right: [0, 2.5, 7], gameplay: [15, 18, 15] } as const;
      const position = poses[name as keyof typeof poses];
      if (!position) throw new Error(`Unknown survivor photo spot: ${name}`);
      this.view.preset(name, { position: [...position], target: [0, 0.7, 0] });
      this.update(1);
      return;
    }
    if (__QA_HOOKS__) {
      const photo = photoSpots[name as keyof typeof photoSpots];
      if (!this.labView || !photo) throw new Error(`Unknown photo spot: ${name}`);
      this.view.preset(name, photo);
      this.update(1);
      return;
    }
    throw new Error(`Unknown photo spot: ${name}`);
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
    this.lighting?.applyLook();
    this.materials?.applyLook();
    this.postFx?.applyLook();
    this.districts?.applyLook();
    this.update(1);
  }
  /** Render settings only; persistence and gameplay accessibility remain owned by E14. */
  settings(
    patch: {
      cameraShake?: boolean;
      bloom?: boolean;
      cheapDof?: boolean;
      timeOfDay?: TimeOfDay;
      occludersVisible?: boolean;
      idPass?: boolean | 'skyline';
      windowMask?: boolean;
      foliageMask?: boolean | 'crowns';
      foliageReveal?: boolean;
      interiorCullOff?: boolean;
      seeThroughReference?: boolean;
      seeThroughOff?: boolean;
      foliageVisible?: boolean;
    } & VfxSettings,
  ): void {
    this.vfx?.set(patch);
    if (patch.gore !== undefined || patch.vfx !== undefined)
      this.crowd?.setGoreEnabled(this.vfx?.snapshot().enabled === true && this.vfx.snapshot().gore === 'Full');
    if (patch.colorblind !== undefined) this.vfxSettings.colorblind = patch.colorblind;
    if (patch.vfx !== undefined) this.vfxSettings.vfx = patch.vfx;
    if (patch.gore !== undefined) this.vfxSettings.gore = patch.gore;
    if (patch.flashReduction !== undefined) {
      this.vfxSettings.flashReduction = patch.flashReduction;
      if (this.labAccident) this.labAccident.flashReduction = patch.flashReduction;
    }
    if (patch.quality !== undefined) this.vfxSettings.quality = patch.quality;
    if (patch.slowMotion !== undefined) this.vfxSettings.slowMotion = patch.slowMotion;
    if (patch.cameraShake !== undefined) {
      this.view.cameraShake = patch.cameraShake;
      this.advance(0);
    }
    if (patch.bloom !== undefined && this.postFx) this.postFx.bloomEnabled.value = Number(patch.bloom);
    if (patch.cheapDof !== undefined) {
      this.dofEnabled = patch.cheapDof;
      this.postFx?.setDof(this.dofEnabled);
    }
    if (patch.timeOfDay !== undefined) this.lighting?.set(patch.timeOfDay);
    if (patch.occludersVisible !== undefined) this.occlusion.visible = patch.occludersVisible;
    if (this.probes && patch.windowMask !== undefined) this.probes.windowMask = patch.windowMask;
    if (this.probes && patch.foliageMask !== undefined) this.probes.foliageMask = patch.foliageMask;
    if (patch.foliageReveal !== undefined) this.districts?.setFoliageReveal(patch.foliageReveal);
    if (patch.interiorCullOff !== undefined && this.districts) this.districts.occlusion.interiorCullOff = patch.interiorCullOff;
    if (patch.seeThroughReference !== undefined && this.districts) this.districts.occlusion.seeThroughReference = patch.seeThroughReference;
    if (patch.seeThroughOff !== undefined && this.districts) this.districts.occlusion.seeThroughOff = patch.seeThroughOff;
    if (patch.foliageVisible !== undefined) this.districts?.setFoliageVisible(patch.foliageVisible);
    if (this.probes && patch.idPass !== undefined) this.probes.idPass = patch.idPass;
    this.update(1);
  }
  /** Keep the courier's silhouette in front when an Alpha, Mega or zoo corpse overlaps her feet.
   *  Small corpses don't trigger it: foreground mode also lifts her lower legs over low world geometry such as curbs (Q-208). */
  private nearLargeCorpse(at: { x: number; y: number; z: number }): boolean {
    // A lying Alpha/Mega/zoo body is ~2 m long and covers her legs from any side
    // at this camera pitch; s133's camera-segment test missed beside-her bodies (smoke Q-208).
    for (const e of this.world.entities.iterate()) {
      if (e.hidden || e.infected?.hidden) continue;
      if (solidLargeCorpse(e) && Math.hypot(e.transform.x - at.x, e.transform.z - at.z) < 4) return true;
    }
    return false;
  }
  /** Distance (m) to the nearest living Mega Alpha, Infinity when none. */
  private megaDistance(at: { x: number; z: number }): number {
    let best = Infinity;
    for (const e of this.world.entities.iterate())
      if (e.infected?.pursuit && !e.hidden && !e.infected.hidden && e.health.current > 0)
        best = Math.min(best, Math.hypot(e.transform.x - at.x, e.transform.z - at.z));
    return best;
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
    return player ? this.megaDistance(player.transform) : Infinity;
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
    return [...(this.crowd?.getState().figures ?? []), ...(this.npcs?.snapshot().civilians.figures ?? [])];
  }
  /** Scene Lab probes (src/debug/scenelab): the presentation objects it measures. Test/debug use only. */
  /** Drawn ground of the current district view (roads 5 cm above the sim plane, paving, road paint) for tyre contacts. */
  private readonly drawnGround = (x: number, z: number) => this.districts?.groundAt(x, z) ?? null;
  labProbes() {
    return {
      gunMeshes: [...(this.actions?.gunMeshes() ?? []), ...(this.npcs?.gunMeshes() ?? [])],
      heldProps: this.npcs?.heldProps() ?? [],
      districts: this.districts,
      character: this.character,
      npcs: this.npcs,
      bicycle: this.bicycle,
      vehicles: this.vehicles,
      drawnCorpses: () => [...(this.crowd?.drawnCorpses() ?? []), ...(this.npcs?.drawnCorpses() ?? [])],
      drawnPickups: () => this.interactions?.drawnPickups() ?? [],
    };
  }
  private readonly heatPoint = new Vector3();
  private readonly heatEdge = new Vector3();
  private readonly heatRight = new Vector3();
  /** High-tier heat haze: project the Blasts heat sources (fires, fresh blasts) to UV discs for the PostFx shimmer. */
  private updateHeatHaze(postFx: PostFx): void {
    if (!postFx.haze) return;
    const sources = this.vfx?.visible ? this.vfx.blasts.heatSources() : [];
    postFx.heatTime.value = this.vfx?.time ?? 0;
    postFx.heatAspect.value = this.camera.aspect;
    this.heatRight.setFromMatrixColumn(this.camera.matrixWorld, 0);
    let n = 0;
    for (const s of sources) {
      if (n >= postFx.heat.length) break;
      this.heatPoint.set(s.x, s.y, s.z).project(this.camera);
      if (this.heatPoint.z > 1 || Math.abs(this.heatPoint.x) > 1.4 || Math.abs(this.heatPoint.y) > 1.4) continue;
      this.heatEdge.set(s.x, s.y, s.z).addScaledVector(this.heatRight, s.radius).project(this.camera);
      // UV height units: half the NDC distance, scaled by aspect because NDC x spans the width.
      const radius = Math.abs(this.heatEdge.x - this.heatPoint.x) * 0.5 * this.camera.aspect;
      // Three's post quad UV has a top-left origin on both backends (GLSL flips render-target reads to match).
      postFx.heat[n++].set(this.heatPoint.x * 0.5 + 0.5, 0.5 - this.heatPoint.y * 0.5, radius, s.strength);
    }
    for (let i = n; i < postFx.heat.length; i++) postFx.heat[i].w = 0;
  }
  renderDiagnostics() {
    return {
      renderer: this.renderer.diagnostics(),
      postFx: this.postFx?.diagnostics() ?? null,
      retiredPostFx: this.retiredPostFx,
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
        return view.districts;
      },
      get character() {
        return view.character;
      },
      get crowd() {
        return view.crowd;
      },
      get labView() {
        return view.labView;
      },
      get npcs() {
        return view.npcs;
      },
      get interactions() {
        return view.interactions;
      },
      get fixtureProps() {
        return view.fixtureProps;
      },
      get bicycle() {
        return view.bicycle;
      },
      get vehicles() {
        return view.vehicles;
      },
      get entityAssets() {
        return view.entityAssets;
      },
      get riding() {
        return (view.world.entities.get(1) as { riding?: number } | undefined)?.riding !== undefined;
      },
      get courierForeground() {
        return view.courierForeground;
      },
    };
  }
  getState() {
    const materialInventory = new Map<string, { name: string; palette: boolean; plainLit: boolean; emissive: number }>();
    this.scene.traverse(child => {
      if (child instanceof Mesh)
        for (const material of Array.isArray(child.material) ? child.material : [child.material])
          materialInventory.set(material.uuid, {
            name: material.name,
            palette: material instanceof PaletteMaterial,
            plainLit:
              (material instanceof MeshLambertNodeMaterial || material instanceof MeshStandardMaterial) &&
              !(material instanceof PaletteMaterial),
            emissive: material.userData.emissiveStrength ?? 0,
          });
    });
    return {
      placeholderDraws: this.districts?.placeholderDraws() ?? [],
      machineGuns: this.districts?.machineGunState() ?? [],
      weather: this.weather?.snapshot() ?? null,
      bicycle: this.bicycle?.snapshot() ?? null,
      quality: this.quality,
      pixelRatio: this.renderer.getPixelRatio(),
      postFx: this.postFx?.snapshot() ?? null,
      courierMark: this.courierMark ? { visible: this.courierMark.visible, position: this.courierMark.position.toArray() } : null,
      moveMarker: this.destination ? { visible: this.destination.visible, position: this.destination.position.toArray() } : null,
      missionMarker: this.marker ? { visible: this.marker.visible, position: this.marker.position.toArray() } : null,
      districts: this.districts?.getState() ?? null,
      backend: this.renderer.selectedBackend,
      camera: this.view.getState(),
      lighting: this.lighting?.getState() ?? null,
      npcs: this.npcs?.snapshot() ?? null,
      accessories: this.accessories?.snapshot() ?? [],
      vehicles: [
        ...(this.vehicles?.snapshot() ?? []),
        ...(this.vehicleFeedback?.getState() ?? []).map(v => ({ ...v, wheels: [], brake: 0, sirens: [], placeholder: true })),
      ],
      entityAssets: this.entityAssets?.getState() ?? null,
      character: this.character?.getState() ?? null,
      contactShadows: this.contactShadows?.getState() ?? null,
      crowd: this.crowd?.getState() ?? null,
      healthBars: this.healthBars?.snapshot() ?? null,
      actions: this.actions?.getState() ?? null,
      vfx: this.vfx?.snapshot() ?? null,
      infected: this.crowd?.getGoreState() ?? [],
      materials: [...materialInventory.values()],
      occlusion: this.occlusion.getState(),
      courierForeground: this.courierForeground,
      courierOccluder: this.districts?.occlusion.occluderId ?? '',
      probes:
        __QA_HOOKS__ && this.labView
          ? {
              lamp: this.project(...(this.labView.lampHead.position.toArray() as [number, number, number])),
              shadow: this.project(...(this.labView.shadowProbe.position.toArray() as [number, number, number])),
            }
          : null,
    };
  }
  private syncMission(): void {
    const mission = this.world.missions,
      cinematic = mission?.state.cinematic;
    const departure = mission?.l8?.state;
    if (this.world.scenario === 'L8') {
      const gateBreakAt = this.world.missions?.l8?.state.perimeterGateBreaks?.[3];
      const breachOpen =
        gateBreakAt === null || gateBreakAt === undefined ? 0 : Math.max(0, Math.min(1, (this.world.tick - gateBreakAt) / 90));
      const escapeOpen = departure?.departureFrom ? Math.min(1, (this.world.tick - departure.chaseAt) / 90) : 0;
      this.districts?.zooExit(Math.max(breachOpen, escapeOpen));
    } else if (departure) this.districts?.zooExit(departure.departureFrom ? Math.min(1, (this.world.tick - departure.chaseAt) / 90) : 0);
    if (cinematic && this.cinematicId !== cinematic.id) {
      this.cinematicId = cinematic.id;
      const pose = mission!.def.cinematics[cinematic.id],
        player = this.world.entities.get(1);
      // Escaped L6 residents are hidden; the courier may stop anywhere beyond the stairs.
      // Keep the authored closing angle while framing the person who is still on screen.
      if (mission!.def.id === 'L6' && cinematic.id === 'night' && player) {
        const p = player.transform,
          target: [number, number, number] = [p.x, p.y + 0.3, p.z];
        this.view.cinematic({ position: pose.position.map((v, i) => v + target[i] - pose.target[i]) as [number, number, number], target });
      } else this.view.cinematic(pose);
    } else if (!cinematic && this.cinematicId) {
      this.cinematicId = null;
      this.view.follow();
    }
    if (mission?.state.timeOfDay && this.lighting?.preset !== mission.state.timeOfDay) this.lighting?.set(mission.state.timeOfDay);
    // E23: the sunset fades with the story (the sim owns the target; the picture eases toward it).
    const target = this.lighting?.preset === 'L5' ? (mission?.state.l5?.gloom ?? 1) : 1;
    this.gloomShown += (target - this.gloomShown) * (Math.abs(target - this.gloomShown) < 0.002 ? 1 : 0.04);
    this.lighting?.setGloom(this.gloomShown);
  }
  /** Game reports render failures (log once, telemetry). */
  onRenderError: ((kind: string, error: unknown) => void) | null = null;
  /** Q-197: one failing subsystem must never stop the whole view. A throw in the frame's update work still draws the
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
      if (this.warming || this.frozenFrame || this.contextLost) return;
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
    if (this.warming || (this.frozenFrame && !this.frozenUpdates)) {
      if (!this.missionHidden) this.missionUI?.update(this.camera, innerWidth, innerHeight);
      return;
    }
    if (this.contextLost) return;
    corpseLayout(this.world).beginFrame();
    this.militaryPerimeter?.update();
    if (this.destination) {
      const blocked = this.world.controls.blockedMove,
        active = blocked && blocked.until > this.world.tick;
      const target = active ? blocked.point : null;
      this.destination.visible = target != null;
      (this.destination.material as MeshBasicNodeMaterial).color.set(active ? '#ff704f' : '#64ffce');
      this.destination.scale.setScalar(active ? 1.4 : 1);
      // The cursor ray meets the ground at the courier's height (Game.ts setGroundHeight); the ring sits on that same ground, not at y 0 (PO 10-20 #68).
      if (target) this.destination.position.set(target.x, (this.world.districts?.groundHeight(target.x, target.z) ?? 0) + 0.12, target.z);
    }
    const profileStart = __QA_HOOKS__ && this.renderer.profile ? performance.now() : 0;
    // The rig steps with the sim; render it between the last two tick poses like every other transform.
    if (this.cameraSnap) this.advance(0);
    this.view.present(alpha);
    this.syncMission();
    if (this.view.inspectionPose) this.view.present(alpha);
    this.vfx?.blasts.refreshStreetCamera();
    const current = this.world.entities.get(1)?.transform,
      previous = this.world.previousPlayer;
    this.postFx?.setCellarMask(this.cellarBlend, this.cellarBounds);
    const survivor = this.world.entities.get(1)?.survivor;
    const carPose = carTransitionPose(this.world, alpha);
    if (!this.bicycle && this.world.vehicles?.bicycle.entity && this.materials) {
      this.bicycle = new BicycleView(this.world, this.materials, this.quality === 'low');
      this.bicycle.ground = this.drawnGround;
      this.scene.add(this.bicycle);
    }
    this.bicycle?.update(this.camera, alpha); // Sample one bike frame for its saddle, lean and rider.
    if (this.character && current && survivor) {
      this.courier.present(this.character, survivor, this.bicycle, this.vfx, carPose, alpha, this.camera.aspect);
      const cureCollected = this.world.missions?.state?.id === 'L10' && this.world.missions.state.items.includes('cure-canister');
      this.districts?.setCureCollected(!!cureCollected);
      if (this.world.missions?.state.id === 'L10') this.districts?.setDispersalActive(!!this.world.missions.state.states['cure-released']);
    }
    if (this.character && carPose) {
      this.character.position.set(carPose.x, carPose.y, carPose.z);
      // A short knee/torso compression reads as boarding and a landing without altering the sim capsule.
      this.character.carStep(carPose.crouch);
      this.character.position.y -= carPose.crouch * 0.18;
    }
    const rosaCourier = this.endingView?.rosaCourierPose();
    if (this.character && rosaCourier) {
      this.character.position.set(rosaCourier.x, 0, rosaCourier.z);
      this.character.rotation.y = rosaCourier.yaw;
    }
    if (this.cube && current) {
      this.cube.position.set(
        lerp(previous?.x ?? current.x, current.x, alpha),
        lerp(previous?.y ?? current.y, current.y, alpha),
        lerp(previous?.z ?? current.z, current.z, alpha),
      );
      this.cube.rotation.y = current.yaw;
    }
    if (__QA_HOOKS__ && this.labView && current && !this.crowd) {
      this.labView.player.position.set(
        lerp(previous?.x ?? current.x, current.x, alpha),
        current.y - 0.5,
        lerp(previous?.z ?? current.z, current.z, alpha),
      );
      this.labView.player.rotation.y = current.yaw;
      this.playerPosition.copy(this.labView.player.position);
      this.occlusion.update(this.camera, this.playerPosition, 0, this.labView.playerMeshes);
    }
    if (this.character)
      this.character.visible = !this.probes?.hide.courier && (carPose ? carPose.visible : !this.world.entities.get(1)?.hidden);
    if (this.courierMark && current) {
      const walking = (this.world.entities.get(1) as { riding?: number } | undefined)?.riding === undefined && !carPose;
      const nearbyBodies =
        bodiesOccludeCourier(this.camera.position, current, this.world.entities.iterate()) || this.nearLargeCorpse(current);
      const bodyBoss = megaOccludesCourier(this.camera.position, current, this.world.entities.iterate());
      this.courierMark.visible =
        !(this.world.scenario === 'L1' && this.world.missions?.state.gates['fire-shutter'] === false) &&
        courierPinWanted(
          walking,
          !this.world.entities.get(1)?.hidden,
          !this.view.storyShot || (__QA_HOOKS__ && this.view.spot === 'scene-lab'),
          nearbyBodies || bodyBoss,
        );
      const x = lerp(previous?.x ?? current.x, current.x, alpha),
        z = lerp(previous?.z ?? current.z, current.z, alpha);
      const y = lerp(previous?.y ?? current.y, current.y, alpha);
      this.courierMark.position.set(x, y + 0.62, z);
      this.courierMark.quaternion.copy(this.camera.quaternion);
      const distance = this.camera.position.distanceTo(this.courierMark.position);
      this.courierMark.scale.setScalar(Math.max(0.2, distance * 0.012));
    }
    if (this.crowd) this.crowd.visible = !this.probes?.hide.crowd;
    if (!this.vehicles && this.world.vehicles?.cars.size && this.materials) {
      this.vehicles = new VehicleView(this.world, this.materials, this.view, this.quality === 'low');
      this.vehicles.ground = this.drawnGround;
      this.scene.add(this.vehicles);
    }
    this.vehicles?.update(alpha);
    this.l2Props?.update();
    this.l3Props?.update();
    this.l9Props?.update(alpha);
    this.l8Landings?.update(this.world);
    this.l8Gates?.update();
    this.l10Perimeter?.update();
    if (this.actions) this.actions.visible = !this.world.entities.get(1)?.hidden;
    // P1-114: L3's pulled-back framing (station attack, army rescue) is gameplay, not a story shot; it used to hide the checkpoint ring
    // and the route diamond for up to a minute ("There is no checkpoint for me to walk to"). The ring grows with the pull-back instead.
    const markerShot = this.world.scenario === 'L3' ? false : this.view.storyShot;
    this.marker?.update(markerShot, this.world.scenario === 'L3' ? this.view.encounterScale : 1);
    if (!this.missionHidden) this.missionUI?.update(this.camera, innerWidth, innerHeight, markerShot);
    pickBodies.begin();
    this.accessories?.begin();
    this.crowd?.update(this.view, alpha);
    this.contactShadows?.update(alpha);
    this.actions?.update();
    this.entityAssets?.update(alpha);
    this.syncMountedGun();
    this.interactions?.update(this.camera);
    this.npcs?.update(this.camera, alpha, this.view.lodCamera);
    this.accessories?.finish();
    this.vfx?.refreshFlameJet();
    const flashOpacity = String(
      Math.max(this.weather?.flash ?? 0, this.vfx?.flash ?? 0, this.labAccident?.flash ?? 0) * (1 - this.cellarBlend),
    );
    if (this.flashOverlay.style.opacity !== flashOpacity) this.flashOverlay.style.opacity = flashOpacity;
    this.fixtureProps?.update();
    if (this.world.hazards?.fieldFire) this.districts?.syncFieldFire(this.world.hazards.fieldFire.cells);
    if (this.world.hazards?.vegetationFire) this.districts?.syncVegetationFire(this.world.hazards.vegetationFire.objects);
    if (this.world.scenario === 'L10' && this.world.l10Encounters) {
      this.districts?.updateCureEffigies(this.world.tick);
      const start = this.world.l10Encounters.state.billboardFallAt;
      this.districts?.updateCureBillboard(start === undefined ? 0 : Math.min(1, Math.max(0, (this.world.tick - start) / 60)));
      const hospital = this.world.l10Encounters.state.hospitalOpenAt;
      this.districts?.updateCureHospital(hospital === undefined ? 0 : Math.min(1, Math.max(0, (this.world.tick - hospital) / 30)));
    }
    if (this.world.props) this.districts?.syncProps(this.world.props.items);
    if (this.world.destruction) this.districts?.syncDestruction(this.world.destruction);
    if ((this.world.weather?.powerRevision ?? 0) !== this.weatherPowerRevision) {
      this.weatherPowerRevision = this.world.weather!.powerRevision;
      if (this.world.districts) this.lighting?.field.setStatic(layoutLights(this.world.districts));
      const metro = this.world.missions?.state.l6;
      if (metro) this.districts?.metroPower(metro.mainPower, metro.emergency);
      else this.districts?.blackout();
    }
    if (this.lighting) this.lighting.backdropHaze.value = this.world.l7Departure?.cinematic ? 1 : 0;
    this.lighting?.update(this.view);
    this.updateLights();
    if (!this.weather && this.lighting && this.world.weather) {
      this.weather = new WeatherView(this.world, this.lighting);
      this.scene.add(this.weather);
    }
    this.weather?.update(this.view, this.quality, this.vfxSettings.flashReduction ?? false);
    // Weather restores the authored night key each frame. The released cure's
    // dawn must be the final lighting write, including paused cinematic redraws.
    const cureFront = this.world.missions?.state.cureFront;
    if (this.world.scenario === 'L10' && this.weather && current) {
      const dust = cureFront ? 0 : Math.max(0, Math.min(1, (current.x - 2880) / 120, (3650 - current.x) / 120));
      this.lighting?.cureRoadDust(dust);
    }
    if (cureFront) this.lighting?.cureDawn(cureFront.elapsed / (8 * 60));
    const drivenCar = this.world.vehicles?.cars.get(this.world.vehicles.active ?? -1);
    this.districts?.updateLods(this.view, drivenCar?.physics.body.linvel() ?? survivor?.velocity);
    this.districts?.cull(this.view, this.quality);
    let subject: Box3 | undefined, revealCompanion: { x: number; y: number; z: number } | undefined;
    // Q-241: the whole L6 metro reveals with the clean cut (was the retreat only) and keeps its track rails whole.
    const metro = this.world.scenario === 'L6' || !!this.world.districts?.composition.districts.some(d => d.id === 'D-SUBWAY');
    const l6Shelter = metro && !!current && current.x < 30;
    // Keep the tunnel's clean rail cut, but let the shelter use the ordinary
    // noise feather so the courier reveal has no hard elliptical edge.
    seeThrough.solidSilhouette.value = metro && !l6Shelter ? 1 : 0;
    seeThrough.keepBand.value = metro ? 0.42 : 0.22;
    if (current) {
      const feet = current.y - 0.7;
      this.revealSubject.min.set(current.x - 0.55, feet, current.z - 0.55);
      this.revealSubject.max.set(current.x + 0.55, feet + 1.9, current.z + 0.55);
      // Her own body only (no corgi or vehicle union), slimmer than the occluder subject: the on-foot hull disc.
      this.revealCourier.min.set(current.x - 0.35, feet, current.z - 0.35);
      this.revealCourier.max.set(current.x + 0.35, feet + 1.8, current.z + 0.35);
      if (
        (this.world.entities.get(1) as { riding?: number } | undefined)?.riding !== undefined &&
        this.bicycle?.playerBounds(this.revealVehicle)
      )
        this.revealSubject.union(this.revealVehicle);
      const inVehicle = !!(this.vehicles?.playerBounds(this.revealVehicle) || this.entityAssets?.playerBounds(this.revealVehicle));
      if (inVehicle) {
        if (this.world.missions?.state.l2?.seated) this.revealSubject.copy(this.revealVehicle);
        else this.revealSubject.union(this.revealVehicle);
      }
      seeThrough.retain.value = this.world.missions?.state.l2?.seated
        ? 0.18
        : inVehicle || this.revealSubject.max.x - this.revealSubject.min.x > 2 || this.revealSubject.max.z - this.revealSubject.min.z > 2
          ? 0.35
          : 0;
      // The final L5 building can cover the Metro stairs and ring even when the
      // courier herself is visible. Reveal that nearby objective through the
      // existing occluder cut; the camera and the frozen encounter stay put.
      // The service vestibule is already open; preserve its frame during emergence.
      if (this.districts) this.districts.occlusion.wholeBuildings = this.world.scenario === 'L10';
      if (this.districts && this.world.scenario === 'L10')
        this.districts.occlusion.keepWhole = current.x >= 2990 && current.x <= 3025 ? 'prop.l10-quarantine-gantry' : 'kit.zoo-tunnel-mouth';
      if (this.world.scenario === 'L5') {
        const mission = this.world.missions,
          step = mission?.def.steps.find(item => item.id === 'metro' && mission.state.steps[item.id]?.status === 'active');
        const anchor = step && mission?.def.anchors[step.anchor],
          l5 = mission?.state.l5;
        // l5-finale: the cut only clears the Metro kiosk itself while the group is on its stairs. On the approach it reads as
        // the entrance (a cut kiosk was a bare shaft on the pavement), and once the shutter rolls the closing leaf stays drawn
        // through the result, instead of the canopy popping back at the handover.
        if (this.districts)
          this.districts.occlusion.keepWhole = l5 && (step || l5.shutterAt) && !(l5.metroAt && !l5.shutterAt) ? 'bld.metro-entrance' : null;
        if (anchor && !l5?.shutterAt && Math.hypot(anchor.x - current.x, anchor.z - current.z) <= 35) {
          this.revealPet.min.set(anchor.x - 2, 0, anchor.z - 2);
          this.revealPet.max.set(anchor.x + 2, 3.2, anchor.z + 2);
          this.revealSubject.union(this.revealPet);
        }
      }
      // Keep the fire station facade intact throughout the entry and shutter beat.
      // Its cutaway triangles otherwise read as missing/dark facade panels in follow view.
      // PO 11-29 (L2 start at Fire Station 3: "has a roof now, but behaves strange"): the same rule holds in L2, where the
      // courier starts beside the bays; the roof and the facade (with its one authored sign) no longer pop as she walks past.
      if ((this.world.scenario === 'L1' || this.world.scenario === 'L2') && this.districts) {
        const bay = this.world.scenario === 'L2' ? { x: l2Station.x, z: l2Station.z } : this.world.missions?.def.anchors['fire-bay-door'];
        const nearBay = Math.hypot(current.x - (bay?.x ?? Infinity), current.z - (bay?.z ?? Infinity)) <= 24;
        this.districts.occlusion.keepWhole = nearBay ? 'bld.fire-station' : null;
        this.districts.occlusion.keepRoof = nearBay ? 'bld.fire-station' : null;
      }
      // PO #45: the see-through disc must clear the corgi next to her too, else its tail dissolves into occluder dots.
      let pet = this.companionId >= 0 ? this.world.entities.get(this.companionId) : undefined;
      if (!pet?.companion) {
        pet = undefined;
        if (this.companionSearch++ % 60 === 0)
          for (const e of this.world.entities.iterate())
            if (e.companion) {
              pet = e;
              this.companionId = e.id;
              break;
            }
      }
      if (pet && !pet.hidden && Math.hypot(pet.transform.x - current.x, pet.transform.z - current.z) < 2.6) {
        revealCompanion = pet.transform;
        this.revealPet.min.set(pet.transform.x - 0.5, feet, pet.transform.z - 0.5);
        this.revealPet.max.set(pet.transform.x + 0.5, feet + 0.8, pet.transform.z + 0.5);
        this.revealSubject.union(this.revealPet);
      }
      // vqa-1 P2 (L10 R2 at max zoom): infected fighting her under a near-side roof read as faint ghosts in the disc rim or
      // vanished under it. On foot, the disc also clears the living infected within 3.2 m (the melee ring around her).
      // The finale fight spans the console yard, and a near-side tank can hide
      // the Mega even while the courier remains visible. Include nearby living
      // threats in the same projected reveal subject so the existing occluder
      // cut follows the fight at both camera zooms.
      const revealRadius = this.world.scenario === 'L10' ? 18 : 3.2;
      if (!this.world.entities.get(1)?.hidden)
        for (const id of this.world.spatial.query({ x: current.x, z: current.z, r: revealRadius }, this.revealNear, false)) {
          const e = this.world.entities.get(id);
          if (!e?.infected || e.hidden || e.infected.hidden || e.health.current <= 0) continue;
          this.revealPet.min.set(e.transform.x - 0.45, feet, e.transform.z - 0.45);
          this.revealPet.max.set(e.transform.x + 0.45, feet + 1.9, e.transform.z + 0.45);
          this.revealSubject.union(this.revealPet);
        }
      subject = this.revealSubject;
    }
    seeThrough.hullClean.value = this.world.entities.get(1)?.hidden ? 0 : 1;
    projectHullReveal(this.camera, subject && this.revealCourier);
    this.vehicles?.updateReveal(subject, subject && this.revealCourier);
    this.entityAssets?.updateReveal(subject, subject && this.revealCourier);
    updateCorn(this.world);
    // L8 enclosures (r27-visp2): while the courier stands inside one, the crowns above it thin out so the pack and her group stay visible.
    const arena =
      this.world.scenario === 'L8' && current
        ? l8BossArenas.find(a => Math.hypot(current.x - a.centre.x, current.z - a.centre.z) < a.radius + 2)
        : undefined;
    this.districts?.setCanopyThinning(arena?.centre.x ?? 0, arena?.centre.z ?? 0, arena?.radius ?? 0);
    this.districts?.updateFoliage(this.view, current, undefined, subject, !this.world.entities.get(1)?.hidden, revealCompanion);
    // Scenes without a DistrictView (Scene Lab asphalt scenes with asset occluders) open the same bounded, immediate reveal.
    if (!this.districts) {
      seeThrough.cover.value = 0;
      seeThrough.strength.value = subject ? 1 : 0;
      if (subject) projectReveal(this.camera, subject);
      else seeThrough.center.value.set(-10, -10);
    }
    if (this.probes?.solidCutLensPlacements) {
      this.districts?.occlusion.probeLensCut(this.probes.solidCutLensPlacements);
      // The reference contains only the allowed enclosing foreground: no
      // subject disc, neighboring vehicles or small corpses may enlarge it.
      seeThrough.solidRadius.value = 0;
    }
    if (this.probes?.solidCutOff) seeThrough.strength.value = 0;
    // Reuse the foreground silhouette at the boss and in close crowds on any level. Building blockers no longer trigger it: their
    // placement cut already clears the whole subject disc, and the near-camera depth slice drew the courier over every
    // nearer person and prop (PO #9 L2 start: on top of firefighter "2"; #26 L1: in front of the closed bay leaf and the horde).
    // L4's bulky riot/firefighter bodies overlap her well before five centres enter the usual 3 m band.
    // Tall static props already clear their foreground through the placement lens; proximity to that cut is not x-ray cover.
    const courier = this.world.entities.get(1);
    const l2Dismount = this.world.missions?.state.l2?.phase === 'arrived' && courier?.survivor?.scriptedClip === 'dismount';
    const behindHull =
      !!current &&
      !!(
        l2Dismount ||
        this.vehicles?.courierOccluded ||
        this.entityAssets?.courierOccluded ||
        (courier && !courier.hidden && this.l8Gates?.courierOccluded(this.camera.position, courier.transform))
      );
    courierXray.value = behindHull ? 1 : 0;
    const behindFireShutter = this.world.scenario === 'L1' && this.world.missions?.state.gates['fire-shutter'] === false;
    this.courierForeground =
      !behindFireShutter &&
      !!current &&
      courierForegroundWanted(
        bodiesOccludeCourier(this.camera.position, current, this.world.entities.iterate()) || this.nearLargeCorpse(current),
        megaOccludesCourier(this.camera.position, current, this.world.entities.iterate()),
        behindHull,
      );
    // The seated copy shares the courier's prewarmed depth slice: retain her
    // silhouette among the crew as the scripted truck turns under the camera.
    this.character?.setForeground(this.courierForeground || !!this.world.missions?.state.l2?.seated);
    this.healthBars?.update(
      this.camera,
      this.view.viewportHeight * this.camera.aspect,
      this.view.viewportHeight,
      this.barOccluded,
      this.lighting?.preset === 'L6',
    );
    if (this.world.missions?.state.l3) {
      const at = this.world.missions.state.l3.barrierClosedAt;
      this.districts?.updateArmyBoom(at ? Math.max(0, 1 - (this.world.tick - at) / 42) : 1);
    }
    if (!__QA_HOOKS__ || this.params.get('doors') !== '0') this.districts?.updateDoors(this.doorBodies(), this.world.openDoors.values());
    const marketState = this.world.missions?.state.l2;
    if (marketState && this.districts) {
      this.districts.marketDoors(marketState.doorsOpenAt > 0 && this.world.tick >= marketState.doorsOpenAt);
      this.districts.occlusion.marketRescueCutaway = marketState.atDoorsAt > 0 && marketState.released < marketState.trappedIds.length;
    }
    const shutterAt = this.world.missions?.state.l5?.shutterAt;
    if (this.world.scenario === 'L5')
      this.districts?.updateMetroShutter(Math.min(1, Math.max(0, shutterAt ? (this.world.tick - shutterAt) / 120 : 0)));
    this.wireframe?.update();
    // A teleport snap can follow another render in the same browser frame (checkpoint/test teleports render at once).
    // FRAME-updated nodes, such as the PostFx scene pass, would keep that earlier camera's image: draw this pose.
    if (this.view.consumeSnap()) this.renderer.nextNodeFrame();
    // We own RAF, so reset counters per render rather than relying on setAnimationLoop.
    this.panoramaWarmup?.step();
    this.renderer.info.reset();
    this.renderedFrames++;
    this.renderer.beginProfile(this.camera);
    const renderStart = profileStart ? performance.now() : 0;
    if (profileStart) this.updateCpuMs = renderStart - profileStart;
    this.probes?.applyVisibility();
    if (this.districts?.overview && this.camera.position.distanceTo(this.view.cameraTarget) > 400) {
      for (const group of [
        this.character,
        this.npcs,
        this.crowd,
        this.accessories,
        this.interactions,
        this.vehicles,
        this.bicycle,
        this.entityAssets,
        this.contactShadows,
      ])
        if (group) {
          if (!this.panoramaHidden.has(group)) this.panoramaHidden.set(group, group.visible);
          group.visible = false;
        }
    } else if (this.panoramaHidden.size) {
      for (const [group, visible] of this.panoramaHidden) group.visible = visible;
      this.panoramaHidden.clear();
    }
    this.endingView?.mask();
    // A QA probe pass (id/mask/weather) replaces the production frame.
    if (!this.probes?.render()) {
      if (this.postFx) {
        this.updateHeatHaze(this.postFx);
        this.postFx.render();
      } else this.renderer.render(this.scene, this.camera);
    }
    // Health bars keep their CSS size and contrast through DOF, bloom and vignette.
    if (this.healthBars?.count && !this.probes?.suppressBars) {
      this.renderBars();
    }
    if (profileStart) this.renderCpuMs = performance.now() - renderStart;
  }
  private renderBars(): void {
    this.healthBars?.setCourierMask(this.postFx?.sceneColor);
    const renderer = this.renderer,
      autoClear = renderer.autoClear,
      tone = renderer.toneMapping,
      color = renderer.outputColorSpace;
    try {
      // The material performs its own color conversion, like RenderPipeline's output quad.
      renderer.autoClear = false;
      renderer.toneMapping = NoToneMapping;
      renderer.outputColorSpace = ColorManagement.workingColorSpace;
      renderer.renderOverlay(this.barScene, this.camera);
    } finally {
      renderer.autoClear = autoClear;
      renderer.toneMapping = tone;
      renderer.outputColorSpace = color;
    }
  }
  /** Compact E18 effect counters without actor/pose snapshots. */
  effectPerf() {
    return this.vfx?.snapshot() ?? null;
  }
  terrainPerf() {
    return this.districts?.terrainState() ?? null;
  }
  /** E25 lighting-pass counters for perf(): light-field CPU ms and pools, shadow maps, the promoted hero shadow light. */
  lightingPerf() {
    const field = this.lighting?.field.snapshot();
    return field
      ? {
          lightFieldMs: field.ms,
          lightPools: field.drawn,
          lightCandidates: field.candidates,
          shadowMaps: this.renderer.shadowMap.enabled
            ? Number(this.lighting!.sun.visible && this.lighting!.sun.castShadow && this.lighting!.sun.shadow.autoUpdate) +
              Number(this.lighting!.spot.visible && this.lighting!.spot.castShadow && this.lighting!.spot.shadow.autoUpdate)
            : 0,
          heroLights: Number(this.lighting!.spot.visible && this.lighting!.spot.shadow.intensity > 0),
          heroShadow: Number(this.lighting!.spot.visible && this.lighting!.spot.castShadow && this.lighting!.spot.shadow.autoUpdate),
          preset: this.lighting!.preset,
        }
      : null;
  }
  /** E25 light field of the loaded scene (E27 transients hook in here). */
  get lightField() {
    return this.lighting?.field ?? null;
  }
  /** E25 light field: layout pools plus per-frame vehicle lamps and the survivor aura, one pass before the scene. */
  private updateLights(): void {
    const metro = this.world.missions?.state.l6;
    // L6 closes Northgate after the escort exits. L7 reuses the same authored
    // exit as its starting doorway, so its gate must remain swung clear.
    if (metro) this.districts?.northgate(metro.gateAt > 0);
    else if (this.world.districts?.composition.tier === 6) this.districts?.northgate(false);
    const lighting = this.lighting;
    if (!lighting) return;
    lighting.lamps.state = this.world.lightPower;
    lighting.lamps.update();
    if (this.world.lightPower) lighting.field.syncPower(id => this.world.lightPower!.isOn(id));
    let flashlight: ReturnType<typeof footprint> | null = null;
    const field = lighting.field,
      hero = this.character?.visible && this.world.entities.get(1) ? this.character.position : null;
    // L6 keeps its mission state on the exterior apron after selecting the shared
    // L6 night key. Only the underground preset owns the emergency-darkness grade.
    lighting.subwayDarkness.value = lighting.preset === 'L6-subway' ? 1 : 0;
    const loadout = this.world.combat?.runner.loadout;
    // PO 2026-11-19 ("the machine gun has a light ... let the gun show this light"): the L10 rifle carries a torch whose
    // beam leaves the drawn lens along the barrel, under the existing L10 gate.
    const rifleTorch =
      this.world.scenario === 'L10' &&
      !this.world.missions?.state.states['cure-released'] &&
      !this.world.mountedGun?.mounted &&
      loadout?.current(loadout.state.selectedSide).id === 'weapon.assault-rifle';
    this.actions?.showRifleTorch(rifleTorch);
    this.character?.showHeadlamp(!!metro?.flashlight, !!metro);
    lighting.headlampOn.value = metro?.flashlight || rifleTorch ? 1 : 0;
    // Q-303: the L6 beam follows the drawn head (WASD + mouse aim turns the body to the cursor while it moves elsewhere).
    // The L10 torch follows the drawn gun instead: its lens and barrel heading come from the held rifle's posed transform.
    const headlampYaw = (this.character?.visible ? this.character.headYaw() : null) ?? this.world.entities.get(1)?.transform.yaw ?? 0;
    const torch = rifleTorch ? (this.actions?.rifleTorchBeam(this.torchLens, this.torchAim) ?? false) : false;
    if (torch) lighting.headlampAim.value.copy(this.torchAim);
    else lighting.headlampAim.value.set(Math.cos(headlampYaw), -Math.sin(headlampYaw));
    if (hero) lighting.hero.value.copy(hero);
    else lighting.hero.value.set(0, -100, 0);
    lighting.setPlayerSmoke(!!hero && (this.world.combat?.effects.inSmoke(hero) ?? false));
    if (field.active) {
      const aura = timeOfDayPresets[lighting.preset].aura ?? 0;
      if (hero && aura > 0) field.push(auraLight(hero.x, hero.z, aura));
      if (hero && (this.world.missions?.state.l6?.flashlight || torch)) {
        // Same colour/intensity/range/angle as the worn headlamp's beam; only the origin (the lens) and the
        // heading (the barrel) change. The -0.3 slope keeps the pool on the ground ahead in every gun pose.
        if (torch)
          flashlight = footprint({
            type: 'spot',
            color: 'light_led_white',
            intensity: 9,
            range: 18,
            angle: 48,
            flicker: 'none',
            shadow: 'hero',
            position: [this.torchLens.x, this.torchLens.y, this.torchLens.z],
            direction: [this.torchAim.x, -0.3, this.torchAim.y],
          });
        else
          flashlight = footprint({
            type: 'spot',
            color: 'light_led_white',
            intensity: 9,
            range: 18,
            angle: 48,
            flicker: 'none',
            shadow: 'hero',
            position: [hero.x, hero.y + 1, hero.z],
            direction: [Math.cos(headlampYaw), -0.3, -Math.sin(headlampYaw)],
          });
        flashlight.id = 'headlamp';
        field.push(flashlight);
      }
      if (metro && lighting.preset === 'L6-subway')
        for (const entry of l6Entries) {
          const door = l6Doors[entry.door];
          field.push(
            footprint({
              type: 'point',
              color: entry.door % 2 ? 'light_neon_blue' : 'light_siren_red',
              intensity: 2,
              range: 2.3,
              flicker: 'damaged',
              position: [door.x, 2.4, door.z],
              direction: [0, -1, 0],
            }),
          );
        }
      const sam = this.world.missions?.state.l5?.survivors.find(r => r.key === 'sam');
      const bus = this.world.missions?.def.anchors['l5-ring-sam'];
      if (sam?.status === 'hidden' && bus && this.world.tick % 90 < 45) {
        field.push(
          footprint({
            type: 'point',
            color: 'light_led_white',
            intensity: 8,
            range: 5,
            flicker: 'none',
            shadow: 'none',
            position: [bus.x, 1.2, bus.z],
            direction: [0, -1, 0],
          }),
        );
      }
      this.vehicles?.pushLights(
        field,
        aura,
        timeOfDayPresets[lighting.preset].headlightBeams
          ? (position, direction, length, angle, colour) => lighting.practicalEffects.pushBeam(position, direction, length, angle, colour)
          : undefined,
      );
      // Pickups keep a small cool glint pool so loot stays findable in the dark.
      for (const entity of this.world.entities.iterate())
        if (entity.pickup && !entity.hidden && !('collected' in entity.pickup && entity.pickup.collected))
          field.push(pickupLight(entity.transform.x, entity.transform.z));
    }
    const shadowFocus = hero ?? this.view.focus;
    lighting.setHeroLight(
      field.active ? (field.heroAt(shadowFocus.x, shadowFocus.z) ?? flashlight) : null,
      shadowFocus,
      this.world.tick / 60,
    );
    this.districts?.accents?.update(this.world.tick / 60);
    // Northgate begins on a raised road: sea-level attenuation left the truck
    // body dark even beside its lantern. Other presets retain their baseline.
    field.groundHeight.value =
      this.world.scenario === 'L7' ? (this.world.districts?.groundHeight(this.view.focus.x, this.view.focus.z) ?? 0) : 0;
    field.update(this.view.focus.x, this.view.focus.z, this.world.tick / 60);
    field.render(this.renderer);
  }
  async prepareCharacterVariant(): Promise<void> {
    if (this.world.scenario === 'L1' && this.missionHidden) return;
    const variant = this.world.entities.get(1)?.survivor?.variant;
    if (variant && this.character && (await this.character.readyVariant(variant))) await this.warmHidden(this.character);
  }
  async ready(): Promise<void> {
    await this.warming;
    await this.prepareCharacterVariant();
    // Once a test has begun the mission, snapshots/heap checks settle the same streamed
    // residency on every load. A briefing snapshot waits only for its visible assets.
    if (__QA_HOOKS__ && this.params.get('test') === '1' && this.world.missions?.state.phase !== 'briefing') await this.preparation;
    this.accessories?.begin();
    this.districts?.updateLods(this.view);
    this.crowd?.update(this.view);
    this.npcs?.update(this.camera, 1, this.view.lodCamera);
    this.accessories?.finish();
    if (this.world.destruction) this.districts?.syncDestruction(this.world.destruction);
    await Promise.all([
      this.districts?.ready(),
      this.crowd?.ready(),
      this.npcs?.ready(),
      this.vehicles?.ready(),
      this.entityAssets?.ready(),
      this.interactions?.synchronize(),
      this.syncMountedGun(),
    ]);
    if (this.world.destruction) this.districts?.syncDestruction(this.world.destruction);
    while (this.panoramaWarmup && !this.panoramaWarmup.done) {
      this.panoramaWarmup.step();
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    }
    corpseLayout(this.world).settleAll();
    // Tier loads chain (LOD1 stand-in, then LOD0) and each step is requested by the next partition: settle them, so a snapshot
    // never shows a building drawn from a stand-in mesh (lod-pop: the first Scene Lab frame showed crude LOD2 shapes).
    for (let i = 0; i < 6 && this.districts?.placeholderDraws().length; i++) {
      this.districts.updateLods(this.view);
      await this.districts.ready();
    }
  }
  /** Same-district transitions reuse decoded prototypes; leaving the district retires the cache. */
  reset(nextDistricts?: string): void {
    this.panoramaWarmup?.cancel();
    this.panoramaWarmup = undefined;
    this.panoramaStaged = false;
    this.scenePrepared = false;
    for (const stop of this.cameraStops) stop();
    this.cameraStops = [];
    this.cameraSnap = false;
    if (this.shutter) {
      this.shutter.removeFromParent();
      this.shutter.traverse(o => {
        if (o instanceof Mesh) o.geometry.dispose();
      });
      this.shutter = null;
    }
    this.probes?.reset();
    const retain = !!nextDistricts && nextDistricts === this.resourceDistricts;
    this.weatherPowerRevision = 0;
    if (this.weather) {
      this.scene.remove(this.weather);
      this.weather.dispose();
      this.weather = null;
    }
    this.playSeconds = 0;
    this.generation++;
    this.pendingPreparation = null;
    this.preparation = null;
    this.epiloguePrepared = null;
    this.warming = null;
    if (this.background) {
      loadGate.setPaced(true);
      loadGate.background = true;
    } else loadGate.setPaced(false);
    this.contactShadows?.removeFromParent();
    this.contactShadows?.dispose();
    this.contactShadows = null;
    if (this.npcs) {
      this.scene.remove(this.npcs);
      this.npcs.dispose();
      this.npcs = null;
    }
    if (this.labAccident) {
      this.scene.remove(this.labAccident.column);
      this.labAccident.dispose();
      this.labAccident = null;
    }
    // The window callbacks retain L1's meshes and their loading closure. Leaving
    // this owner alive after L1 pins the retired district through later levels.
    this.labWindows?.dispose();
    this.labWindows = null;
    if (this.vfx) {
      this.scene.remove(this.vfx);
      this.vfx.dispose();
      this.vfx = null;
    }
    if (this.vehicleFeedback) {
      this.scene.remove(this.vehicleFeedback);
      this.vehicleFeedback.dispose();
      this.vehicleFeedback = null;
    }
    this.missionUI?.reset();
    this.cinematicId = null;
    if (this.marker) {
      this.scene.remove(this.marker);
      this.marker.dispose();
      this.marker = null;
    }
    if (this.fixtureProps) {
      this.scene.remove(this.fixtureProps);
      this.fixtureProps.dispose();
      this.fixtureProps = null;
    }
    if (this.interactions) {
      this.scene.remove(this.interactions);
      this.interactions.dispose();
      this.interactions = null;
    }
    if (this.mountedGunView) {
      this.scene.remove(this.mountedGunView);
      this.mountedGunView.dispose();
      this.mountedGunView = null;
    }
    if (this.militaryPerimeter) {
      this.militaryPerimeter.removeFromParent();
      this.militaryPerimeter.dispose();
      this.militaryPerimeter = null;
    }
    if (this.entityAssets) {
      this.scene.remove(this.entityAssets);
      this.entityAssets.dispose();
      this.entityAssets = null;
    }
    if (this.vehicles) {
      this.scene.remove(this.vehicles);
      this.vehicles.dispose();
      this.vehicles = null;
    }
    if (this.l2Props) {
      this.scene.remove(this.l2Props);
      this.l2Props.dispose();
      this.l2Props = null;
    }
    if (this.l3Props) {
      this.scene.remove(this.l3Props);
      this.l3Props.dispose();
      this.l3Props = null;
    }
    if (this.l8Landings) {
      this.scene.remove(this.l8Landings);
      this.l8Landings.dispose();
      this.l8Landings = null;
    }
    if (this.l8Gates) {
      this.scene.remove(this.l8Gates);
      this.l8Gates.dispose();
      this.l8Gates = null;
    }
    if (this.l10Perimeter) {
      this.scene.remove(this.l10Perimeter);
      this.l10Perimeter.dispose();
      this.l10Perimeter = null;
    }
    if (this.l9Props) {
      this.scene.remove(this.l9Props);
      this.l9Props.dispose();
      this.l9Props = null;
    }
    if (this.bicycle) {
      this.scene.remove(this.bicycle);
      this.bicycle.dispose();
      this.bicycle = null;
    }
    if (this.postFx) {
      this.postFx.dispose();
      this.retiredPostFx = this.postFx.diagnostics();
    }
    this.postFx = null;
    this.dofEnabled = false;
    for (const district of this.preparedDistrictViews.values()) {
      this.scene.remove(district);
      district.dispose();
    }
    if (this.districts && !this.preparedDistrictViews.has(this.districts.world)) {
      this.scene.remove(this.districts);
      this.districts.dispose();
    }
    this.preparedDistrictViews.clear();
    this.districts = null;
    this.courier.reset();
    pickBodies.reset();
    if (this.healthBars) {
      this.healthBars.removeFromParent();
      this.healthBars.dispose();
      this.healthBars = null;
    }
    if (this.accessories) {
      this.scene.remove(this.accessories);
      this.accessories.dispose();
      this.accessories = null;
    }
    this.endingView?.dispose();
    this.endingView = null;
    this.panoramaHidden.clear();
    if (this.crowd) {
      this.scene.remove(this.crowd);
      this.crowd.dispose();
      this.crowd = null;
    }
    if (this.crowdRegistry) {
      void this.crowdRegistry.dispose();
      this.crowdRegistry = null;
    }
    if (this.actions) {
      this.scene.remove(this.actions);
      this.actions.dispose();
      this.actions = null;
    }
    if (this.character) {
      this.scene.remove(this.character);
      this.character.dispose();
      this.character = null;
    }
    if (this.labView) {
      this.scene.remove(this.labView);
      this.labView.dispose();
      this.labView = null;
    }
    if (this.materials !== this.districtResources?.materials) this.materials?.dispose();
    this.materials = null;
    if (this.lighting === this.districtResources?.lighting)
      this.scene.remove(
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
    this.occlusion.reset();
    this.scene.fog = null;
    this.scene.backgroundNode = null;
    this.scene.background = new Color('#293447');
    this.renderer.shadowMap.enabled = false;
    if (this.courierMark) {
      this.scene.remove(this.courierMark);
      this.courierMark.traverse(node => {
        if (!(node instanceof Mesh)) return;
        node.geometry.dispose();
        for (const material of Array.isArray(node.material) ? node.material : [node.material]) material.dispose();
      });
    }
    for (const mesh of this.meshes) {
      this.scene.remove(mesh);
      mesh.geometry.dispose();
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material])
        if (!(material instanceof PaletteMaterial)) material.dispose();
    }
    this.meshes.length = 0;
    this.cube = null;
    this.destination = null;
    this.courierMark = null;
    if (this.wireframe) {
      this.scene.remove(this.wireframe.lines);
      this.wireframe.dispose();
      this.wireframe = null;
    }
    this.renderer.releaseLevelCaches();
  }
  /** Newly spawned E11 objects are loaded before screenshot/shader readiness resolves. */
  async synchronizeInteractions(): Promise<void> {
    await this.interactions?.synchronize();
  }
  dispose(): void {
    this.reset();
    this.environment?.dispose();
    this.environment = undefined;
    this.missionUI?.dispose();
    this.missionUI = null;
    window.removeEventListener('resize', this.resize);
    this.probes?.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.flashOverlay.remove();
  }
}
