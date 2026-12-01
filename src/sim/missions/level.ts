/**
 * The contract between the mission engine / shared systems and a level package (src/levels/LN). Shared code knows a
 * level only through these types and the registry (levelRegistry.ts); it never imports level code. One level is active
 * per world, so a hook's call order across levels never matters, only its position inside the engine.
 */
import type { SimWorld } from '../world/SimWorld';
import type { Mission } from './Mission';
import type { EntitySnapshot } from '../world/types';
import type { Anchor, FailReason, MissionDef, MissionResult } from './types';
import type { DistrictId, DistrictLayout } from '../../levels/districts/types';
import type { DistrictWorld } from '../world/DistrictWorld';
import type { L1Aftermath } from '../../levels/continuity';
import type { CampaignSave } from '../progression/Campaign';
import type { LevelRules } from './levelRules';
import type { LevelPresentation } from './levelPresentation';

export const levelIds = ['L1', 'L2', 'L3', 'L4', 'L5', 'L6', 'L7', 'L8', 'L9', 'L10'] as const;
export type LevelId = (typeof levelIds)[number];

/** A checkpoint seam: state that a checkpoint captures and a retry restores (structured-cloneable). */
export interface SnapshotSeam {
  /** Serializable state, structured-cloneable; called when a checkpoint is captured. */
  snapshot(): unknown;
  /** Restores a value returned by `snapshot`; called after the entity restore of a checkpoint. */
  restore(snapshot: unknown): void;
}

/** Inputs a level may need while the world assembles (the extra loadComposition arguments). */
export interface LevelCarryIn {
  aftermath: L1Aftermath | null;
  carriedSurvivors?: readonly EntitySnapshot[];
  carriedCompanion?: EntitySnapshot;
}

/** Everything the engine knows about one level. Registered once per process by src/levels/install.ts. */
export interface LevelPackage {
  readonly id: LevelId;
  /** Per-level values that shared systems read through worldRules()/missionRules(). */
  readonly rules: LevelRules;
  /** Build the mission graph from loaded district anchors. `districts` is set when called with a loaded world (L10 resolves D-CURE itself). */
  mission(resolve: (district: DistrictId, anchor: string) => Anchor, districts: DistrictWorld | null): MissionDef;
  /** Layout preparation before the DistrictWorld is built (L2 also takes the L1 aftermath). */
  prepareLayouts?(layouts: DistrictLayout[], aftermath: L1Aftermath | null): DistrictLayout[];
  /** World services that live without or before the Mission. Runs at its fixed point in loadComposition, puts its services into
   *  `world.levelServices` before constructing them (they find each other there) and registers its own sim.tick listeners in
   *  their fixed order. */
  installWorld?(world: SimWorld, carry: LevelCarryIn): void;
  /** Mission-bound controller, constructed in the Mission constructor before MissionState exists; null when the def does not ask for it. */
  createController(mission: Mission): LevelController | null;
  /** Campaign/composition-root policy (Game.ts, tools/sim-runner/levels.ts). */
  readonly campaign: LevelCampaign;
  /** What shared views may ask about this level (levelPresentation.ts). */
  readonly presentation?: LevelPresentation;
}

/** Campaign policy for the composition roots. */
export interface LevelCampaign {
  /** loadComposition arguments from the campaign save (L2 aftermath, L7/L8 carried survivors, L8 companion). */
  carryIn?(campaign: CampaignSave | null | undefined): LevelCarryIn;
  /** Called after the campaign is applied and before the mission graph loads (L7 prepares its encounters; begin() prepares again). */
  onLoaded?(world: SimWorld): void;
  /** Starts with an empty rack (L1). */
  readonly startsUnarmed?: boolean;
}

/** Mission-bound lifecycle. Every member is optional; an adapter exposes only the hooks Mission calls for its level. */
export interface LevelController {
  readonly id: LevelId;
  /** Right after MissionState is created. */
  init?(): void;
  /** Mission.prepare: install the initial cast while loading. */
  prepare?(): void;
  /** Mission.begin, after onStart/activate/flushCheckpoint. */
  begin?(): void;
  /** Each tick while playing, before step evaluation. */
  update?(): void;
  /** Before a step completes. */
  beforeComplete?(objectiveId: string, cheat: boolean): void;
  /** After a step completes. */
  completed?(objectiveId: string, cheat: boolean): void;
  /** Cheat/test advance when no objective is active. Returns whether it advanced. */
  advance?(): boolean;
  /** loadCheckpoint graph walk: fast-forward a scripted gap with no objective. */
  fastForwardGap?(): boolean;
  /** Subtitle duration for a radio line; undefined = 300 ticks. */
  radioTicks?(lineId: string): number | undefined;
  /** Outbreak result counters (inside Mission's own subscription). */
  noteCivilian?(kind: 'turned' | 'escaped', id: number): void;
  /** Extra result fields, called before the stats are cloned into the result. */
  result?(): Partial<MissionResult> & Record<string, unknown>;
  /** After the result is built, before 'level.completed'. */
  end?(): void;
  /** Go straight to progression after the result. */
  readonly autoContinue?: boolean;
  /** Checkpoint to use on a failure. */
  failCheckpoint?(reason: FailReason, reached: (id: string) => boolean): string | undefined;
  /** Death keeps the live world instead of restoring a checkpoint. */
  keepsWorldOnDeath?(): boolean;
  /** Extra work when the world is kept. */
  onKeptWorldRespawn?(): void;

  // ---- Checkpoint contract (Mission.capture / restore / loadResume) ----
  /** Filter entities captured into a checkpoint. */
  filterCaptured?(entities: EntitySnapshot[], checkpointId: string | null): EntitySnapshot[];
  /** Read-only capture of what survives a death retry; called once at the top of restore() (never on resume). Side-effect free. */
  retainOnRetry?(checkpointId: string): unknown;
  /** Replace the whole restore; true = handled. */
  interceptRetry?(): boolean;
  /** After the checkpoint state is assigned. */
  patchRestoredState?(retained: unknown): void;
  /** On the cloned checkpoint entities before EntityStore.restore. */
  patchRestoredEntities?(entities: EntitySnapshot[], retained: unknown): void;
  /** Right after world.npcs.restore(delta). */
  onEntitiesRestored?(delta: number): void;
  /** Right after the checkpoint seams are restored. */
  afterSeams?(retained: unknown, resume: boolean): void;
  /** After vehicles/gates/zones are rebuilt. */
  onRestored?(delta: number): void;
  /** Checkpoint seams of the controller, keyed by their saved names. */
  seams?(): Readonly<Record<string, SnapshotSeam>>;
  /** Extra getState() keys. */
  stateSnapshot?(): Record<string, unknown>;
  /** Mission.dispose. */
  dispose?(): void;
}

/** World services created by installWorld. */
export interface LevelWorldServices {
  /** Checkpoint seams keyed by their saved names. */
  seams(): Readonly<Record<string, SnapshotSeam>>;
  /** Extra getState() keys. */
  stateSnapshot(): Record<string, unknown>;
}
