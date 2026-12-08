/** Adds the level's native stage evidence and seed receipts to its acceptance result. */
import { type StageReceipt } from '../stageReceipt';
import { armyLineVerdict } from './armyLine';
import type { ArmyLineVerdict } from './armyLine';
export const stageReceipt: StageReceipt = async (base, context) => {
  const highSeeds = Array.from({ length: 10 }, (_, i) => i + 1).map(seed => {
    const result = context.stage(seed), army = result?.l3?.army;
    return army ?? { seed, valid: false, army: null, attacksPerMinute: null };
  });
  base.l3ArmyThreeSeed = base.l3Army ?? armyLineVerdict(highSeeds.slice(0, 3));
  base.l3Army = armyLineVerdict(highSeeds);
  if (!base.seedReceipts) base.seedReceipts = [2, 3].map(seed => context.acceptance(seed)).filter((row): row is NonNullable<typeof row> => !!row);
  base.tenRunQuality = 'high';

  return base;
};

declare module '../../../accept/probe' {
  interface NativeReceipt {
    l3ArmyThreeSeed?: ArmyLineVerdict;
  }
}
