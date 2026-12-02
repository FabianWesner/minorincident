/** Owns level-specific native acceptance clocks and extra row evidence. */
import { ordinaryAcceptance, type AcceptancePolicy } from '../acceptancePolicy';
import { l5 } from '../../../../../src/levels/L5/data';
export const acceptancePolicy: AcceptancePolicy = {
  ...ordinaryAcceptance,
  escortRow: 'L5-08',
  clock({ state, competent }) {
    const miaFound = state.l5?.survivors.some(survivor => survivor.key === l5.firstRescue.route[0] && survivor.status !== 'hidden');
    const unclocked = !competent && !miaFound;
    return {
      unclocked,
      noClockYet: !miaFound,
      hardFields: unclocked ? { miaFound: false } : {},
      firstFields: { miaFound: !!miaFound },
      firstClause: 'stationary first real player attack (Mia-found clock)',
    };
  },
};
