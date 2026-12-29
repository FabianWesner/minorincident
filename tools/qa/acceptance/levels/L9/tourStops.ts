/** Owns the ordered A/B visual tour stops and their setup/finding identifiers for this level. */
import type { TourStop } from '../../../tour-types';
export const tourStops: TourStop[] = [
  { id: 'l9-start', level: 'L9', title: 'Crossing: transport start' },
  { id: 'l9-gate', level: 'L9', title: 'Crossing: outskirts approach', setup: 'l9-approach' },
  { id: 'l9-handover', level: 'L9', title: 'Crossing: crawl clear of the wreck', setup: 'l9-crawl' },
  { id: 'l9-finale', level: 'L9', title: 'Crossing: bridge collapse', setup: 'l9-fall' },
];
declare module '../../../tour-types' {
  interface TourSetups {
    'l9-approach': true;
    'l9-crawl': true;
    'l9-fall': true;
  }
}
