/** Combines shared follower seed evidence while level packages own stage-specific receipt additions. */
import type { NativeReceipt } from '../../accept/probe';
import type { StageResult } from '../../threat/stageJobs';
export interface StageReceiptContext {
  stage(seed: number): StageResult | undefined;
  acceptance(seed: number): NativeReceipt | undefined;
  paceRunCount?: number;
}
export type StageReceipt = (base: NativeReceipt, context: StageReceiptContext) => Promise<NativeReceipt>;
export const ordinaryStageReceipt: StageReceipt = async base => base;

export function addFollowerSeeds(base: NativeReceipt, context: StageReceiptContext): void {
  const first = context.paceRunCount === 10 ? context.acceptance(1) ?? base : base;
  base.followerPaceSeeds = [
    {
      seed: 1,
      outcome: first.run?.outcome,
      nativeStateHash: first.nativeStateHash ?? undefined,
      valid: !!first.run?.completed && !first.error,
      companions: first.threat?.companionIds ?? [],
      phases: first.threat?.phases ?? [],
    },
    ...Array.from({ length: (context.paceRunCount ?? 3) - 1 }, (_, i) => i + 2).map(seed => {
      const stage = context.stage(seed), receipt = context.acceptance(seed), observation = receipt?.threat ?? stage?.native?.observation;
      if (stage?.follower) return stage.follower;
      return {
        seed,
        valid: !!receipt?.run?.completed && !receipt.error,
        companions: observation?.companionIds ?? [],
        phases: observation?.phases ?? [],
        outcome: receipt?.run?.outcome,
        nativeStateHash: receipt?.nativeStateHash ?? undefined,
        error: receipt?.error ?? stage?.error,
      };
    }),
  ];
}
