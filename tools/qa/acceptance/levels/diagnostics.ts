/** Defines shared diagnostic settings; level packages provide their cases and observation projections. */
import type { CampaignSave } from '../../../../src/sim/progression/Campaign';
import type { SimWorld } from '../../../../src/sim/root/SimWorld';
import type { DistrictId } from '../../../../src/content/districts/types';
import type { ProgressionPreset } from '../../../../src/sim/progression/Campaign';
import type { LevelBrowserTools } from '../../../../src/render/levelTools';
/** Browser tools that can introduce a seeded state at an anchor resolved by `seedAnchor`. */
type SeedAnchorToolKey = {
  [Key in keyof LevelBrowserTools]: LevelBrowserTools[Key] extends (game: never) => {
    introduce(at: readonly [number, number]): void;
  }
    ? Key
    : never;
}[keyof LevelBrowserTools];
export const ordinaryDiagnostics = {
  /** Hiss fixtures opt into effects without changing their owning level's runtime. */
  hiss: { fire: false, spawn: false },
  /** Shared tolerance for QA bounds checks. */
  boundsMargin: 0.16,
  /** Optional checkpoint requested by a QA capture. */
  qualityCheckpoint: undefined as string | undefined,
  /** Default progression state for seed-based QA cases. */
  defaultSeedPreset: null as ProgressionPreset | null,
  /** Resolves a requested QA seed anchor for this level. */
  seedAnchor: (() => undefined) as (checkpoint?: string, anchor?: string) => readonly [number, number] | undefined,
  /** Names the browser tool used to introduce that seed state. */
  seedAnchorTool: null as SeedAnchorToolKey | null,
  /** Projects save fields used in QA failure evidence. */
  saveSummary: (() => ({})) as (save: CampaignSave) => Record<string, unknown>,
  /** Projects level state used in native-runner evidence. */
  nativeSummary: (() => ({})) as (world: SimWorld) => Record<string, unknown>,
  /** Prefix for temporary assets created only by an acceptance run. */
  assetTemporaryPrefix: null as string | null,
  /** District used to resolve the acceptance level's glass fixtures. */
  glassDistrict: null as DistrictId | null,
  /** Gear progression comparisons exercised by shared QA. */
  gearCases: [] as readonly { level: string; save: ProgressionPreset; expectTier: number; time?: string }[],
  /** Photo positions used by QA capture and its scoring sheets. */
  reviewSpots: [] as readonly { id: string; name: string; x: number; z: number }[],
  /** Ordered scene cases used by acceptance visual capture. */
  crowdScenes: [] as readonly { order: number; name: string }[],
  /** Vehicle states sampled by the shared motion recorder. */
  vehicleModes: [] as readonly { id: string; level: string; frames: number; captureFrom: string; order: number; fixture?: string }[],
  /** Headless camera scale contribution; level-specific framing stays with its owning package. */
  viewScale: undefined as ((world: SimWorld) => number) | undefined,
};
