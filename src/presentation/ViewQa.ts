/**
 * QA switches and probe factories for GameView, its Renderer and GameUI. `src/debug/viewQa.ts` builds them from the
 * page parameters in QA builds; production passes null, so every switch is off and no QA module is bundled. The views
 * only read these fields; none of them reads the URL or the QA build flag itself.
 *
 * The render-only probes split from this seam on purpose: this file owns the QA contract the simulation-facing views
 * read, while `src/render/RenderProbes.ts` implements the material/scene passes (id, mask, weather, solid-cut) beside
 * the render internals it swaps. Render modules already import `viewProbes` from here, so moving that implementation
 * up into presentation would close a value-import cycle; `probes(targets)` is the one hand-off between the halves.
 */
import type { Physics } from '../physics/Physics';
import type { Lookdev } from '../debug/Lookdev';
import type { Materials } from '../render/Materials';
import type { Occlusion } from '../render/Occlusion';
import type { PhysicsWireframe } from '../render/PhysicsWireframe';
import type { ProbeTargets, RenderProbes } from '../render/RenderProbes';
import type { Renderer } from '../render/Renderer';
import type { CameraPose } from '../render/View';
import type { FigureViews } from '../render/characters/film/figureViews';
import type { SimWorld } from '../sim/root/SimWorld';
import type { TimeOfDay } from '../data/timeOfDay';

export interface RendererQa {
  /** ?renderer=webgl */
  readonly forceWebGL: boolean;
  /** ?test=1&tone=agx|aces */
  readonly toneMapping: 'agx' | 'aces' | null;
  /** ?profile: per-category draw/triangle breakdown (Renderer.profile). */
  readonly profile: boolean;
  /** Runs once the backend exists (installs the draw profile). */
  afterInit(renderer: Renderer): void;
  /** ?loadProfile: counts node builds per material/scope (Renderer.nodeBuildMaterials). */
  onNodeBuild(renderer: Renderer, object: unknown): void;
}

export interface UiQa {
  /** False in test mode unless ?ui=1: the full menu UI stays off. */
  readonly fullUi: boolean;
  /** ?debug: debug styling class on the body. */
  readonly debugClass: boolean;
  /** ?debug=1|true: locked levels start anyway, with a debug campaign. */
  readonly unlockLevels: boolean;
}

export interface ViewQa {
  /** ?test=1: e2e / Scene Lab mode (no intro holds; extras load at once; snapshots wait for streamed residency). */
  readonly testMode: boolean;
  /** ?dpr */
  readonly dpr: number | null;
  /** ?debug or ?aimcone=1 */
  readonly aimCone: boolean;
  /** ?debug=physics */
  readonly physicsDebug: boolean;
  /** ?idpass=1 */
  readonly idPass: boolean;
  /** ?doors=0: door bodies are not synced. */
  readonly doorsFrozen: boolean;
  /** ?skin (other than 1) draws the rigid courier. */
  readonly skinnedCourier: boolean;
  /** ?cameraFrame=<scale>,<fovDeg>: a QA override of wide camera framing. */
  readonly wideFraming: readonly number[] | undefined;
  readonly renderer: RendererQa;
  readonly ui: UiQa;
  probes(targets: ProbeTargets): RenderProbes;
  lookdev(materials: Materials, occlusion: Occlusion, characters?: boolean): Lookdev;
  photoSpot(name: string): CameraPose | undefined;
  /** The lab scene of a fixture scenario: 'full' = lookdev replaces the world, 'overlay' = its props join the survivor
   *  lab, 'composite' = the fixture draws through the production composite. */
  labScene(scenario: string | null): 'full' | 'overlay' | 'composite' | null;
  /** The fixture keeps the review camera fixed on its target (crowd physics may push the survivor). */
  holdsReviewCamera(scenario: string | null): boolean;
  /** A QA fixture's photo spot (camera pose, optional lighting preset); undefined = not a fixture spot. */
  fixtureSpot(
    name: string,
    scene: { readonly world: SimWorld; readonly crowd: boolean; readonly npcs: boolean },
  ): { readonly pose: CameraPose; readonly lit?: TimeOfDay } | undefined;
  wireframe(physics: Physics): PhysicsWireframe;
}

/** Optional shared view observers installed by the QA entry point. */
export const viewProbes: {
  /** HealthBars records every drawn bar for `snapshot().bars`. */
  healthBars: boolean;
  /** RoutineProps records hand contacts of held props for probes. */
  routineHands: boolean;
  /** Called after a minimap pin is placed, with the world position it marks. */
  mapPin: ((pin: HTMLElement, x: number, z: number) => void) | null;
  /** CPU slowdown the crowd bake worker simulates (?workerCpu; page CPU throttling does not reach workers). */
  workerCpuRate: number;
  /** ?film: film figures on trial draw part of the cast in place of the crowd (debug/filmFigures). */
  figures: FigureViews | null;
} = { healthBars: false, routineHands: false, mapPin: null, workerCpuRate: 1, figures: null };
