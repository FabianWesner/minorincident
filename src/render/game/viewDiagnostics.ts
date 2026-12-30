/**
 * The read-only QA view of the presented scene (GameView.diagnostics): the objects the acceptance, Scene Lab and perf
 * tools measure. Each member is the owner's own diagnostics object, so a render refactor breaks this contract instead
 * of silently returning undefined in a tool's unchecked cast. Mutations (fixture placement, footwork resets) live in
 * GameView.labControls(), never here.
 */
import type { Object3D, Group, Matrix4, PerspectiveCamera, Vector3 } from 'three/webgpu';
import type { CrowdView } from '../CrowdView';
import type { Footwork } from '../characters/CrowdFootwork';
import type { GroundContacts } from '../characters/GroundContacts';
import type { DistrictView } from '../DistrictView';
import type { SceneActors } from './SceneActors';
import type { LevelSceneViews } from './LevelSceneViews';
import type { VehicleOccupant } from '../characters/VehicleOccupant';
import type { HealthBars } from '../HealthBars';
import type { LodBatch } from '../district/DistrictBuild';
import type { LevelViewDiagnostics } from '../levelView';
import type { ObjectiveMarker } from '../ObjectiveMarker';

/** Coach passenger copies and their per-frame placement. */
export interface EntityAssetsDiagnostics {
  /** Seated copies by actor id (the bus roster ids). */
  readonly passengers: ReadonlyMap<number, VehicleOccupant>;
}

/** Seated vehicle occupants. */
export interface VehicleDiagnostics {
  /** Seated copies by actor id. */
  readonly occupants: ReadonlyMap<number, VehicleOccupant>;
}

/** Presented health bars and the courier's projected hero bounds. */
export interface HealthBarDiagnostics {
  /** The courier's projected hero bounds in pixels; Infinity/-Infinity before the first bar frame. */
  readonly heroScreen: { readonly left: number; readonly top: number; readonly right: number; readonly bottom: number };
  snapshot(): ReturnType<HealthBars['snapshot']>;
}

/** The built district's LOD batches. */
export interface DistrictDiagnostics {
  /** Every authored LOD batch: id, refs, origin and hero/near/far instance groups. */
  readonly lodBatches: readonly LodBatch[];
  /** Whether a drawn building or wall stands between the camera and a point. */
  occludes(camera: PerspectiveCamera, at: Vector3): boolean;
  /** The drawn ground, without the floors that belong to buildings. */
  ground(x: number, z: number): number | null;
}

/** Crowd accessory fits (Scene Lab hat/eye gate); `fit` itself is a lab control. */
export interface AccessoryDiagnostics {
  /** The fit matrix produced by the last fit(). */
  readonly fitTransform: Matrix4;
  /** The accessory batch roots (named `${id}:lod0`). */
  readonly children: readonly Object3D[];
}

/** Level interaction models: read-only projections of the drawn pickup set. */
export interface InteractionDiagnostics {
  drawnPickups(): { id: number; kind: string; x: number; y: number; z: number }[];
}

/** Read-only crowd presentation: solve budget, per-figure footwork and the loaded batch keys. */
export interface CrowdDiagnostics {
  readonly footwork: {
    /** Current per-frame solve budget (set through GameView.labControls). */
    readonly cap: number;
    /** Figures solved this frame. */
    readonly count: number;
    /** Detailed (budgeted) footwork by actor id. */
    readonly states: { get(id: number): Footwork | undefined; keys(): IterableIterator<number> };
    /** Far-solver contact state by actor id. */
    readonly far: { get(id: number): { readonly contacts: GroundContacts } | undefined; keys(): IterableIterator<number> };
  };
  /** Keys of the loaded LOD batches. */
  readonly batchKeys: readonly string[];
}

/** Crowd figures submitted this frame (crowd plus NPC civilians), for screen-space body probes. */
export type SceneFigureDiagnostics =
  | NonNullable<ReturnType<CrowdView['getState']>['figures']>[number]
  | NonNullable<ReturnType<import('../npc/NpcView').NpcView['snapshot']>['civilians']['figures']>[number];

/** The world-space objective marker hierarchy (capture reveal audits). */
export interface ObjectiveMarkerDiagnostics {
  readonly visible: boolean;
  readonly position: readonly number[];
  readonly children: readonly { readonly visible: boolean; readonly position: readonly number[] }[];
}

/** One owner's render diagnostics (renderer, post effects, generation). */
export interface RenderDiagnostics {
  readonly renderer: ReturnType<import('../Renderer').Renderer['diagnostics']>;
  readonly postFx: ReturnType<import('../PostFx').PostFx['diagnostics']> | null;
  readonly retiredPostFx: ReturnType<import('../PostFx').PostFx['diagnostics']> | null;
  readonly generation: number;
}

export interface ViewDiagnostics {
  /** The infected crowd's read-only footwork, batch keys and solve budget. */
  readonly crowd: CrowdDiagnostics | null;
  /** Coach passenger copies and their per-frame placement; null without actor assets. */
  readonly entityAssets: EntityAssetsDiagnostics | null;
  /** Seated vehicle occupants by actor id. */
  readonly vehicles: VehicleDiagnostics | null;
  /** Presented health bars, their screen-space hero bounds and probe snapshot. */
  readonly healthBars: HealthBarDiagnostics | null;
  /** The district view with its LOD batches. */
  readonly districts: DistrictDiagnostics | null;
  /** Level interaction models (doors, pickups, barricades). */
  readonly interactions: InteractionDiagnostics | null;
  /** Crowd accessory fits (Scene Lab hat/eye gate). */
  readonly accessories: AccessoryDiagnostics | null;
  /** The active level views' own diagnostic objects, in view order. */
  readonly levels: readonly LevelViewDiagnostics[];
  /** Renderer and post-effect counts (Scene Lab render receipts). */
  readonly render: RenderDiagnostics;
  /** The objective marker and its parts in world space. */
  readonly objectiveMarker: ObjectiveMarkerDiagnostics | null;
  /** Crowd and NPC figures presented this frame. */
  readonly figures: () => SceneFigureDiagnostics[];
  /** The live render-probe counters (QA builds; empty otherwise). */
  readonly renderProbe: () => Record<string, unknown>;
  /** The typed scene snapshot (test API `getState().render`). */
  readonly snapshot: () => SceneSnapshot;
}

/** The scene snapshot shape, kept structural so GameView owns the collectors. */
export type SceneSnapshot = ReturnType<typeof import('./sceneSnapshot').sceneSnapshot>;

/** The GameView services the port aggregates (kept here so GameView stays within its size budget). */
export interface ViewDiagnosticsSource {
  readonly actors: SceneActors;
  readonly districts: DistrictView | null;
  readonly levels: LevelSceneViews;
  readonly marker: ObjectiveMarker | null;
  readonly render: RenderDiagnostics;
  readonly figures: () => SceneFigureDiagnostics[];
  readonly renderProbe: () => Record<string, unknown>;
  readonly snapshot: () => SceneSnapshot;
}

function markerDiagnostics(marker: ObjectiveMarker | null): ObjectiveMarkerDiagnostics | null {
  if (!marker) return null;
  const at = (object: Object3D) => object.getWorldPosition(object.position.clone()).toArray();
  return {
    visible: marker.visible,
    position: at(marker),
    children: marker.children.map(child => ({ visible: child.visible, position: at(child) })),
  };
}

function crowdDiagnostics(crowd: CrowdView | null): CrowdDiagnostics | null {
  return crowd
    ? {
        footwork: {
          cap: crowd.footwork.cap,
          count: crowd.footwork.count,
          states: crowd.footwork.states,
          far: crowd.footwork.far,
        },
        batchKeys: [...crowd.batches.keys()],
      }
    : null;
}

export function collectViewDiagnostics(source: ViewDiagnosticsSource): ViewDiagnostics {
  const { actors } = source;
  return {
    crowd: crowdDiagnostics(actors.crowd),
    entityAssets: actors.entityAssets?.diagnostics() ?? null,
    vehicles: actors.vehicles?.diagnostics() ?? null,
    healthBars: actors.healthBars?.diagnostics() ?? null,
    districts: source.districts?.diagnostics() ?? null,
    interactions: actors.interactions?.diagnostics() ?? null,
    accessories: actors.accessories?.diagnostics() ?? null,
    levels: source.levels.diagnostics(),
    objectiveMarker: markerDiagnostics(source.marker),
    render: source.render,
    figures: source.figures,
    renderProbe: source.renderProbe,
    snapshot: source.snapshot,
  };
}

/** The mutation side of the QA seam: fixture placement and probe staging, never a read port. */
export interface ViewLabControls {
  /** Replace the per-frame passenger placement (negative captures); null restores production. */
  setPassengerPlacement(placement: (() => void) | null): void;
  /** Create or return the fallback seat node for an actor. */
  seatPassenger(actorId: number): Group | null;
  /** Run the production passenger placement pass for a staged fixture. */
  updatePassengers(): void;
  /** Refit one accessory for a model exactly as the crowd presentation does. */
  fitAccessory(id: string, model: string): void;
  /** Cap the per-frame footwork solve budget (presentation only, never actor stats). */
  setCrowdFootworkCap(cap: number): void;
  /** Drop one figure's detailed/far footwork and reset its batch locomotion (staged teleports). */
  resetCrowdFigure(id: number): void;
  /** Exercise the production pacing waits while the QA inspection API stays installed. */
  useProductionPacing(): void;
  /** Scene Lab staging objects: district doors/machinery, level NPCs, vehicles, held props. */
  readonly staging: ReturnType<SceneActors['labProbes']>;
}

export interface ViewLabControlsSource {
  readonly actors: SceneActors;
  readonly useProductionPacing: () => void;
}

export function collectViewLabControls(source: ViewLabControlsSource): ViewLabControls {
  const { actors } = source;
  return {
    setPassengerPlacement: placement => actors.entityAssets?.setPassengerPlacement(placement),
    seatPassenger: actorId => actors.entityAssets?.labControls().seat(actorId) ?? null,
    updatePassengers: () => actors.entityAssets?.labControls().updatePassengers(),
    fitAccessory: (id, model) => actors.accessories?.fitAccessory(id, model),
    setCrowdFootworkCap: cap => {
      if (actors.crowd) actors.crowd.footwork.cap = cap;
    },
    resetCrowdFigure: id => {
      const crowd = actors.crowd;
      if (!crowd) return;
      crowd.footwork.states.delete(id);
      crowd.footwork.far.delete(id);
      for (const batch of crowd.batches.values()) batch.locomotion.reset(id);
    },
    useProductionPacing: source.useProductionPacing,
    staging: actors.labProbes(),
  };
}
