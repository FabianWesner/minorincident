/** Adds the level's native stage evidence and seed receipts to its acceptance result. */
import { type StageReceipt, addFollowerSeeds } from '../stageReceipt';
export const stageReceipt: StageReceipt = async (base, context) => {
  addFollowerSeeds(base, context);

  return base;
};
