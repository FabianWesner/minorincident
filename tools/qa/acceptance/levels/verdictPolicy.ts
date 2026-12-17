/** Defines the extra verdict evidence owned by a level; shared thresholds and output ordering stay in the runner. */
import type { NativeStage, StageResult } from '../../threat/stageJobs';
import type { LevelReceipt } from '../../threat/verdict';
import type { ThreatObservation } from '../../accept/observer';
import type { LevelReport } from '../../../sim-runner/levels';
export type StageLookup = (id: string) => StageResult;
import type { Add, CriterionPhase } from '../../threat/criteria';
import type { MeanRow } from '../../accept/tenRunRows';
export interface VerdictPolicy {
  meanRows: readonly MeanRow[];
  focus(phase: CriterionPhase, receipt: LevelReceipt | undefined, add: Add): void;
  source(stage: StageResult): NativeStage | undefined;
  multiSeedPace: boolean;
  /** Skilled seeds 1..n whose 20 s kiting samples are pooled into the kiting rows (1 = seed 1 only). */
  kitingSeeds: number;
  passiveCompletion: boolean;
  kitingOnFoot: boolean;
  completedWindows: boolean;
  skilledFloor: { key: string; rate: number } | null;
  zeroAttackExempt(key: string): boolean;
  early(stage: StageLookup, observation: ThreatObservation | null, flags: string[]): Partial<LevelReceipt>;
  skilled(observation: ThreatObservation | null, run: LevelReport | null, flags: string[]): void;
  enrich(receipt: LevelReceipt, stage: StageLookup): void;
}
export const ordinaryVerdict: VerdictPolicy = {
  meanRows: [],
  focus: () => {},
  source: stage => stage.native,
  multiSeedPace: false,
  kitingSeeds: 1,
  passiveCompletion: false,
  kitingOnFoot: true,
  completedWindows: false,
  skilledFloor: null,
  zeroAttackExempt: () => false,
  early: () => ({}),
  skilled: () => {},
  enrich: () => {},
};
