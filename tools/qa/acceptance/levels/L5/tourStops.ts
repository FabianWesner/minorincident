/** Owns the ordered A/B visual tour stops and their setup/finding identifiers for this level. */
import type { TourStop } from '../../../tour-types';
export const tourStops: TourStop[] = [
  { id: 'l5-start', level: 'L5', title: 'Aftermath: cellar start' },
  { id: 'l5-gate', level: 'L5', title: 'Aftermath: open cellar doorway', checkpoint: 'outside', anchor: 'l5-cellar-door' },
  { id: 'l5-handover', level: 'L5', title: 'Aftermath: survivor joins the courier', checkpoint: 'outside', setup: 'l5-survivor' },
  {
    id: 'l5-finale',
    level: 'L5',
    title: 'Aftermath: Metro entrance and shutter',
    checkpoint: 'survivor-5',
    setup: 'l5-metro',
    anchor: 'l5-metro-in',
  },
];
declare module '../../../tour-types' {
  interface TourSetups {
    'l5-survivor': true;
    'l5-metro': true;
  }
}
