/** Adds the level's native stage evidence and seed receipts to its acceptance result. */
import { type StageReceipt, addFollowerSeeds } from '../stageReceipt';
import { probeLevel, provenance } from '../../../accept/probe';
export const stageReceipt: StageReceipt = async (base, context) => {
  base.seedReceipts = [
    await probeLevel('L5', 'low', 'complete', provenance(context.revision, 'L5'), 2),
    await probeLevel('L5', 'low', 'complete', provenance(context.revision, 'L5'), 3),
  ];

  addFollowerSeeds(base, context);

  return base;
};
