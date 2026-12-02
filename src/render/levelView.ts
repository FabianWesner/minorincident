/**
 * Level views: the render pieces one level adds to the shared scene (set-piece props, perimeters, the ending).
 * They live in src/levels/LN/views and reach GameView only through this contract: the composition root (Game.ts)
 * passes the `levelViews` registry (src/levels/views.ts) to GameView, which asks the factories of the active level ids
 * at two insertion points and drives every view with one create/update/dispose loop.
 */
import type { QualityTier } from '../core/Quality';
import type { Object3D, PerspectiveCamera, Scene, Vector3 } from 'three/webgpu';
import type { Vfx } from './vfx/Vfx';
import type { SimWorld } from '../sim/root/SimWorld';
import type { EntitySnapshot } from '../sim/world/types';
import type { Materials } from './Materials';
import type { View } from './View';
import type { DistrictView } from './DistrictView';
import type { Lighting } from './Lighting';
import type { DistrictWorld } from '../sim/world/DistrictWorld';
import type { LevelId } from '../sim/level/level';
import type { SoundArc } from '../presentation/soundArc';

/** What GameView lends a level view. */
export interface LevelViewHost {
  readonly world: SimWorld;
  readonly scene: Scene;
  readonly materials: Materials | null;
  readonly view: View;
  /** The game camera. */
  readonly camera: PerspectiveCamera;
  /** The render quality tier (GameView's quality). */
  quality(): QualityTier;
  /** The shared effects (particle pool), once the loaded look has created them; null in worlds without combat. */
  vfx(): Vfx | null;
  /** The player's reduced-flashing setting. */
  flashReduction(): boolean;
  districts(): DistrictView | null;
  lighting(): Lighting | null;
  /** Compile a detached batch's render objects off-screen. */
  warmHidden(batch: Object3D): Promise<void>;
  /** Stage an incremental pre-render of a hidden root (stepped per frame and while loading settles). */
  stageWarmup(root: Object3D): void;
  /** Prepare the district LODs around a point once per `key` (again after a quality change), for a coming camera move. */
  prepareAround(key: object, target: { x: number; z: number }, radius: number): void;
}

/** What a level's camera hook sees each frame (after the shared shot/story-beat framing, before the follow update). */
export interface LevelCameraFrame {
  readonly player: EntitySnapshot;
  readonly seconds: number;
  /** The courier steers a vehicle. */
  readonly steering: boolean;
  /** The companion entity id, or -1. */
  readonly companionId: number;
  /** The zoom floor of the previous frame (the frame starts at 0). */
  readonly zoomFloor: number;
}

export interface LevelView {
  /** Added to the scene at its stage; omitted when the view manages its own scene objects. */
  readonly object?: Object3D;
  /** 'early': added before the courier pin and updated at the start of the frame; 'actors' (default): with the actors. */
  readonly stage?: 'early' | 'actors';
  load?(): Promise<void>;
  /** Once per presented frame, at the view's stage. */
  update?(alpha: number): void;
  /** District set pieces (posed placements, hidden story props, machinery) each frame, before the district LODs
   *  partition. */
  scenery?(): void;
  /** The final lighting write of the frame, after the weather restored the authored key (`weatherDrawn`). */
  lighting?(courier: { x: number; z: number } | undefined, weatherDrawn: boolean): void;
  /** After a weather power change: true = the level runs its own circuits (otherwise the district blacks out). */
  power?(): boolean;
  /** Once while loading, after the district LODs are ready (prewarm the level's own district states). */
  prewarm?(): void;
  /** During the loading warm-up render: show hidden variants so they compile; returns their restore. */
  warm?(): (() => void) | undefined;
  /** Real render seconds each frame, right after the shared effects advanced (effects on their own clock). */
  frame?(seconds: number): void;
  /** Full-screen flash 0..1 this view adds to the flash overlay. */
  flash?(): number;
  /** Story-beat sync: at load (warm-up) and in the camera phase of every frame. */
  story?(): void;
  /** The level's camera behaviour (encounter scale and pulls, scripted framings); the frame resets scale, free zoom,
   * zoom floor and airborne to their defaults before. */
  camera?(frame: LevelCameraFrame): void;
  /** A scripted ride's camera focus (the courier seated in a story vehicle); false = none. */
  rideFocus?(out: Vector3): boolean;
  /** The courier stands behind this view's geometry from the camera. */
  courierOccluded?(camera: Vector3, courier: { x: number; y: number; z: number }): boolean;
  /** A scripted courier pose that overrides the presented one. */
  courierPose?(): { x: number; z: number; yaw: number } | undefined;
  dispose(): void;
}

/** Builds a level's views for the world GameView presents; returns [] when its guard does not hold. */
export type LevelViewFactory = (host: LevelViewHost, stage: 'early' | 'actors') => LevelView[];

/** A whole-district panorama model the district view builds with its district art (hidden until the epilogue pulls out). */
export interface DistrictOverview extends Object3D {
  /** Asset ids of the district art still drawn while the overview shows. */
  readonly landmarks: ReadonlySet<string>;
  dispose(): void;
}

/** Everything a level adds to the shared presentation. */
export interface LevelViews {
  create?: LevelViewFactory;
  /** Built by the district view for the level's composition. */
  overview?(world: DistrictWorld, materials: Materials): DistrictOverview;
  /** The level's sound arc, built by the audio service when the level's banks are loaded. */
  soundArc?(seed: number, epoch: number): SoundArc;
}
export type LevelViewRegistry = Readonly<Partial<Record<LevelId, LevelViews>>>;
