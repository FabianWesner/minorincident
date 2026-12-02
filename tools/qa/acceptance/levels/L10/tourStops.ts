/** Owns the ordered A/B visual tour stops and their setup/finding identifiers for this level. */
import type { TourStop } from '../../../tour-types';
export const tourStops: TourStop[] = [
  { id: 'l10-start', level: 'L10', title: 'Cure: crash start' },
  { id: 'l10-gate', level: 'L10', title: 'Cure: military gate', checkpoint: 'cure-military' },
  {
    id: 'l10-handover',
    level: 'L10',
    title: 'Cure: research recording and canister pickup',
    checkpoint: 'cure-research-entry',
    setup: 'l10-research',
  },
  { id: 'l10-finale', level: 'L10', title: 'Cure: activated dispersal defense', checkpoint: 'cure-disperse-ready', setup: 'l10-defense' },
];
declare module '../../../tour-types' {
  interface TourSetups {
    'l10-research': true;
    'l10-defense': true;
  }
}
