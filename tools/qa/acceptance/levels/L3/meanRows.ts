import type { MeanRow } from '../../../accept/tenRunRows';
import { armyLineMin } from './armyLine';
export const meanRows: readonly MeanRow[] = [
  { id: 'L3-06', clause: 'mean squad remaining at army arrival over complete seeds 1–10', target: armyLineMin,
    replaces: ['mean squad remaining at army arrival over complete seeds 1–10'],
    read: run => ({ value: run.threat?.l3Squad?.army ?? null }) },
];
