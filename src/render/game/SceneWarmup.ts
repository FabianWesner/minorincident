/** Bounded district warmup queues and complete scene preparation before the first visible frame. */
import { corpseLayout } from '../characters/CorpseLayout';
import type { SceneActors } from './SceneActors';
/** Shader warm-up and serialized hidden-batch compilation, retaining the current scene across asynchronous loads. */
import { Vector3, Mesh, InstancedMesh, type Scene, type PerspectiveCamera } from 'three/webgpu';
import { type LevelViewConfig } from '../../presentation/levelPresentation';
import type { SimWorld } from '../../sim/root/SimWorld';
import type { Renderer } from '../Renderer';
import type { Lighting } from '../Lighting';
import type { View } from '../View';
import type { CharacterView } from '../characters/CharacterView';
import type { Vfx } from '../vfx/Vfx';
import type { LevelView } from '../levelView';
import type { PostFx } from '../PostFx';
import type { VehicleView } from '../VehicleView';
import type { EntityAssets } from '../EntityAssets';
import type { HealthBars } from '../HealthBars';
import type { DistrictView } from '../DistrictView';
import { compileLanes, incrementalPreRender, preRender } from '../PreRenderer';
import { compileShadowMaps } from '../ShadowWarmup';
import { loadGate } from '../assets/loadGate';
import { intoCaptureTarget } from './SceneRenderFrame';
/** Meshes compiled per frame by `hiddenNow`. */
const hiddenNowLeaves = 2;
interface WarmupHost {
  readonly panoramaWarmup: ReturnType<typeof incrementalPreRender> | undefined;
  readonly actors: SceneActors;
  readonly renderer: Renderer;
  readonly scene: Scene;
  readonly camera: PerspectiveCamera;
  readonly lighting: Lighting | null;
  readonly view: View;
  readonly character: CharacterView | null;
  readonly vfx: Vfx | null;
  readonly levelViewList: LevelView[];
  readonly postFx: PostFx | null;
  readonly background: boolean;
  readonly loadProgress: ((completed: number, total: number) => void) | undefined;
  readonly vehicles: VehicleView | null;
  readonly entityAssets: EntityAssets | null;
  readonly world: SimWorld;
  readonly healthBars: HealthBars | null;
  readonly barScene: Scene;
  readonly generation: number;
  readonly districts: DistrictView | null;
  config(): LevelViewConfig;
  updateLights(): void;
  renderBars(): void;
}
export class SceneWarmup {
  constructor(private readonly host: WarmupHost) {}
  /** Compile every hidden variant of the loaded scene (infected/LOD/VFX/decay, both reveal graphs, the fire branch, the
   * Shadow sources) in its real HDR/MSAA pass behind the loading card, then restore the prewarmed objects. */
  async warmUp(cooperative: boolean, restorePrewarmed: () => void, corgiPrewarmed: boolean): Promise<void> {
    await loadGate.foreground(); // node builds cannot be sliced: never during the menus
    this.host.lighting?.update(this.host.view);
    // Compile against the gameplay light list. In particular W6 low disables
    // its city-wide moon pass here; warming with that sun still visible left
    // hidden blast pools cold until the first rocket.
    for (const view of this.host.levelViewList) view.lightRig?.();
    this.host.updateLights();
    // Include hidden infected/LOD/VFX/decay variants, and warm their actual HDR/MSAA pass.
    const focus = this.host.camera.getWorldDirection(new Vector3()).multiplyScalar(20).add(this.host.camera.position);
    const restore = this.host.vfx?.prewarm(focus.x, focus.z);
    const unwarm = this.host.levelViewList.map(view => view.warm?.());
    const renderWarm = (): void => {
      // Reserved inactive maps can already exist from the loading preview. Warm
      // every caster in both maps, rather than waiting for the first hero lamp.
      if (this.host.lighting) {
        this.host.lighting.sun.shadow.needsUpdate = true;
        this.host.lighting.spot.shadow.needsUpdate = true;
      }
      if (this.host.postFx) this.host.postFx.render();
      else this.host.renderer.render(this.host.scene, this.host.camera);
    };
    // Larger graph needs more independent native links in flight. The
    // opaque card still runs every ordinary, instanced and solo warm-up draw.
    const lanes = this.host.config().loading.compileLanes;
    const foregroundLanes = lanes ? (this.host.renderer.selectedBackend === 'webgpu' ? lanes.webgpu : lanes.webgl) : compileLanes;
    const prepareVariant = () =>
      preRender(
        this.host.renderer,
        this.host.scene,
        this.host.camera,
        renderWarm,
        async partitions => {
          if (this.host.postFx) await this.host.postFx.compile(partitions);
          else
            await Promise.all(
              partitions.map(apply => {
                apply();
                return this.host.renderer.compileAsync(this.host.scene, this.host.camera);
              }),
            );
          if (!this.host.background && !cooperative) await compileShadowMaps(this.host.renderer, this.host.scene, this.host.postFx ? 2 : 1);
        },
        this.host.background ? () => loadGate.wait() : () => new Promise(resolve => requestAnimationFrame(() => setTimeout(resolve, 0))),
        this.host.loadProgress,
        this.host.background,
        this.host.config().loading.soloPreRender,
        cooperative,
        foregroundLanes,
        this.host.config().loading.soloCorpsePagesPerLayout,
        this.host.config().loading.cooperativeLoadChunkBudget,
      );
    const prepare = async (): Promise<void> => {
      // Moving set pieces reveal the courier during combat. Warm both
      // graphs against every loading light/weather variant, before LOD swaps.
      if (this.host.vehicles || this.host.entityAssets?.hasVehicles) {
        for (const enabled of [false, true]) {
          const restoreReveal = this.host.entityAssets?.hasVehicles ? this.host.entityAssets.prewarmReveal(focus, enabled) : undefined;
          const restoreVehicles = this.host.vehicles?.prewarmReveal(enabled);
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
      if (this.host.lighting && this.host.lighting.field.strength.value === 0) {
        const field = this.host.lighting.field,
          pulse = field.addTransient({ x: focus.x, z: focus.z }, 'light_fire', 0, 1, Infinity);
        try {
          this.host.lighting.applyLook();
          field.update(focus.x, focus.z, this.host.world.tick / 60);
          field.render(this.host.renderer);
          await prepare();
        } finally {
          pulse.remove();
          this.host.lighting.applyLook();
        }
      } else await prepare();
      // The temporary fire pulse above has now been removed. Execute the
      // daylight graph too, while the rigid prototype still covers pixels;
      // removing it first leaves a hiding corgi cold until its arrival.
      if (corgiPrewarmed) {
        if (this.host.postFx) this.host.postFx.render();
        else this.host.renderer.render(this.host.scene, this.host.camera);
        await this.host.renderer.finishWarmUp();
      }
    } finally {
      restore?.();
      for (const restoreView of unwarm) restoreView?.();
      restorePrewarmed();
    }
    if (this.host.healthBars) await preRender(this.host.renderer, this.host.barScene, this.host.camera, () => this.host.renderBars());
  }
  private warmQueue: Promise<void> = Promise.resolve();
  hidden(batch: import('three/webgpu').Object3D): Promise<void> {
    const generation = this.host.generation;
    const warm = this.warmQueue.then(async () => {
      if (generation !== this.host.generation) return;
      // A bake finishing its gate slot must not immediately start another
      // graph build, or overlap the other streamed tiers' async compiles.
      await loadGate.wait();
      if (generation === this.host.generation) await this.compileHidden(batch);
    });
    this.warmQueue = warm.catch(() => {});
    return warm;
  }
  /** The same hidden compile for a few objects that are waiting to be shown (a car entering during play, re-created coach
   * passengers): it does not queue behind the streamed crowd/district batches, which can take seconds. Node graphs are
   * built synchronously when a compile collects its objects, so a whole car (12-24 graphs with the L9 monitor pass) in one
   * call still took a 117 ms frame: compile two meshes per frame instead (each also builds for a capture pass). */
  hiddenNow(batch: import('three/webgpu').Object3D, whole = false): Promise<void> {
    // `whole`: a car with nothing drawn yet (its physics body already acts): one slice, not queued, shown as soon as it
    // is compiled, rather than hidden for one frame per two meshes.
    if (whole) return this.compileHidden(batch);
    // One car at a time (the L9 APC and school bus arrive together): parallel calls put 12 graphs into one frame again.
    const generation = this.host.generation;
    const warm = this.nowQueue.then(async () => {
      const leaves: import('three/webgpu').Object3D[] = [];
      batch.traverse(object => {
        if (object instanceof Mesh) leaves.push(object);
      });
      let paced = true;
      for (let from = 0; from < leaves.length; from += hiddenNowLeaves) {
        if (from && paced) {
          // Only played frames need the slices. A restore re-creates its cars behind its card with the sim standing
          // still: when a frame passes without a tick, compile the rest at once (L4 restores took +0.6 s paced).
          const tick = this.host.world.tick;
          await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
          paced = this.host.world.tick !== tick;
        }
        if (generation !== this.host.generation) return;
        await this.compileHidden(batch, new Set(leaves.slice(from, from + hiddenNowLeaves)));
      }
    });
    this.nowQueue = warm.catch(() => {});
    return warm;
  }
  private nowQueue: Promise<void> = Promise.resolve();
  /** Build a detached batch's render objects (programs, pipelines, vertex buffers) without drawing it:
   * three collects the render list synchronously, then compiles and uploads asynchronously, yielding
   * between objects. The batch joins the scene afterwards. */
  private async compileHidden(batch: import('three/webgpu').Object3D, only?: ReadonlySet<import('three/webgpu').Object3D>): Promise<void> {
    const previousParent = batch.parent,
      parent = this.host.districts ?? this.host.scene;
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
      // `only`: the meshes of this slice; the batch's other meshes sit this compile out (their groups stay visible).
      object.visible = !only || !(object instanceof Mesh) || only.has(object);
      if (object instanceof InstancedMesh && object.count === 0) object.count = 1;
    });
    parent.add(batch);
    batch.updateMatrixWorld(true);
    let compiling: Promise<unknown>;
    try {
      compiling = Promise.all([
        this.host.postFx
          ? this.host.postFx.compile(undefined, batch)
          : this.host.renderer.compileAsync(batch, this.host.camera, this.host.scene),
        ...this.compileCaptures(batch),
      ]);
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
  /** Level secondary passes (L9's cab monitor) render the same scene into their own target: a separate render context
   * with its own graphs. Compile the batch there too, as SceneRenderFrame.capture draws it (depth 0, renderer samples). */
  private compileCaptures(batch: import('three/webgpu').Object3D): Promise<void>[] {
    const renderer = this.host.renderer,
      compiles: Promise<void>[] = [];
    for (const view of this.host.levelViewList) {
      const capture = view.captureTarget?.();
      if (capture) compiles.push(intoCaptureTarget(renderer, capture.target, () => renderer.compileAsync(batch, capture.camera, this.host.scene)));
    }
    return compiles;
  }
  /** Stage an incremental pre-render of a hidden root; it steps per drawn frame and while loading settles. */
  stage(root: import('three/webgpu').Object3D): ReturnType<typeof incrementalPreRender> {
    return incrementalPreRender(
      this.host.renderer,
      this.host.scene,
      this.host.camera,
      () => {
        if (this.host.postFx) this.host.postFx.render();
        else this.host.renderer.render(this.host.scene, this.host.camera);
      },
      batch =>
        this.host.postFx
          ? this.host.postFx.compile(undefined, batch)
          : this.host.renderer.compileAsync(batch, this.host.camera, this.host.scene),
      run => run(),
      root,
    );
  }
  async prewarmHidden(): Promise<{ restorePrewarmed: () => void; corgiPrewarmed: boolean }> {
    // One loading scope owns every prewarm restoration: each runs once (a failed acquisition releases the earlier ones,
    // warm-up setup errors and the foreground tail go through the same call).
    const prewarmed: {
      occupants?: () => void;
      passengers?: () => void;
      corgi?: () => void;
      held?: () => void;
      medkits?: () => void;
      level?: (() => void)[];
      vehicleDebris?: () => void;
      obstacleProps?: () => void;
      debris?: () => void;
    } = {};
    const restorePrewarmed = (): void => {
      const { level, occupants, passengers, corgi, held, medkits, vehicleDebris, obstacleProps, debris } = prewarmed;
      for (const key of Object.keys(prewarmed) as (keyof typeof prewarmed)[]) delete prewarmed[key];
      for (const restore of level ?? []) restore();
      occupants?.();
      passengers?.();
      corgi?.();
      held?.();
      medkits?.();
      vehicleDebris?.();
      obstacleProps?.();
      debris?.();
    };
    let corgiPrewarmed = false;
    try {
      prewarmed.level = [];
      for (const view of this.host.levelViewList)
        if (view.stage === 'early') {
          const restore = await view.prewarm?.();
          if (restore) prewarmed.level.push(restore);
        }
      await this.host.actors.entityAssets?.prewarmVehicles();
      prewarmed.passengers = this.host.actors.entityAssets?.prewarmPassengers();
      prewarmed.occupants = await this.host.actors.vehicles?.prewarmOccupants();
      // Put the rigid prototype in front of the loading camera, clear of the
      // boarding vehicle/ground that would otherwise hide its first fragments.
      const corgiFocus = this.host.camera.getWorldDirection(new Vector3()).multiplyScalar(12).add(this.host.camera.position);
      if (this.host.districts) prewarmed.level.push(this.host.districts.facades.prewarm(corgiFocus));
      prewarmed.vehicleDebris = this.host.actors.vehicles?.prewarmDebris(corgiFocus);
      prewarmed.obstacleProps = await this.host.actors.entityAssets?.prewarmObstacleProps(corgiFocus);
      if (this.host.world.systems.destruction) prewarmed.debris = this.host.actors.interactions?.prewarmDebris(corgiFocus);
      if (this.host.world.systems.destruction)
        await this.host.districts?.prewarmDestruction(
          this.host.world.systems.destruction,
          this.host.config().loading.destructionPrewarmBudget,
        );
      prewarmed.corgi = this.host.actors.npcs?.prewarmCorgi(corgiFocus);
      corgiPrewarmed = !!prewarmed.corgi;
      // Issued and racked weapons the courier is not holding yet: their held (courier-fill) materials.
      prewarmed.held = this.host.actors.actions?.prewarmHeld(
        this.host.camera.getWorldDirection(new Vector3()).multiplyScalar(10).add(this.host.camera.position),
      );
      prewarmed.medkits = this.host.config().loading.prewarmMedkits
        ? await this.host.actors.interactions?.prewarmMedkits(corgiFocus)
        : undefined;
      for (const view of this.host.levelViewList)
        if (view.stage !== 'early') {
          const restore = await view.prewarm?.();
          if (restore) prewarmed.level.push(restore);
        }
    } catch (error) {
      restorePrewarmed();
      throw error;
    }
    return { restorePrewarmed, corgiPrewarmed };
  }
  async settle(): Promise<void> {
    this.host.actors.accessories?.begin();
    this.host.districts?.updateLods(this.host.view);
    this.host.actors.crowd?.update(this.host.view);
    this.host.actors.npcs?.update(this.host.camera, 1, this.host.view.lodCamera);
    this.host.actors.accessories?.finish();
    if (this.host.world.systems.destruction) this.host.districts?.syncDestruction(this.host.world.systems.destruction);
    await Promise.all([
      this.host.districts?.ready(),
      this.host.actors.crowd?.ready(),
      this.host.actors.npcs?.ready(),
      this.host.actors.vehicles?.ready(),
      this.host.actors.entityAssets?.ready(),
      this.host.actors.interactions?.synchronize(),
      this.host.actors.syncMountedGun(),
    ]);
    if (this.host.world.systems.destruction) this.host.districts?.syncDestruction(this.host.world.systems.destruction);
    while (this.host.panoramaWarmup && !this.host.panoramaWarmup.done) {
      this.host.panoramaWarmup.step();
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
    }
    corpseLayout(this.host.world).settleAll();
    // Tier loads chain (LOD1 stand-in, then LOD0) and each step is requested by the next partition: settle them, so a snapshot
    // never shows a building drawn from a stand-in mesh (lod-pop: the first Scene Lab frame showed crude LOD2 shapes).
    for (let i = 0; i < 6 && this.host.districts?.placeholderDraws().length; i++) {
      this.host.districts.updateLods(this.host.view);
      await this.host.districts.ready();
    }
  }
}
