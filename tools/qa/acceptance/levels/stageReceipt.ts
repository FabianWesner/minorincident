/** Combines shared follower seed evidence while level packages own stage-specific receipt additions. */
import type { NativeReceipt } from '../../accept/probe';
import type { StageResult } from '../../threat/stageJobs';
export interface StageReceiptContext {
  stage(seed: number): StageResult | undefined;
  acceptance(seed: number): NativeReceipt | undefined;
}
export type StageReceipt = (base: NativeReceipt, context: StageReceiptContext) => Promise<NativeReceipt>;
export const ordinaryStageReceipt: StageReceipt = async base => base;

export function addFollowerSeeds(base: NativeReceipt, context: StageReceiptContext): void {
  base.followerPaceSeeds = [
    {
      seed: 1,
      outcome: base.run?.outcome,
      nativeStateHash: base.nativeStateHash ?? undefined,
      valid: !!base.run?.completed && !base.error,
      companions: base.threat?.companionIds ?? [],
      phases: base.threat?.phases ?? [],
    },
    ...[2, 3].map(seed => {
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
