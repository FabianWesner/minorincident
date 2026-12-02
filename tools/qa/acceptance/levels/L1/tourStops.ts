/** Owns the ordered A/B visual tour stops and their setup/finding identifiers for this level. */
import type { TourStop } from '../../../tour-types';
export const tourStops: TourStop[] = [
  { id: 'l1-depot-contact', level: 'L1', title: 'Depot: parcel handover', setup: 'depot-contact', findings: ['depot-clerk'] },
  {
    id: 'l1-depot-return',
    level: 'L1',
    title: 'Depot: clerk walks back and closes the door',
    setup: 'depot-return',
    findings: ['depot-clerk'],
  },
  { id: 'l1-lab-sign', level: 'L1', title: 'Lab: technician signs for the package', setup: 'lab-sign', findings: ['lab-handover'] },
  { id: 'l1-lab-return', level: 'L1', title: 'Lab: technician returns through the doors', setup: 'lab-return', findings: ['lab-handover'] },
  { id: 'l1-bike-rack', level: 'L1', title: 'Bike rack and pedestrians', anchor: 'lab-bike-rack', findings: ['hats-glasses'] },
  { id: 'l1-park', level: 'L1', title: 'Park benches and pedestrian accessories', target: [-68, 0, 15], findings: ['hats-glasses'] },
  { id: 'l1-glasses', level: 'L1', title: 'Seeded pedestrian wearing glasses', setup: 'glasses', findings: ['hats-glasses'] },
  { id: 'l1-firestation', level: 'L1', title: 'Fire station approach and firefighter', setup: 'firestation', anchor: 'fire-bay-door' },
];
declare module '../../../tour-types' {
  interface TourSetups {
    'depot-contact': true;
    'depot-return': true;
    'lab-sign': true;
    'lab-return': true;
    glasses: true;
    firestation: true;
  }
  interface TourFindings {
    'depot-clerk': true;
    'lab-handover': true;
    'hats-glasses': true;
  }
}
