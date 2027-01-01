import type { ApcDamage } from './apcDamage';
/**
 * Level views: the render pieces one level adds to the shared scene (set-piece props, perimeters, the ending).
 * They live in src/levels/LN/views and reach GameView only through this contract: the composition root (Game.ts)
 * passes the `levelViews` registry (src/levels/views.ts) to GameView, which asks the factories of the active level ids
 * during setup and at the early and actor insertion points, then drives their views through one lifecycle.
 */
import type { QualityTier } from '../core/Quality';
import type { Object3D, PerspectiveCamera, RenderTarget, Scene, Vector3 } from 'three/webgpu';
import type { Vfx } from './vfx/Vfx';
import type { ActionView } from './ActionView';
import type { PostFx } from './PostFx';
import type { CharacterView } from './characters/CharacterView';
import type { NpcView } from './npc/NpcView';
import type { CrowdView } from './CrowdView';
import type { VehicleView } from './VehicleView';
import type { InteractionView } from './InteractionView';
import type { SimWorld } from '../sim/root/SimWorld';
import type { EntitySnapshot } from '../sim/world/types';
import type { Materials } from './Materials';
import type { View } from './View';
import type { DistrictView } from './DistrictView';
import type { Lighting } from './Lighting';
import type { DistrictWorld } from '../sim/world/DistrictWorld';
import type { LevelId } from '../sim/level/level';
import type { SoundArc } from '../presentation/soundArc';
import type { ObjectiveDef } from '../sim/missions/types';
import type { Onboarding } from '../ui/Onboarding';
import type { HealthBars } from './HealthBars';
import type { MissionUI } from '../ui/MissionUI';
import type { MarkerPoint } from '../presentation/levelPresentation';
import type { GameEvent } from '../sim/world/types';
import type { AssetQuality } from '../assets/types';
import type { AssetRegistry } from './assets/registry';
import type { PaletteMaterial } from './PaletteMaterial';

/** InteractionView's material copies, one per source material and key for the view's lifetime (disposed with the view):
 * every model of an object (prewarmed LODs, LOD swaps, restores) draws the same copies, so none rebuilds its graphs. */
export type MaterialCopies = (source: PaletteMaterial, key: string, make: (source: PaletteMaterial) => PaletteMaterial) => PaletteMaterial;
/** A level-owned interaction model selected by archetype through InteractionView. */
export interface InteractionObjectView {
  readonly assetId: string;
  create(entity: EntitySnapshot, lod: AssetQuality, registry: AssetRegistry): Promise<Object3D>;
  prepare?(object: Object3D, copies: MaterialCopies): void;
  pose(entity: EntitySnapshot, object: Object3D, world: SimWorld): void;
}
/** The single interaction-object extension point for a level's view registry. */
export interface InteractionObjectFactory {
  forArchetype(archetype: string | undefined): InteractionObjectView | undefined;
  prewarm?(registry: AssetRegistry, low: boolean, parent: import('three/webgpu').Group, copies: MaterialCopies): Promise<() => void>;
}

/** Per-frame placement and display of the shared objective marker. */
export interface LevelMarkerPresentation {
  readonly hidden?: boolean;
  readonly scale?: number;
  readonly hideMarker?: boolean;
  readonly throughWalls?: boolean;
  readonly ring?: { readonly anchor: MarkerPoint | undefined; readonly reached: boolean };
}

/** A level-authored courier pose and optional physical seat. */
export interface StagedCourier {
  readonly exchange?: {
    step?: ReturnType<typeof import('./characters/motion/handoff').deliveryStep>;
    box?: { centre: import('three').Vector3; yaw: number; grip: number };
  };
  /** Something both hands are on: the middle of each grip in the world. */
  readonly hold?: {
    left: { x: number; y: number; z: number };
    right: { x: number; y: number; z: number };
    /** The palms lie flat against it, fingers up, instead of over its edge. */
    flat?: boolean;
    /** A two-handed tool that passes from this grip to the equipped weapon. */
    tool?: Object3D;
    /** How far the hands have come there, 0 to 1 (without it: they are there), and how far she bends forward (radians). */
    weight?: number;
    lean?: number;
  };
  readonly facingYaw?: number;
  readonly snapFacing?: boolean;
  readonly pose: import('../data/survivor').SurvivorState & { shieldPhase?: number; greeting?: import('./characters/motion/briefingPose').Greeting };
  readonly seat?: { x: number; z: number; y: number; yaw: number };
  readonly stowed?: boolean;
  /** What she takes off its place to keep: drawn there until the figure in the picture holds its own. */
  readonly gives?: Object3D;
  /** Only her weapon is away: whatever else she does is up to her. */
  readonly atEase?: boolean;
  readonly downed?: boolean;
}
/** A level-authored position, gait and head contact for a rendered hero. */
export interface StagedHero {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly speed: number;
  readonly distance: number;
  readonly headTarget?: { x: number; z: number; pitch: number };
}

/** What GameView lends a level view. */
export interface LevelViewHost {
  readonly world: SimWorld;
  readonly scene: Scene;
  readonly materials: Materials | null;
  readonly view: View;
  /** The game camera. */
  readonly camera: PerspectiveCamera;
  /** Optional QA framing override, as scale and field of view. */
  wideFraming(): readonly number[] | undefined;
  /** The render quality tier (GameView's quality). */
  quality(): QualityTier;
  /** The shared effects (particle pool), once the loaded look has created them; null in worlds without combat. */
  vfx(): Vfx | null;
  /** The player's reduced-flashing setting. */
  flashReduction(): boolean;
  districts(): DistrictView | null;
  lighting(): Lighting | null;
  actions(): ActionView | null;
  character(): CharacterView | null;
  npcs(): NpcView | null;
  crowd(): CrowdView | null;
  vehicles(): VehicleView | null;
  /** Select the presented vehicle containing the courier, for reveal and visibility probes. */
  presentCourierOccupantVehicle(id: number | undefined): void;
  /** Supply the courier's timed approach points to a vehicle door. */
  presentBoardingRoute(route: import('./characters/carTransition').BoardingRoute): void;
  /** Passenger IDs who turn towards the driver while speaking. */
  presentSpeakingPassengers(ids: ReadonlySet<number>): void;
  /** Present authored character poses for the current frame. */
  presentCourierStage(stage: StagedCourier | undefined): void;
  presentHeroStages(stages: ReadonlyMap<number, StagedHero>): void;
  interactions(): InteractionView | null;
  healthBars(): HealthBars | null;
  missionUI(): MissionUI | null;
  /** Override the one shared objective tracker used by both UI layouts. */
  presentObjectiveText(text: string): void;
  presentObjectiveDistance(distance: number | null): void;
  hideObjectiveTracker(): void;
  presentMarker(marker: LevelMarkerPresentation): void;
  /** Control the courier's foreground silhouette and locator pin. */
  setCourierOverlaysVisible(visible: boolean): void;
  /** Configure the scene post effect. */
  postEffect(configure: (effect: PostFx) => void): void;
  /** Set the worn lamp state for the courier's light rig. */
  setCourierLampState(on: boolean | undefined): void;
  /** Prepare the wreck appearance of a vehicle before its story event. */
  prewarmVehicleWreck(id: number): Promise<void>;
  /** Prepare vehicles that a level will introduce after loading. */
  prewarmFutureVehicles(assets: readonly string[]): Promise<void>;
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

/** A level view's own QA observations (the objects only it owns). */
export interface LevelViewDiagnostics {
  /** Seated passenger copies a level draws itself (its scripted coaches). */
  readonly passengers?: readonly { readonly visible: boolean }[];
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
  /** Render a secondary view into a level-owned texture before the main draw. */
  capture?(draw: (camera: PerspectiveCamera, target: RenderTarget) => void): void;
  /** The camera and target `capture` draws with, so objects that appear during play are compiled for that pass too
   * (its render context builds its own graphs). */
  captureTarget?(): { camera: PerspectiveCamera; target: RenderTarget };
  /** Synchronize world overlays and animated district parts after shared door updates. */
  overlay?(): void;
  /** Update level-owned light rig state after the mission lighting preset is synchronized. */
  lightRig?(): void;
  /** Add this view's practical lights to the current light field. */
  fieldLights?(): ReturnType<typeof import('./LightField').footprint> | void;
  /** The final lighting write of the frame, after the weather restored the authored key (`weatherDrawn`). */
  lighting?(courier: { x: number; z: number } | undefined, weatherDrawn: boolean): void;
  /** After a weather power change: true = the level runs its own circuits (otherwise the district blacks out). */
  power?(): boolean;
  /** Prepare level-owned resources for the loading draw; optionally release them after warm-up. */
  prewarm?(): void | (() => void) | Promise<void | (() => void)>;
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
  /** QA observations of the objects this view owns (read by tools through GameView.diagnostics().levels). */
  diagnostics?(): LevelViewDiagnostics;
  dispose(): void;
}

/** Builds a level's views for the world GameView presents; returns [] when its guard does not hold. */
export type LevelViewFactory = (host: LevelViewHost, stage: 'setup' | 'early' | 'actors') => LevelView[];

/** A whole-district panorama model the district view builds with its district art (hidden until the epilogue pulls out). */
export interface DistrictOverview extends Object3D {
  /** Asset ids of the district art still drawn while the overview shows. */
  readonly landmarks: ReadonlySet<string>;
  dispose(): void;
}

/** A world-anchored cue submitted by a level widget. */
export interface LevelWorldCue {
  readonly cue:
    | { readonly key: string; readonly x: number; readonly y?: number; readonly z: number; readonly text: string; readonly until: number }
    | undefined;
  readonly rangeM: number;
  readonly durationS: number;
  readonly priority?: number;
  readonly opacity?: number;
  readonly layoutRevision?: number;
  /** Append the compass direction from the courier to the cue line ("north-east"). */
  readonly direction?: boolean;
}

/** An optional map boundary and the exact threat entities the map may display. */
export interface LevelMapRegion {
  readonly bounds: { x0: number; z0: number; x1: number; z1: number } | undefined;
  readonly threatIds: ReadonlySet<number>;
}

/** Shared HUD services available to level-owned widgets. */
export interface LevelHudHost {
  readonly homePin: HTMLElement;
  readonly weaponPanel: HTMLElement;
  readonly onboarding: Onboarding;
  interact(): void;
  showToast(message: string, untilTick: number): void;
  /** Suppress a bark event already represented by a level-owned story bubble. */
  suppressBark(event: GameEvent): void;
  presentWorldCue(cue: LevelWorldCue): void;
  presentInteractionHint(hint: string): void;
  presentVehicle(entity: EntitySnapshot): void;
  presentVehicleHint(action: string): void;
  presentMapRegion(region: LevelMapRegion): void;
  presentMapMarkers(markers: ReadonlyMap<number, string>): void;
  presentCompletedObjective(text: string): void;
  /** Override the displayed distance with a level-owned measurement. */
  presentObjectiveDistance(distance: number | null): void;
  /** Override the displayed objective line. */
  presentObjectiveText(text: string): void;
  tracker(): { element: HTMLElement; base: string; ring: ObjectiveDef | null; progress: number };
}

/** A level-owned HUD element, updated with the current world. */
export interface LevelHudWidget {
  readonly root: HTMLElement;
  prepare?(): void;
  update(): void;
  dispose(): void;
}

/** Everything a level adds to the shared presentation. */
export interface LevelViews {
  /** Level-owned staged vehicle damage geometry, selected when the chassis model is loaded. */
  vehicleDamageModel?(entity: EntitySnapshot, model: Object3D): ApcDamage | undefined;
  /** Level-owned interaction models selected by archetype through the shared InteractionView. */
  interactionObjectFactory?: InteractionObjectFactory;
  hudWidget?(world: SimWorld, host: LevelHudHost): LevelHudWidget;
  create?: LevelViewFactory;
  /** Built by the district view for the level's composition. */
  overview?(world: DistrictWorld, materials: Materials): DistrictOverview;
  /** The level's sound arc, built by the audio service when the level's banks are loaded. */
  soundArc?(seed: number, epoch: number): SoundArc;
}
export type LevelViewRegistry = Readonly<Partial<Record<LevelId, LevelViews>>>;
