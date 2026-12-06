/** Owns the level's A/B tour campaign seed, authored route inputs and scripted actor selection. */
import { ordinaryTourData, type TourData } from '../tourData';
import { declaredCampaignEntry } from '../../../../../src/sim/progression/Campaign';
export const tourData: TourData = {
  ...ordinaryTourData('L1'),
  seedCampaign: () => declaredCampaignEntry('tourStart1', 'L10'),
  findingIds: ['depot-clerk', 'lab-handover', 'hats-glasses'],
  scriptedNpc: proof => proof.l1?.clerkId ?? undefined,
};
