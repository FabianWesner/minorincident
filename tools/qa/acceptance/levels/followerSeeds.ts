/** Adds follower votes, reusing full seed receipts when they already contain the samples. */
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
    ...(receipt.seedReceipts
      ? receipt.seedReceipts.map(extra => ({
          seed: extra.seed,
          valid: !!extra.run?.completed && !extra.error,
          companions: extra.observation?.corgi.ids ?? [],
          phases: extra.threat?.phases ?? [],
          outcome: extra.run?.outcome,
        }))
      : await extraFollowerPaceSeeds(receipt.level, receipt.tier)),
  ];
}
