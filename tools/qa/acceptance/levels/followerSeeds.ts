/** Adds native follower measurements for the extra seeds requested by a level QA policy. */
import type { NativeReceipt } from '../../accept/probe';
import { extraFollowerPaceSeeds } from '../../threat/followerPaceSeeds';
export async function addFollowerSeeds(receipt: NativeReceipt): Promise<void> {
  receipt.followerPaceSeeds = [
    {
      seed: 1,
      outcome: receipt.run?.outcome,
      nativeStateHash: receipt.nativeStateHash ?? undefined,
      valid: !!receipt.run?.completed && !receipt.error,
      companions: receipt.observation?.corgi.ids ?? [],
      phases: receipt.threat?.phases ?? [],
    },
    ...(await extraFollowerPaceSeeds(receipt.level, receipt.tier)),
  ];
}
