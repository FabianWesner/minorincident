/** Owns the level's A/B tour campaign seed, authored route inputs and scripted actor selection. */
import { ordinaryTourData, type TourData } from '../tourData';
import { cure } from '../../../../../src/levels/L10/district';
export const tourData: TourData = {
  ...ordinaryTourData('L10'),
  earlySave: 'L10-default',
  routes(stop) {
    if (!stop.checkpoint) return {};
    const region = cure.regions.findIndex(r => r.checkpoint === stop.checkpoint),
      target = cure.anchors[stop.checkpoint];
    if (!target) throw new Error(`Missing authored L10 checkpoint anchor ${stop.checkpoint}`);
    return {
      walkRoute: [...cure.regions.slice(0, region < 0 ? cure.regions.length : region).flatMap(r => r.route), target].map(p => [...p]),
    };
  },
};
