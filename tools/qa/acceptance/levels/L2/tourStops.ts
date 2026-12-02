/** Owns the ordered A/B visual tour stops and their setup/finding identifiers for this level. */
import type { TourStop } from '../../../tour-types';
export const tourStops: TourStop[] = [
  {
    id: 'l2-ride-start',
    level: 'L2',
    title: 'Ride start: bench sitters and accessories',
    setup: 'l2-benches',
    anchor: 'l2-bench-2',
    findings: ['sitters-benches', 'hats-glasses'],
  },
];
declare module '../../../tour-types' {
  interface TourSetups {
    'l2-benches': true;
  }
  interface TourFindings {
    'sitters-benches': true;
    'hats-glasses': true;
  }
}
