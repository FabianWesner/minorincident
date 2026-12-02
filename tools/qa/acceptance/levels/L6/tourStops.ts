/** Owns the ordered A/B visual tour stops and their setup/finding identifiers for this level. */
import type { TourStop } from '../../../tour-types';
export const tourStops: TourStop[] = [
  { id: 'l6-start', level: 'L6', title: 'Subway: shelter start' },
  { id: 'l6-gate', level: 'L6', title: 'Subway: gate at 150 m', checkpoint: 'abandon', setup: 'l6-gate' },
  { id: 'l6-handover', level: 'L6', title: 'Subway: abandoned shelter', checkpoint: 'abandon' },
  { id: 'l6-finale', level: 'L6', title: 'Subway: survivors emerge into the night', checkpoint: 'abandon', setup: 'l6-finale' },
];
declare module '../../../tour-types' {
  interface TourSetups {
    'l6-gate': true;
    'l6-finale': true;
  }
}
