import { tenRunMean } from '../../../accept/tenRunMean';
/** PO 2026-12-08: mean officers alive at army arrival over complete seeds 1–10.
 * At least eight completed runs are required; invalid runs do not contribute. */
export const armyLineMin = 2;
export const armyLineSeeds = Array.from({ length: 10 }, (_, i) => i + 1);
/** attacksPerMinute counts infected windups targeting the courier, not her shots. */
export interface ArmySeed {
  seed: number;
  valid: boolean;
  army: number | null;
  attacksPerMinute?: number | null;
}
export interface ArmyLineVerdict {
  seeds: ArmySeed[];
  mean: number | null;
  measured: number;
  within: number;
  pass: boolean | undefined;
}

export function armyLineVerdict(seeds: ArmySeed[]): ArmyLineVerdict {
  const mean = tenRunMean(seeds.map(row => ({ seed: row.seed, valid: row.valid, value: row.army })), armyLineMin);
  const within = seeds.filter(row => row.valid && row.army !== null && row.army >= armyLineMin).length;
  return { seeds, mean: mean.mean, measured: mean.valid, within, pass: mean.pass };
}
