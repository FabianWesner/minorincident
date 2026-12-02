/** Combines shared follower seed evidence while level packages own stage-specific receipt additions. */
import type { NativeReceipt } from '../../accept/probe';
import type { StageResult } from '../../threat/stageJobs';
export interface StageReceiptContext {
  revision: string;
  follower(seed: number): StageResult['follower'];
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
      companions: base.observation?.corgi.ids ?? [],
      phases: base.threat?.phases ?? [],
    },
    ...[2, 3].map(
      seed =>
        context.follower(seed) ?? {
          seed,
          valid: false,
          companions: [],
          phases: [],
          error: 'Missing seed stage',
        },
    ),
  ];
}
