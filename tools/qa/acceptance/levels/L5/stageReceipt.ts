/** Adds the level's native stage evidence and seed receipts to its acceptance result. */
import { type StageReceipt } from '../stageReceipt';
import { addFollowerSeeds } from '../stageReceipt';
export const stageReceipt: StageReceipt = async (base, context) => {
  const high = Array.from({ length: 10 }, (_, i) => context.acceptance(i + 1));
  base.tenRunAttackStarts = high.map((row, i) => {
    const phase = row?.threat?.phases.find(item => item.key === 'step/look');
    return { seed: i + 1, valid: !!row?.run?.completed && !row.error, value: phase ? phase.attacksPerMinute + phase.groupAttacksPerMinute : null };
  });
  if (!base.seedReceipts) base.seedReceipts = high.slice(1, 3).filter((row): row is NonNullable<typeof row> => !!row);
  base.tenRunQuality = 'high';
  addFollowerSeeds(base, { ...context, paceRunCount: 10 });
  return base;
};
