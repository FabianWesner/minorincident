/** Owns the level's A/B tour campaign seed, authored route inputs and scripted actor selection. */
import { ordinaryTourData, type TourData } from '../tourData';
import { progressedSeed } from '../../campaignOrder';
export const tourData: TourData = { ...ordinaryTourData('L3'), seedLevel: progressedSeed(), findingIds: ['l3-gaps'] };
