/** Owns the ordered A/B visual tour stops and their setup/finding identifiers for this level. */
import type { TourStop } from '../../../tour-types';
export const tourStops: TourStop[] = [
  {
    id: 'l3-ramp-west',
    level: 'L3',
    title: 'Raised corridor: western ramp/deck junction',
    checkpoint: 'fallback',
    target: [167.5, 5.7, 0],
    findings: ['l3-gaps'],
  },
  {
    id: 'l3-ramp-east',
    level: 'L3',
    title: 'Raised corridor: eastern ramp/deck junction',
    checkpoint: 'fallback',
    target: [179.5, 5.7, 0],
    findings: ['l3-gaps'],
  },
  {
    id: 'l3-army-pullback',
    level: 'L3',
    title: 'Army checkpoint: route ring during pull-back',
    checkpoint: 'fallback',
    setup: 'l3-finale',
  },
];
declare module '../../../tour-types' {
  interface TourSetups {
    'l3-finale': true;
  }
  interface TourFindings {
    'l3-gaps': true;
  }
}
