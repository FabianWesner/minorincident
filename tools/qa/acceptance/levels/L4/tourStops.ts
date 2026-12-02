/** Owns the ordered A/B visual tour stops and their setup/finding identifiers for this level. */
import type { TourStop } from '../../../tour-types';
export const tourStops: TourStop[] = [
  {
    id: 'l4-alarm',
    level: 'L4',
    title: 'Plaza: alarm wave and fleeing civilians',
    checkpoint: 'arrival',
    setup: 'l4-alarm',
    anchor: 'l4-plaza',
  },
  {
    id: 'l4-tank-enter',
    level: 'L4',
    title: 'Tank route through the barrier',
    checkpoint: 'arrival',
    setup: 'l4-tank-enter',
    target: [-20, 0, 35],
    findings: ['l4-tank'],
  },
  {
    id: 'l4-tank-hold',
    level: 'L4',
    title: 'Tank parked beside the plaza barrier',
    checkpoint: 'arrival',
    setup: 'l4-tank-hold',
    target: [-20, 0, 23],
    findings: ['l4-tank'],
  },
  {
    id: 'l4-civilians',
    level: 'L4',
    title: 'Plaza hold: alarm arrivals and civilians at the wall',
    checkpoint: 'arrival',
    setup: 'l4-alarm',
    anchor: 'l4-plaza',
    wait: 600,
  },
];
declare module '../../../tour-types' {
  interface TourSetups {
    'l4-alarm': true;
    'l4-tank-enter': true;
    'l4-tank-hold': true;
  }
  interface TourFindings {
    'l4-tank': true;
  }
}
