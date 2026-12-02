/** Owns level-specific native acceptance clocks and extra row evidence. */
import { ordinaryAcceptance, type AcceptancePolicy } from '../acceptancePolicy';
export const acceptancePolicy: AcceptancePolicy = {
  ...ordinaryAcceptance,
  completedPhase: true,
  finishedDefense({ observation }, combat) {
    return (
      combat.seconds > 0 &&
      observation.ledger.some(
        event => event.type === 'l3.fallback' && Math.abs(event.tick / 60 - combat.startSeconds - combat.seconds) <= 1 / 60 + 1e-6,
      )
    );
  },
};
