import { levelPackages } from './levelRegistry';
import { sandboxMissionId, type SandboxMissionId } from '../../core/ids';
import type { LevelId } from './level';
import type { QualityTier } from '../../core/Quality';
import type { Tier } from '../../content/districts/types';
/** Defines the small scene-fixture port consumed by level-owned staging code without importing the browser lab. */
import type { SimWorld } from '../root/SimWorld';
import type { EntitySnapshot } from '../world/types';
import type { CampaignSave } from '../progression/Campaign';
import type { NavGrid } from '../nav/NavGrid';
// Level packages augment their own scene configuration fields.
export interface LevelSceneSpec {
  layout?: { level?: string };
}
export interface LabFixtureActor {
  kind: string;
  at?: readonly number[];
  look?: { model?: string };
}
export interface LabFixtureSpec extends LevelSceneSpec {
  actors?: LabFixtureActor[];
}
/** Mega-pursuit samples a Scene Lab fixture collects for `metrics.megaAlpha`. */
export interface LabMegaProbe {
  last: { x: number; z: number; mode: string } | null;
  speeds: number[];
  stepMaxM: number;
  stepFrame: number;
  modes: Record<string, number>;
  samples: { frame: number; d: number; mode: string; band: string | null }[];
  stuckLevelMax: number;
  distanceMinM: number;
}
/** Mounted-minigun counters a Scene Lab fixture collects for `metrics.minigun`. */
export interface LabGunProbe {
  hudFrames: number;
  hudHeatErrorMax: number;
  rounds: number;
  heatPeak: number;
  lockedFrames: number;
  mountedFrames: number;
  firstRoundFrame: number;
  dismountTicks: number[];
  /** Lowest courier feet height from the first mount on (a dismount that drops her off the deck shows here). */ feetMin: number;
}
/** Cure-finale counters a Scene Lab fixture collects for `metrics.cure`. */
export interface LabCureProbe {
  mistPuffs: number;
  smokeOverBudget: number;
  healthyDamage: number;
  lateDeaths: number;
  insideMisses: number;
  health: Record<string, number>;
  chargeTicks: number;
  insideFrames: number;
  boundaryFrames: number;
  outsideFrames: number;
  outsideAdvance: number;
  releaseCount: number;
  radius: number;
  titleFrames: number;
  creditsFrames: number;
  playableTravel: number;
  survivors: number;
  fanFrames: number;
  pullScale: number;
  last: { x: number; z: number; charge: number; angles: Record<string, number> } | null;
  samples: { frame: number; charge: number; distance: number; radius: number; phase: string | null; fanLevel: number }[];
}
export interface LabFixtureHost {
  vehicles: Map<string, number>;
  teleport(entity: EntitySnapshot, position: { x: number; z: number }): void;
  registerActor(id: string, entity: EntitySnapshot, definition?: { kind: 'pedestrian' | 'infected'; archetype?: string }): void;
  /** The lab's frame clock (the Scene Lab frame counter). */
  frame(): number;
  /** Install the fixture's campaign save, so the scene runs the level's campaign. */
  setCampaign(save: CampaignSave): void;
  setMegaProbe(probe: LabMegaProbe | null): void;
  setGunProbe(probe: LabGunProbe | null): void;
  setCureProbe(probe: LabCureProbe | null): void;
}
export type LabFixture = (world: SimWorld, spec: LabFixtureSpec, host: LabFixtureHost) => void;

/** Authoring choices for a synthetic scene crop, contributed by the owning packages. */
export interface LabLayoutRules {
  /** The synthetic crop's own sandbox id, or the level whose hooks a level-owned layout keeps. */
  compositionId: LevelId | SandboxMissionId;
  authoredStart: boolean;
  fullColliders: boolean;
  sourceLights: boolean;
  allAnchors: boolean;
  preserveLights: boolean;
  protectedLights: { assetId: string; id: string; offAt: Tier; railJoints: boolean }[];
  roomDistricts: string[];
}
declare module './level' {
  interface LevelPackageViews {
    readonly lab?: { layout(spec: LevelSceneSpec): Partial<LabLayoutRules> };
  }
}
export function sceneLayoutRules(spec: LevelSceneSpec): LabLayoutRules {
  const rules: LabLayoutRules = {
    compositionId: sandboxMissionId('scene-lab'),
    authoredStart: false,
    fullColliders: false,
    sourceLights: false,
    allAnchors: false,
    preserveLights: false,
    protectedLights: [],
    roomDistricts: [],
  };
  for (const pkg of levelPackages()) {
    const own = pkg.lab?.layout(spec);
    if (!own) continue;
    if (own.compositionId) rules.compositionId = own.compositionId;
    rules.authoredStart ||= !!own.authoredStart;
    rules.fullColliders ||= !!own.fullColliders;
    rules.sourceLights ||= !!own.sourceLights;
    rules.allAnchors ||= !!own.allAnchors;
    rules.preserveLights ||= !!own.preserveLights;
    rules.protectedLights.push(...(own.protectedLights ?? []));
    rules.roomDistricts.push(...(own.roomDistricts ?? []));
  }
  return rules;
}

// eslint-disable-next-line @typescript-eslint/no-empty-object-type
export interface LevelVehicleSpec {}

/** Actor equipment contributed by level packages to Scene Lab. */
export interface LabAllySpec {
  role?: 'officer' | 'soldier' | 'civilian' | 'firefighter';
  follow?: string;
  slot?: number;
  weapon?: 'rifle' | 'hmg' | 'pistol' | 'hunting-rifle' | 'pipe' | 'bat' | 'crowbar';
}
export type LabAllySetup = (
  entity: EntitySnapshot,
  civilian: NonNullable<EntitySnapshot['civilian']>,
  spec: LabAllySpec,
  leaderId?: number,
) => void;
declare module './levelTools' {
  interface LevelTools {
    'scene-ally': LabAllySetup;
  }
}

/** Per-frame finale-sampler inputs the Scene Lab passes to the owning level's probe (`scene-cure-sample`). */
export interface LabCureSampleHost {
  frame: number;
  /** The scene's actors (id, kind, entity id), in registration order. */
  actors: Iterable<{ id: string; kind: string; entity: number }>;
  /** The visible campaign overlay root (epilogue title and credits elements). */
  campaignRoot: { hidden: boolean; querySelector(selector: string): { textContent: string | null } | null };
  tier: QualityTier;
  puffs(): number;
  machinery(): { active: boolean; level: number; angles: Record<string, number> } | null | undefined;
  epilogueScale(): number;
}
/** The owning level's finale probe: reads live mission/world/view state into its Scene Lab stats. */
export type LabCureSampler = (world: SimWorld, stats: LabCureProbe, host: LabCureSampleHost) => void;
/** An authored encounter the owning level can add to a Scene Lab scene. */
export interface LabEncounterHost {
  /** Select the authored encounter requested by this owner's scene configuration. */
  id(spec: LevelSceneSpec): string | undefined;
  /** The scene actors this encounter appends (empty for an unknown id). */
  actors(id: string): LabFixtureActor[];
  /** A clear spawn point near the authored slot (null when none). */
  place(nav: NavGrid, slot: { x: number; z: number; archetype: string }, id: string): { x: number; z: number } | null;
  /** State a freshly spawned encounter actor starts in. */
  spawned?(world: SimWorld, entity: EntitySnapshot, id: string): void;
}
declare module './levelTools' {
  interface LevelTools {
    'scene-cure-sample': LabCureSampler;
    'scene-encounter': LabEncounterHost;
  }
}
