/** Owns the ordered A/B visual tour stops and their setup/finding identifiers for this level. */
import type { TourStop } from '../../../tour-types';
export const tourStops: TourStop[] = [
  { id: 'l7-start', level: 'L7', title: 'Ruined city: night exit' },
  {
    id: 'l7-gate',
    level: 'L7',
    title: 'Ruined city: evacuation corridor',
    checkpoint: 'rocket',
    setup: 'l7-corridor',
    anchor: 'l7-corridor-east',
  },
  { id: 'l7-handover', level: 'L7', title: 'Ruined city: rocket handover', setup: 'l7-rocket', anchor: 'l7-rocket' },
  {
    id: 'l7-finale',
    level: 'L7',
    title: 'Ruined city: evacuation bus',
    checkpoint: 'corridor',
    setup: 'l7-bus',
    anchor: 'l7-bus-boarding',
  },
];
declare module '../../../tour-types' {
  interface TourSetups {
    'l7-corridor': true;
    'l7-rocket': true;
    'l7-bus': true;
  }
}
