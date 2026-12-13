/**
 * Seed extras (seeds 2 and 3 of a native policy, `addSeedReceipts`) measured by separate sharded-acceptance units
 * (`accept.ts --only native --seed N`). With QA_ACCEPT_SEED_PARTS=1 the run that needs them takes the stored receipt
 * when its source and observer hashes match, instead of running that seed again; otherwise nothing changes.
 */
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { atomicJson, reportRoot } from './output';
import type { NativeReceipt, Tier } from './probe';

const path = (level: string, tier: Tier, policy: string, seed: number) =>
  join(reportRoot, 'receipts', 'seed-parts', `${level}-${tier}-${policy}-${seed}.json`);

export function storedSeed(
  level: string,
  tier: Tier,
  policy: string,
  seed: number,
  identity: { sourceHash: string; observerHash: string },
): NativeReceipt | undefined {
  if (process.env.QA_ACCEPT_SEED_PARTS !== '1' || !existsSync(path(level, tier, policy, seed))) return undefined;
  const saved = JSON.parse(readFileSync(path(level, tier, policy, seed), 'utf8')) as NativeReceipt;
  return saved.sourceHash === identity.sourceHash && saved.observerHash === identity.observerHash && !saved.error ? saved : undefined;
}

export const storeSeed = (receipt: NativeReceipt) => atomicJson(path(receipt.level, receipt.tier, receipt.policy, receipt.seed), receipt);
