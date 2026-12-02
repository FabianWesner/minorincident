/** Owns level-specific native acceptance clocks and extra row evidence. */
import { ordinaryAcceptance, type AcceptancePolicy } from '../acceptancePolicy';
export const acceptancePolicy: AcceptancePolicy = { ...ordinaryAcceptance, escortRow: 'L7-09' };
