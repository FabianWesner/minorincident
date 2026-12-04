/**
 * The read-only QA view of the presented scene (GameView.diagnostics): the objects the acceptance, Scene Lab and perf
 * tools measure. Each member is the owner's own diagnostics object, so a render refactor breaks this contract instead
 * of silently returning undefined in a tool's unchecked cast.
 */
import type { Object3D, Group, Matrix4 } from 'three/webgpu';
import type { CrowdView } from '../CrowdView';
import type { DistrictView } from '../DistrictView';
import type { SceneActors } from './SceneActors';
import type { LevelSceneViews } from './LevelSceneViews';
import type { VehicleOccupant } from '../characters/VehicleOccupant';
import type { InteractionView } from '../InteractionView';
import type { HealthBars } from '../HealthBars';
import type { LodBatch } from '../district/DistrictBuild';
import type { LevelViewDiagnostics } from '../levelView';

/** Coach passenger copies and their per-frame placement. */
export interface EntityAssetsDiagnostics {
  /** Seated copies by actor id (the bus roster ids). */
  readonly passengers: ReadonlyMap<number, VehicleOccupant>;
  /** The fallback seat node for an actor (created on first use). */
  seat(actorId: number): Group;
  /** The production per-frame placement pass, for fixtures that wrap it. */
  updatePassengers(): void;
  /** Replace the per-frame placement pass (negative captures); null restores production. */
  setPassengerPlacement(placement: (() => void) | null): void;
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
}

/** Crowd accessory fits (Scene Lab hat/eye gate). */
export interface AccessoryDiagnostics {
  /** Refit one accessory for a model exactly as the crowd presentation does. */
  fit(id: string, model: string): void;
  /** The fit matrix produced by the last fit(). */
  readonly fitTransform: Matrix4;
  /** The accessory batch roots (named `${id}:lod0`). */
  readonly children: readonly Object3D[];
}

export interface ViewDiagnostics {
  /** The infected crowd view (footwork, batches); null outside combat worlds. */
  readonly crowd: CrowdView | null;
  /** Coach passenger copies and their per-frame placement; null without actor assets. */
  readonly entityAssets: EntityAssetsDiagnostics | null;
  /** Seated vehicle occupants by actor id. */
  readonly vehicles: VehicleDiagnostics | null;
  /** Presented health bars, their screen-space hero bounds and probe snapshot. */
  readonly healthBars: HealthBarDiagnostics | null;
  /** The district view with its LOD batches. */
  readonly districts: DistrictDiagnostics | null;
  /** Level interaction models (doors, pickups, barricades). */
  readonly interactions: InteractionView | null;
  /** Crowd accessory fits (Scene Lab hat/eye gate). */
  readonly accessories: AccessoryDiagnostics | null;
  /** The active level views' own diagnostic objects, in view order. */
  readonly levels: readonly LevelViewDiagnostics[];
}

/** The GameView services the port aggregates (kept here so GameView stays within its size budget). */
export interface ViewDiagnosticsSource {
  readonly actors: SceneActors;
  readonly districts: DistrictView | null;
  readonly levels: LevelSceneViews;
}

export function collectViewDiagnostics(source: ViewDiagnosticsSource): ViewDiagnostics {
  const { actors } = source;
  return {
    crowd: actors.crowd,
    entityAssets: actors.entityAssets?.diagnostics() ?? null,
    vehicles: actors.vehicles?.diagnostics() ?? null,
    healthBars: actors.healthBars?.diagnostics() ?? null,
    districts: source.districts?.diagnostics() ?? null,
    interactions: actors.interactions,
    accessories: actors.accessories?.diagnostics() ?? null,
    levels: source.levels.diagnostics(),
  };
}
