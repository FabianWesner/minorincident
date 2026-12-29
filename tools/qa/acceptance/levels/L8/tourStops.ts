/** Owns the ordered A/B visual tour stops and their setup/finding identifiers for this level. */
import type { TourStop } from '../../../tour-types';
export const tourStops: TourStop[] = [
  { id: 'l8-start', level: 'L8', title: 'Zoo: sanctuary start' },
  { id: 'l8-gate', level: 'L8', title: 'Zoo: breached gate', setup: 'l8-breach', anchor: 'tunnel-outlet-1' },
  { id: 'l8-handover', level: 'L8', title: 'Zoo: escape route handover', setup: 'l8-escape', anchor: 'exit' },
  { id: 'l8-finale', level: 'L8', title: 'Zoo: APC boarding finale', setup: 'l8-departure', anchor: 'exit' },
];
declare module '../../../tour-types' {
  interface TourSetups {
    'l8-breach': true;
    'l8-escape': true;
    'l8-departure': true;
  }
}
