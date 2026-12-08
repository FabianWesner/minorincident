import type { StageReceipt } from '../stageReceipt';
export const stageReceipt: StageReceipt = async (base, context) => {
  if (!base.seedReceipts) base.seedReceipts = [2, 3].map(seed => context.acceptance(seed)).filter((run): run is NonNullable<typeof run> => !!run);
  return base;
};
