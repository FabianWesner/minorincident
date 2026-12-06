/** Owns the level's A/B tour campaign seed, authored route inputs and scripted actor selection. */
import { ordinaryTourData, type TourData } from '../tourData';
import { declaredCampaignEntry } from '../../../../../src/sim/progression/Campaign';
export const tourData: TourData = { ...ordinaryTourData('L3'), seedCampaign: () => declaredCampaignEntry('tourStart3', 'L10'), findingIds: ['l3-gaps'] };
