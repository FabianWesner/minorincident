/** Owns the level's A/B tour campaign seed, authored route inputs and scripted actor selection. */
import { ordinaryTourData, type TourData } from '../tourData';
import { progressedSeed } from '../../campaignOrder';
export const tourData: TourData = {
  ...ordinaryTourData('L1'),
  seedLevel: progressedSeed(),
  findingIds: ['depot-clerk', 'lab-handover', 'hats-glasses'],
  scriptedNpc: proof => proof.l1?.clerkId ?? undefined,
};
