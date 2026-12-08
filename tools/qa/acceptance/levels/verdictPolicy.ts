/** Defines the extra verdict evidence owned by a level; shared thresholds and output ordering stay in the runner. */
import type { NativeStage, StageResult } from '../../threat/stageJobs';
import type { LevelReceipt } from '../../threat/verdict';
import type { ThreatObservation } from '../../accept/observer';
import type { LevelReport } from '../../../sim-runner/levels';
export type StageLookup = (id: string) => StageResult;
import type { Add, CriterionPhase } from '../../threat/criteria';
export interface VerdictPolicy {
  focus(phase: CriterionPhase, receipt: LevelReceipt | undefined, add: Add): void;
  source(stage: StageResult): NativeStage | undefined;
  multiSeedPace: boolean;
  paceRunCount: number;
  multiSeedRate: boolean;
  passiveCompletion: boolean;
  kitingOnFoot: boolean;
  completedWindows: boolean;
  skilledFloor: { key: string; rate: number } | null;
  zeroAttackExempt(key: string): boolean;
  early(stage: StageLookup, observation: ThreatObservation | null, flags: string[]): Partial<LevelReceipt>;
  skilled(observation: ThreatObservation | null, run: LevelReport | null, flags: string[]): void;
  enrich(receipt: LevelReceipt, stage: StageLookup): void;
  tenRun(stage: StageLookup): { flags: string[]; evidence?: unknown };
}
export const ordinaryVerdict: VerdictPolicy = {
  focus: () => {},
  source: stage => stage.native,
  multiSeedPace: false,
  paceRunCount: 3,
  multiSeedRate: false,
  passiveCompletion: false,
  kitingOnFoot: true,
  completedWindows: false,
  skilledFloor: null,
  zeroAttackExempt: () => false,
  early: () => ({}),
  skilled: () => {},
  enrich: () => {},
  tenRun: () => ({ flags: [] }),
};
