/** Owns the level's A/B tour campaign seed, authored route inputs and scripted actor selection. */
import { ordinaryTourData, type TourData } from '../tourData';
import { crossing } from '../../../../../src/content/districts/crossing';
export const tourData: TourData = {
  ...ordinaryTourData('L9'),
  routes: () => ({ driveRoute: crossing.routes.find(r => r.id === 'road')!.points }),
};
