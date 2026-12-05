/** Defines shared diagnostic settings; level packages provide their cases and observation projections. */
import type { CampaignSave } from '../../../../src/sim/progression/Campaign';
import type { SimWorld } from '../../../../src/sim/root/SimWorld';
import type { DistrictId } from '../../../../src/content/districts/types';
import type { ProgressionPreset } from '../../../../src/sim/progression/Campaign';
import type { AudioCue } from '../../../../src/data/audioCues';
export const ordinaryDiagnostics = {
  hiss: { fire: false, spawn: false },
  boundsMargin: 0.16,
  qualityCheckpoint: undefined as string | undefined,
  defaultSeedPreset: null as ProgressionPreset | null,
  seedAnchor: (() => undefined) as (checkpoint?: string, anchor?: string) => readonly [number, number] | undefined,
  saveSummary: (() => ({})) as (save: CampaignSave) => Record<string, unknown>,
  nativeSummary: (() => ({})) as (world: SimWorld) => Record<string, unknown>,
  staticBakeDistricts: [] as readonly string[],
  assetTemporaryPrefix: null as string | null,
  glassDistrict: null as DistrictId | null,
  gearCases: [] as readonly { level: string; save: ProgressionPreset; expectTier: number; time?: string }[],
  crowdScenes: [] as readonly { order: number; name: string }[],
  civilianModels: [] as readonly string[],
  audioSynthesis: {} as Record<string, (cue: AudioCue, rate: number) => Float32Array>,
  vehicleModes: [] as readonly { id: string; level: string; frames: number; captureFrom: string; order: number; fixture?: string }[],
};
