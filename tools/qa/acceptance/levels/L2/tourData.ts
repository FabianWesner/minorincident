/** Owns the level's A/B tour campaign seed, authored route inputs and scripted actor selection. */
import { ordinaryTourData, type TourData } from '../tourData';
import { declaredCampaignEntry } from '../../../../../src/sim/progression/Campaign';
export const tourData: TourData = { ...ordinaryTourData('L2'), seedCampaign: () => declaredCampaignEntry('tourStart2', 'L10'), findingIds: ['sitters-benches'] };
