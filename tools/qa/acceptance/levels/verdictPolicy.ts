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
  /** Announced waves whose G-22 first attack is judged as the mean over skilled seeds 1..`seeds` (absent = per run, seed 1). */
  waveFirstAttackSeeds: { seeds: number; waves: readonly string[] } | null;
  passiveCompletion: boolean;
  kitingOnFoot: boolean;
  completedWindows: boolean;
  skilledFloor: { key: string; rate: number } | null;
  zeroAttackExempt(key: string): boolean;
  early(stage: StageLookup, observation: ThreatObservation | null, flags: string[]): Partial<LevelReceipt>;
  /** `seed(n)` is skilled seed n's observation (seed 1 = `observation`), for rows a level judges over several seeds. */
  skilled(
    observation: ThreatObservation | null,
    run: LevelReport | null,
    flags: string[],
    seed: (n: number) => ThreatObservation | null,
  ): void;
  enrich(receipt: LevelReceipt, stage: StageLookup): void;
}
export const ordinaryVerdict: VerdictPolicy = {
  meanRows: [],
  focus: () => {},
  source: stage => stage.native,
  multiSeedPace: false,
  kitingSeeds: 1,
  waveFirstAttackSeeds: null,
  passiveCompletion: false,
  kitingOnFoot: true,
  completedWindows: false,
  skilledFloor: null,
  zeroAttackExempt: () => false,
  early: () => ({}),
  skilled: () => {},
  enrich: () => {},
};
