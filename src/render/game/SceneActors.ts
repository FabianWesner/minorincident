import { courierClimb, filmStage } from '../filmStage';
import { action } from '../../data/actions/catalog';
import { walkingSurface } from '../GroundField';
import type { VfxSettings } from '../vfx/effects/shared';
/** Actor and effect view construction, presentation, diagnostics and resource lifecycle for the active scene. */
import type { RenderSettings } from './renderSettings';
import type { RenderProbes } from '../RenderProbes';
import { Color } from 'three/webgpu';
import { PaletteMaterial } from '../PaletteMaterial';
import type { PhysicsWireframe } from '../PhysicsWireframe';
import type { SceneDistricts } from './SceneDistricts';
import { lerp } from '../../core/maths';
import { Vfx } from '../vfx/Vfx';
import type { CourierPresenter } from '../characters/CourierPresenter';
import type { carTransitionPose } from '../characters/carTransition';
import type { LevelView } from '../levelView';
import type { LevelSceneViews } from './LevelSceneViews';
import type { Occlusion } from '../Occlusion';
import type { MissionUI } from '../../ui/MissionUI';
import { ObjectiveMarker } from '../ObjectiveMarker';
import { pickBodies } from '../characters/PickBodies';
/** Per-level actor view resources, shared actor loading and character resource disposal. */
import {
  Mesh,
  Group,
  Shape,
  ShapeGeometry,
  RingGeometry,
  MeshBasicNodeMaterial,
  type Scene,
  type PerspectiveCamera,
  type Object3D,
  Vector3,
} from 'three/webgpu';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { QualityTier } from '../../core/Quality';
import type { LevelViewConfig } from '../../presentation/levelPresentation';
import { stepShare } from '../characters/film/figureViews';
import { viewProbes } from '../../presentation/ViewQa';
import type { View } from '../View';
import type { Renderer } from '../Renderer';
import type { Materials } from '../Materials';
import { AssetRegistry } from '../assets/registry';
import { CrowdAccessories } from '../characters/CrowdAccessories';
import { NpcView } from '../npc/NpcView';
import { EntityAssets } from '../EntityAssets';
import { ActionView } from '../ActionView';
import { CrowdView } from '../CrowdView';
import { HealthBars } from '../HealthBars';
import { PropFixtureView } from '../PropFixtureView';
import { InteractionView } from '../InteractionView';
import { VehicleView } from '../VehicleView';
import { BicycleView } from '../BicycleView';
import type { ContactShadows } from '../ContactShadows';
import { MountedGunView } from '../MountedGunView';
import { VehicleGunView } from '../VehicleGunView';
import { VehicleFeedback } from '../vfx/VehicleFeedback';
import type { CharacterView } from '../characters/CharacterView';
import type { Lookdev } from '../../debug/Lookdev';
interface ActorHost {
  readonly probes: RenderProbes | null;
  advance(seconds: number): void;
  update(alpha: number): void;
  readonly districtScene: SceneDistricts;
  readonly vfxSettings: VfxSettings;
  setVfx(vfx: Vfx | null): void;
  resetStoryCamera(): void;
  readonly courier: CourierPresenter;
  readonly vfx: Vfx | null;
  readonly levelScene: LevelSceneViews;
  readonly playerPosition: Vector3;
  readonly occlusion: Occlusion;
  readonly missionUI: MissionUI | null;
  readonly missionHidden: boolean;
  readonly meshes: Mesh[];
  readonly hideCourier: boolean | undefined;
  readonly hideCrowd: boolean | undefined;
  readonly world: SimWorld;
  readonly scene: Scene;
  readonly view: View;
  readonly camera: PerspectiveCamera;
  readonly quality: QualityTier;
  readonly materials: Materials | null;
  readonly scenePrepared: boolean;
  readonly barScene: Scene;
  readonly renderer: Renderer;
  readonly aimCone: boolean;
  ground(x: number, z: number): number | null;
  config(): LevelViewConfig;
  warmHidden(batch: Object3D): Promise<void>;
  /** Unqueued hidden compile for a few objects waiting to be shown (SceneWarmup.hiddenNow; `whole`: one slice). */
  warmNow(batch: Object3D, whole?: boolean): Promise<void>;
}
export class SceneActors {
  boardingRoute: import('../characters/carTransition').BoardingRoute = [];
  passengerAttention: ReadonlySet<number> = new Set();
  heroStages: ReadonlyMap<number, import('../levelView').StagedHero> = new Map();
  wireframe: PhysicsWireframe | null = null;
  private readonly flameOrigin = new Vector3();
  marker: ObjectiveMarker | null = null;
  markerPresentation: import('../levelView').LevelMarkerPresentation | undefined;
  constructor(private readonly host: ActorHost) {}
  vehicles: VehicleView | null = null;
  bicycle: BicycleView | null = null;
  actions: ActionView | null = null;
  contactShadows: ContactShadows | null = null;
  crowd: CrowdView | null = null;
  crowdRegistry: AssetRegistry | null = null;
  healthBars: HealthBars | null = null;
  npcs: NpcView | null = null;
  fixtureProps: PropFixtureView | null = null;
  interactions: InteractionView | null = null;
  entityAssets: EntityAssets | null = null;
  mountedGunView: MountedGunView | null = null;
  vehicleGunView: VehicleGunView | null = null;
  vehicleFeedback: VehicleFeedback | null = null;
  destination: Mesh | null = null;
  courierMark: Group | null = null;
  cube: Mesh | null = null;
  character: CharacterView | null = null;
  accessories: CrowdAccessories | null = null;
  labView: Lookdev | null = null;
  start(character: Promise<unknown>): Promise<unknown> {
    // A level draws these same skinned people healthy and infected. Parse each exact
    // model/LOD once; both views get independent rig clones and share its atlas.
    const registry = (this.crowdRegistry ??= new AssetRegistry(event => this.crowd?.logs.push(event), {
      materials: this.host.materials!,
      textureSize: this.host.quality === 'low' ? 512 : 1024,
      albedoFigures: true,
    }));
    this.accessories = new CrowdAccessories(this.host.materials!);
    this.host.scene.add(this.accessories);
    // A level begins its mission before loading actors. Its initial batches still
    // belong to the full scene warm-up below, rather than the serialized
    // gameplay streaming queue (which otherwise compiles them twice).
    if (this.host.world.systems.npcs && this.host.materials) {
      this.npcs = new NpcView(
        this.host.world,
        this.host.materials,
        this.accessories,
        batch => (this.host.scenePrepared ? this.host.warmHidden(batch) : Promise.resolve()),
        registry,
        this.host.quality,
      );
      this.npcs.heroStages = this.heroStages;
      const { platform, steps } = this.host.config().district;
      this.npcs.street = walkingSurface(
        this.host.ground,
        (x, z) => {
          const ground = this.host.world.systems.districts?.groundHeight(x, z) ?? 0;
          if (!platform || Math.abs(x - platform.x) > platform.halfX || Math.abs(z - platform.z) > platform.halfZ) return ground;
          return Math.max(ground, platform.topM);
        },
        steps,
      );
    }
    if (this.character)
      this.entityAssets = new EntityAssets(
        this.host.world,
        this.host.quality === 'low',
        this.host.materials!,
        this.host.config().actors.modelAssets,
        batch => (this.host.scenePrepared ? this.host.warmNow(batch) : Promise.resolve()),
      );
    if (this.host.world.systems.combat && this.character) {
      this.actions = new (viewProbes.figures?.ActionView ?? ActionView)(
        this.host.world,
        this.character,
        this.host.materials!,
        this.host.renderer,
        () => this.host.courier.stage,
      );
      this.actions.ground = this.host.ground;
      this.actions.showCone = this.host.aimCone;
    }
    if (this.character && this.host.world.systems.combat) {
      this.crowd = new (viewProbes.figures?.CrowdView ?? CrowdView)(this.host.world, this.host.quality === 'low', this.host.materials!, this.accessories, registry);
      this.healthBars = new HealthBars(
        this.host.world,
        bounds => this.character?.healthBarBounds(bounds) ?? false,
        out => this.npcs?.companionHead(out) ?? false,
      );
      this.host.barScene.add(this.healthBars);
    }
    if (this.host.world.systems.props && !this.host.world.systems.districts && this.host.materials) {
      this.fixtureProps = new PropFixtureView(this.host.world, this.host.materials);
      this.host.scene.add(this.fixtureProps);
    }
    if (this.host.world.systems.interactables && this.host.materials) {
      this.interactions = new InteractionView(
        this.host.world,
        this.host.materials,
        this.host.view,
        this.host.quality === 'low',
        this.host.levelScene.interactionObjectFactory(),
      );
      this.host.scene.add(this.interactions);
    }
    if (this.host.world.systems.vehicles?.cars.size && this.host.materials) {
      this.vehicles = new VehicleView(this.host.world, this.host.materials, this.host.view, this.host.quality === 'low', (entity, model) =>
        this.host.levelScene.vehicleDamageModel(entity, model),
      );
      this.vehicles.ground = this.host.ground;
      this.vehicles.warmBatch = (batch, whole) => (this.host.scenePrepared ? this.host.warmNow(batch, whole) : Promise.resolve());
    }
    if (this.host.world.systems.vehicles?.bicycle.entity && this.host.materials) {
      this.bicycle = new BicycleView(this.host.world, this.host.materials, this.host.quality === 'low');
      this.bicycle.ground = this.host.ground;
    }
    if (this.npcs) this.npcs.sidecarSeat = out => this.bicycle?.sidecarSeatWorld(out) ?? false;
    const actions = this.actions;
    if (this.crowd) {
      this.crowd.street = this.npcs?.street;
      this.crowd.warmBatch = batch => (this.host.scenePrepared ? this.host.warmHidden(batch) : Promise.resolve());
    }
    return Promise.all([
      this.accessories.init(),
      this.npcs?.init(this.host.camera),
      this.entityAssets?.init(this.host.view),
      actions ? character.then(() => actions.init()) : undefined,
      this.crowd?.init(this.host.view),
      this.interactions?.synchronize(),
      this.vehicles?.load(),
      this.bicycle?.load(),
    ]);
  }
  disposeCharacterViews(between: () => void): void {
    if (this.healthBars) {
      this.healthBars.removeFromParent();
      this.healthBars.dispose();
      this.healthBars = null;
    }
    if (this.accessories) {
      this.host.scene.remove(this.accessories);
      this.accessories.dispose();
      this.accessories = null;
    }
    between();
    if (this.crowd) {
      this.host.scene.remove(this.crowd);
      this.crowd.dispose();
      this.crowd = null;
    }
    if (this.crowdRegistry) {
      void this.crowdRegistry.dispose();
      this.crowdRegistry = null;
    }
    if (this.actions) {
      this.host.scene.remove(this.actions);
      this.actions.dispose();
      this.actions = null;
    }
    if (this.character) {
      this.host.scene.remove(this.character);
      this.character.dispose();
      this.character = null;
    }
    if (this.labView) {
      this.host.scene.remove(this.labView);
      this.labView.dispose();
      this.labView = null;
    }
  }
  /** Hollow, paired chevrons read as a small game-world pin. They sit just
   * above the courier and render over bodies, but only while a body volume
   * crosses the camera view to her. Scale with camera distance to hold a
   * steady screen size across zooms. Also the move-destination ring. */
  addCourierMarkers(): void {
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
    this.host.scene.add(this.courierMark);
    const material = new MeshBasicNodeMaterial({ color: '#64ffce', depthWrite: false, depthTest: false });
    material.name = 'keep_moveMarker';
    this.destination = new Mesh(new RingGeometry(0.22, 0.32, 32), material);
    this.destination.renderOrder = 10;
    this.destination.rotation.x = -Math.PI / 2;
    this.destination.visible = false;
    this.host.meshes.push(this.destination);
    this.host.scene.add(this.destination);
  }
  /** Waits for the actor views and adds them in the established scene order. */
  async assembleActors(actors: Promise<unknown> | null): Promise<void> {
    await (actors ?? this.start(Promise.resolve()));
    if (this.npcs) this.host.scene.add(this.npcs);
    if (this.entityAssets) this.host.scene.add(this.entityAssets);
    if (this.actions) {
      this.actions.update();
      this.host.scene.add(this.actions);
    }
    if (this.host.world.systems.missions) {
      this.marker = new ObjectiveMarker(this.host.world);
      this.host.scene.add(this.marker); /* Survivors are found by their sounds; the search spots keep their trigger but draw no ring. */
    }
    if (this.crowd) this.host.scene.add(this.crowd);
    if (this.vehicles) this.host.scene.add(this.vehicles);
    if (this.bicycle) this.host.scene.add(this.bicycle);
    await this.host.levelScene.add('actors');
  }
  syncMountedGun(alpha = 1): Promise<void> | undefined {
    const gun = this.host.world.systems.mountedGun;
    // The finale gun follows the existing predictive chunk ring; R1 does not fetch an R7 weapon mesh.
    if (!gun || (this.host.world.systems.chunks && !this.host.world.systems.chunks.resident(gun.placement.x, gun.placement.z))) {
      if (this.mountedGunView) {
        this.mountedGunView.dispose();
        this.mountedGunView = null;
      }
      return undefined;
    }
    if (!this.mountedGunView && this.host.materials) {
      this.mountedGunView = new MountedGunView(
        this.host.world,
        this.host.quality === 'low',
        this.host.materials,
        this.host.renderer,
        model => this.host.warmHidden(model),
      );
      this.host.scene.add(this.mountedGunView);
    }
    this.mountedGunView?.update(alpha, this.host.view.streetLevel ? this.host.view.eye : undefined);
    return this.mountedGunView?.ready();
  }
  /** The driver-fired roof gun of a vehicle (world.vehicleGun), parented to the drawn hull. */
  syncVehicleGun(): Promise<void> | undefined {
    if (!this.host.world.systems.vehicleGun) {
      this.vehicleGunView?.dispose();
      this.vehicleGunView = null;
      return undefined;
    }
    if (!this.vehicleGunView && this.host.materials)
      this.vehicleGunView = new VehicleGunView(
        this.host.world,
        this.host.quality === 'low',
        this.host.materials,
        this.host.renderer,
        id => this.vehicles?.model(id),
        undefined,
        model => this.host.warmHidden(model),
        () => this.host.camera,
      );
    if (this.vehicleGunView && !this.vehicleGunView.cab.parent) this.host.scene.add(this.vehicleGunView.cab);
    this.vehicleGunView?.update();
    return this.vehicleGunView?.ready();
  }
  private filmCar: ReturnType<typeof carTransitionPose> = null;
  private filmMark?: { x: number; z: number; yaw: number };
  /** Courier figure (bike, car transition, ending pose), the dev cube and the Scene Lab stand-in. */
  presentCourier(alpha: number, carPose: ReturnType<typeof carTransitionPose>): void {
    const current = this.host.world.entities.get(1)?.transform,
      previous = this.host.world.previousPlayer;
    const survivor = this.host.world.entities.get(1)?.survivor;
    if (!this.bicycle && this.host.world.systems.vehicles?.bicycle.entity && this.host.materials) {
      this.bicycle = new BicycleView(this.host.world, this.host.materials, this.host.quality === 'low');
      this.bicycle.ground = this.host.ground;
      this.host.scene.add(this.bicycle);
    }
    this.bicycle?.update(this.host.camera, alpha, this.host.view); // Sample one bike frame for its saddle, lean and rider.
    if (this.character && current && survivor) {
      const eye = this.host.view.eye ? this.host.camera : undefined;
      const slots = eye && this.host.world.systems.combat?.runner.loadout;
      this.character.setSight(eye, !!slots && action(slots.current(slots.state.selectedSide).id).category === 'melee');
      this.host.courier.present(
        this.character,
        survivor,
        this.bicycle,
        this.host.vfx,
        carPose,
        alpha,
        this.host.camera.aspect,
        this.npcs?.street,
      );
    }
    const climb = courierClimb(this.host.world);
    if (this.character && climb) {
      const bend = Math.min(0.65, climb);
      this.character.carStep(bend);
      this.character.position.y += climb - bend * 0.28;
    } else if (this.character && carPose) {
      this.character.position.set(carPose.x, carPose.y, carPose.z);
      // A short knee/torso compression reads as boarding and a landing without altering the sim capsule.
      this.character.carStep(carPose.crouch);
      this.character.position.y -= carPose.crouch * 0.18;
    }
    const rosaCourier = this.host.levelScene.list.reduce<ReturnType<NonNullable<LevelView['courierPose']>>>(
      (pose, view) => pose ?? view.courierPose?.(),
      undefined,
    );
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
    if (this.labView && current && !this.crowd) {
      this.labView.player.position.set(
        lerp(previous?.x ?? current.x, current.x, alpha),
        current.y - 0.5,
        lerp(previous?.z ?? current.z, current.z, alpha),
      );
      this.labView.player.rotation.y = current.yaw;
      this.host.playerPosition.copy(this.labView.player.position);
      this.host.occlusion.update(this.host.camera, this.host.playerPosition, 0, this.labView.playerMeshes);
    }
    if (this.character) {
      const { world, view, hideCourier } = this.host,
        // A passenger is out of the world, but not out of a film that gives her a part.
        out = world.entities.get(1)?.hidden && !filmStage(world).roles.has(1);
      this.character.visible = !hideCourier && !view.hideBody && (carPose ? carPose.visible : !out);
      if (viewProbes.figures) {
        this.filmCar = carPose;
        this.filmMark = rosaCourier;
      }
    }
  }
  /** Vehicles, level props views, markers, crowds, pickups, interactions and NPCs. */
  updateEntityViews(alpha: number): void {
    if (this.crowd) this.crowd.visible = !this.host.hideCrowd;
    if (!this.vehicles && this.host.world.systems.vehicles?.cars.size && this.host.materials) {
      this.vehicles = new VehicleView(this.host.world, this.host.materials, this.host.view, this.host.quality === 'low', (entity, model) =>
        this.host.levelScene.vehicleDamageModel(entity, model),
      );
      this.vehicles.ground = this.host.ground;
      this.vehicles.warmBatch = (batch, whole) => (this.host.scenePrepared ? this.host.warmNow(batch, whole) : Promise.resolve());
      this.host.scene.add(this.vehicles);
    }
    if (this.vehicles) this.vehicles.passengerAttention = this.passengerAttention;
    this.vehicles?.update(alpha);
    this.interactions?.beginPresentations();
    this.markerPresentation = undefined;
    for (const view of this.host.levelScene.list) if (view.stage !== 'early') view.update?.(alpha);
    if (this.actions) this.actions.visible = !this.host.world.entities.get(1)?.hidden;
    const {
      hidden: markerShot = this.host.view.storyShot,
      scale: markerScale = 1,
      hideMarker = false,
      throughWalls = false,
      ring = undefined,
    } = this.markerPresentation ?? {};
    this.marker?.update(markerShot, markerScale, { hidden: hideMarker || this.host.view.showingFilm, throughWalls, ring, street: this.host.view.streetLevel && !!this.host.view.look });
    if (!this.host.missionHidden) this.host.missionUI?.update(this.host.camera, innerWidth, innerHeight, markerShot, this.host.view.filmOverlay, this.host.view.captionAside, this.host.view.filmLine, this.host.view.talkLeft);
    pickBodies.begin();
    this.accessories?.begin();
    // Sample moving coaches before the film crowd solves who sits in them.
    const { figures } = viewProbes;
    const coach = figures ? this.entityAssets : undefined;
    coach?.update(alpha);
    if (figures && this.character) {
      const { world, view, hideCourier, courier } = this.host;
      this.mountedGunView?.update(alpha, view.streetLevel ? view.eye : undefined);
      figures.presentCourier(this.character, !!(hideCourier || view.hideBody),
        courier.stage, this.bicycle, {
          world, alpha, tooNear: view.hideBody && !world.entities.get(1)?.hidden, streetEyes: view.streetLevel && !!view.eye, glance: view.eye?.glance, steps: view.streetLevel ? stepShare(view) : 0, camera: this.host.camera, gun: this.mountedGunView ?? undefined, vehicles: this.vehicles, car: this.filmCar, coach: coach?.courierSeat() ?? undefined, mark: this.filmMark,
        });
    }
    this.crowd?.update(this.host.view, alpha);
    this.actions?.update();
    if (!coach) this.entityAssets?.update(alpha);
    this.syncMountedGun(alpha);
    this.syncVehicleGun();
    this.interactions?.update(this.host.camera);
    if (this.npcs) this.npcs.filming = !!this.host.view.showingFilm;
    this.npcs?.update(this.host.camera, alpha, this.host.view.lodCamera);
    this.contactShadows?.update(alpha, this.npcs, this.character);
    this.accessories?.finish();
  }
  createVfx(materials: Materials): void {
    this.vehicleFeedback = new VehicleFeedback(materials, () => this.host.world.entities.restoreEpoch);
    pickBodies.epochs = () => this.host.world.entities.restoreEpoch;
    this.host.scene.add(this.vehicleFeedback);
    this.host.setVfx(
      new Vfx(this.host.world, {
        streetLevel: () => this.host.view.streetLevel,
        sight: () => this.host.view.streetLevel && this.host.view.eye ? this.host.camera : undefined,
        riderShot: (direction, launch) => this.actions?.rider.fire(direction, launch),
        muzzle: (id, direction) => {
          const e = this.host.world.entities.get(id);
          if (id === 1 && this.host.world.systems.mountedGun?.mounted)
            return this.mountedGunView?.muzzle(direction) ?? this.host.world.systems.mountedGun.muzzle();
          const vehicleGun = this.host.world.systems.vehicleGun;
          if (id === 1 && vehicleGun?.manned() && vehicleGun.gun.spin > 0)
            return this.vehicleGunView?.muzzle(direction) ?? new Vector3().copy(vehicleGun.muzzle());
          if (id === 1 && e?.survivor && this.character && this.actions) {
            // Events precede the survivor action state; evaluate gait at this tick, then aim.
            this.character.position.set(e.transform.x, e.transform.y - 0.7, e.transform.z);
            this.character.update(e.survivor, this.host.world.tick, 1);
            this.actions.aimGun(direction);
            this.actions.update();
            return this.actions.muzzle(new Vector3());
          }
          if (e?.civilian && this.npcs) {
            if (e.civilian.ally?.weapon === 'hmg') {
              const mounted = this.host.districtScene.districts?.aimMachineGun(e.transform, direction);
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
          if (this.host.world.systems.vehicles?.cars.has(event.id)) this.vehicles?.feedback(event, enabled);
          else this.vehicleFeedback?.update(event, enabled);
        },
        vehicleBloodEnabled: enabled => {
          this.vehicles?.setBloodEnabled(enabled);
          this.vehicleFeedback?.setBloodEnabled(enabled);
        },
        clearGore: () => {
          this.crowd?.clearGore();
        },
        shake: strength => this.host.view.shake(strength),
        camera: () => this.host.camera,
        roll: strength => this.host.view.roll(strength),
        focus: () => this.host.view.focus,
        light: (x, z, hex, intensity, radius, ttl, flicker) => {
          const groundY = flicker ? this.host.world.systems.districts?.groundHeight(x, z) : undefined;
          return this.host.districtScene.lighting?.field?.addTransient({ x, z, groundY }, hex, intensity, radius, ttl, flicker) ?? null;
        },
        field: this.host.districtScene.lighting?.field ?? undefined,
        ambient: this.host.districtScene.lighting?.intensity,
        sunDirection: () => this.host.districtScene.lighting!.direction.value,
      }),
    );
    this.host.vfx!.set({ ...this.host.vfxSettings, quality: this.host.quality });
    this.host.scene.add(this.host.vfx!);
    this.crowd?.setGoreEnabled(this.host.vfx!.snapshot().enabled && this.host.vfx!.snapshot().gore === 'Full');
    this.host.courier.capture(this.host.world.entities.get(1)?.survivor);
  }
  /** First LOD/crowd/NPC/mounted-gun sync before the warm-up, so warmed buffers are the ones play uses. */
  async warmResidents(): Promise<void> {
    // Native soft-particle depth samplers must compile with the actual MSAA target
    // bound. The first update below warms those programs in their render context.
    this.host.districtScene.districts?.updateLods(this.host.view);
    this.crowd?.update(this.host.view);
    // Resolve the authored interaction radius before warming its buffers.
    // The first gameplay sync must not replace the torus that was just warmed.
    this.marker?.update();
    // Instantiate resident companions/escorts before warming. The companion
    // owns courier-depth materials that differ from its asset prototype, and
    // the first update can also request an escort model.
    this.npcs?.update(this.host.camera);
    await Promise.all([this.crowd?.ready(), this.npcs?.ready(), this.host.districtScene.districts?.ready()]);
    this.npcs?.update(this.host.camera);
    // The resident mounted gun used to load only in update()/screenshotReady(),
    // after the full warm-up. Its white vertex-colour mesh then linked on first
    // camera entry (especially low WebGL). Include it in the same loading pass.
    await this.syncMountedGun();
    this.mountedGunView?.update(1, this.host.view.streetLevel ? this.host.view.eye : undefined);
    await this.syncVehicleGun();
  }
  disposeActorViews(): void {
    this.contactShadows?.removeFromParent();
    this.contactShadows?.dispose();
    this.contactShadows = null;
    if (this.npcs) {
      this.host.scene.remove(this.npcs);
      this.npcs.dispose();
      this.npcs = null;
    }
    if (this.host.vfx) {
      this.host.scene.remove(this.host.vfx);
      this.host.vfx.dispose();
      this.host.setVfx(null);
    }
    if (this.vehicleFeedback) {
      this.host.scene.remove(this.vehicleFeedback);
      this.vehicleFeedback.dispose();
      this.vehicleFeedback = null;
    }
    this.host.missionUI?.reset();
    this.host.resetStoryCamera();
    if (this.marker) {
      this.host.scene.remove(this.marker);
      this.marker.dispose();
      this.marker = null;
    }
    if (this.fixtureProps) {
      this.host.scene.remove(this.fixtureProps);
      this.fixtureProps.dispose();
      this.fixtureProps = null;
    }
    if (this.interactions) {
      this.host.scene.remove(this.interactions);
      this.interactions.dispose();
      this.interactions = null;
    }
    if (this.mountedGunView) {
      this.host.scene.remove(this.mountedGunView);
      this.mountedGunView.dispose();
      this.mountedGunView = null;
    }
    this.vehicleGunView?.dispose();
    this.vehicleGunView = null;
    if (this.entityAssets) {
      this.host.scene.remove(this.entityAssets);
      this.entityAssets.dispose();
      this.entityAssets = null;
    }
    if (this.vehicles) {
      this.host.scene.remove(this.vehicles);
      this.vehicles.dispose();
      this.vehicles = null;
    }
    if (this.bicycle) {
      this.host.scene.remove(this.bicycle);
      this.bicycle.dispose();
      this.bicycle = null;
    }
  }
  clearSceneMeshes(): void {
    this.host.occlusion.reset();
    this.host.scene.fog = null;
    this.host.scene.backgroundNode = null;
    this.host.scene.background = new Color('#293447');
    this.host.renderer.shadowMap.enabled = false;
    if (this.courierMark) {
      this.host.scene.remove(this.courierMark);
      this.courierMark.traverse(node => {
        if (!(node instanceof Mesh)) return;
        node.geometry.dispose();
        for (const material of Array.isArray(node.material) ? node.material : [node.material]) material.dispose();
      });
    }
    for (const mesh of this.host.meshes) {
      this.host.scene.remove(mesh);
      mesh.geometry.dispose();
      for (const material of Array.isArray(mesh.material) ? mesh.material : [mesh.material])
        if (!(material instanceof PaletteMaterial)) material.dispose();
    }
    this.host.meshes.length = 0;
    this.cube = null;
    this.destination = null;
    this.courierMark = null;
    if (this.wireframe) {
      this.host.scene.remove(this.wireframe.lines);
      this.wireframe.dispose();
      this.wireframe = null;
    }
  }
  /** Newly spawned E11 objects are loaded before screenshot/shader readiness resolves. */
  settings(patch: RenderSettings): void {
    this.host.vfx?.set(patch);
    if (patch.gore !== undefined || patch.vfx !== undefined)
      this.crowd?.setGoreEnabled(this.host.vfx?.snapshot().enabled === true && this.host.vfx.snapshot().gore === 'Full');
    if (patch.colorblind !== undefined) this.host.vfxSettings.colorblind = patch.colorblind;
    if (patch.vfx !== undefined) this.host.vfxSettings.vfx = patch.vfx;
    if (patch.gore !== undefined) this.host.vfxSettings.gore = patch.gore;
    if (patch.flashReduction !== undefined) {
      this.host.vfxSettings.flashReduction = patch.flashReduction;
    }
    if (patch.quality !== undefined) this.host.vfxSettings.quality = patch.quality;
    if (patch.slowMotion !== undefined) this.host.vfxSettings.slowMotion = patch.slowMotion;
    if (patch.cameraShake !== undefined) {
      this.host.view.cameraShake = patch.cameraShake;
      this.host.advance(0);
    }
    if (patch.bloom !== undefined && this.host.districtScene.postFx)
      this.host.districtScene.postFx.bloomEnabled.value = Number(patch.bloom);
    if (patch.cheapDof !== undefined) {
      this.host.districtScene.dofEnabled = patch.cheapDof;
      this.host.districtScene.postFx?.setDof(this.host.districtScene.dofEnabled);
    }
    if (patch.timeOfDay !== undefined) this.host.districtScene.lighting?.set(patch.timeOfDay);
    if (patch.occludersVisible !== undefined) this.host.occlusion.visible = patch.occludersVisible;
    if (this.host.probes && patch.windowMask !== undefined) this.host.probes.windowMask = patch.windowMask;
    if (this.host.probes && patch.foliageMask !== undefined) this.host.probes.foliageMask = patch.foliageMask;
    if (patch.foliageReveal !== undefined) this.host.districtScene.districts?.setFoliageReveal(patch.foliageReveal);
    if (patch.interiorCullOff !== undefined && this.host.districtScene.districts)
      this.host.districtScene.districts.occlusion.interiorCullOff = patch.interiorCullOff;
    if (patch.seeThroughReference !== undefined && this.host.districtScene.districts)
      this.host.districtScene.districts.occlusion.seeThroughReference = patch.seeThroughReference;
    if (patch.seeThroughOff !== undefined && this.host.districtScene.districts)
      this.host.districtScene.districts.occlusion.seeThroughOff = patch.seeThroughOff;
    if (patch.foliageVisible !== undefined) this.host.districtScene.districts?.setFoliageVisible(patch.foliageVisible);
    if (this.host.probes && patch.idPass !== undefined) this.host.probes.idPass = patch.idPass;
    this.host.update(1);
  }
  labProbes() {
    return {
      gunMeshes: [...(this.actions?.gunMeshes() ?? []), ...(this.npcs?.gunMeshes() ?? [])],
      heldProps: this.npcs?.heldProps() ?? [],
      districts: this.host.districtScene.districts,
      character: this.character,
      npcs: this.npcs,
      bicycle: this.bicycle,
      vehicles: this.vehicles,
      drawnCorpses: () => [...(this.crowd?.drawnCorpses() ?? []), ...(this.npcs?.drawnCorpses() ?? [])],
      drawnPickups: () => this.interactions?.drawnPickups() ?? [],
    };
  }
}
