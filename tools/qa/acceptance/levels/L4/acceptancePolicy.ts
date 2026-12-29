/** Owns level-specific native acceptance clocks and extra row evidence. */
import { ordinaryAcceptance, type AcceptancePolicy } from '../acceptancePolicy';
export const acceptancePolicy: AcceptancePolicy = {
  ...ordinaryAcceptance,
  markerHandoffs: ['l4-cellar-door'],
  skilledRate: false,
  report(context, attack, combat) {
    context.add(
      attack.id,
      'post-opening legal ground or barrier path for every sampled infected',
      combat.legalPaths ?? null,
      'every sampled infected has a proven legal route after first physical breach/gate opening; any unproven route keeps the no-permanent-trap clause open',
      combat.legalPaths?.samples && combat.legalPaths.minimumPercent === 100 ? true : undefined,
    );
  },
};
