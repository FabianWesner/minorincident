/** Owns the level's A/B tour campaign seed, authored route inputs and scripted actor selection. */
import { ordinaryTourData, type TourData } from '../tourData';
export const tourData: TourData = { ...ordinaryTourData('L4'), seedLevel: 'L10', findingIds: ['l4-tank'] };
