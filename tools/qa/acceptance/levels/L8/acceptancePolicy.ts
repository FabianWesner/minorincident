/** Owns the level's reused marker destinations for native acceptance evidence. */
import { ordinaryAcceptance, type AcceptancePolicy } from '../acceptancePolicy';
export const acceptancePolicy: AcceptancePolicy = { ...ordinaryAcceptance, markerHandoffs: ['l8-route'] };
