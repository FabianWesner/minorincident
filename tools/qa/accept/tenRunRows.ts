import type { NativeReceipt } from './probe';
import { tenRunMean, type TenRunValue } from './tenRunMean';

export interface MeanRow {
  id: string;
  clause: string;
  target: number;
  /** One value, or one shared-stretch ratio per follower. Missing observations stay null. */
  read(run: NativeReceipt): Record<string, number | null>;
  perFollower?: boolean;
  replaces: readonly string[];
}
export interface MeanRowReceipt {
  id: string;
  clause: string;
  target: number;
  measurementTier: 'high';
  status: 'PASS' | 'FAIL' | 'NOT CHECKED';
  validRuns: number;
  values: Record<string, { seeds: TenRunValue[]; mean: number | null; pass: boolean | undefined }>;
  pass: boolean | undefined;
}
/** All callers consume this receipt: collection, validity, means and verdicts are shared. */
export function collectMeanRows(rows: readonly MeanRow[], runs: readonly NativeReceipt[]): MeanRowReceipt[] {
  const selected = Array.from({ length: 10 }, (_, i) => {
    const matches = runs.filter(run => run.seed === i + 1);
    const run = matches.length === 1 ? matches[0] : undefined;
    const valid = !!run?.run?.completed && !run.error;
    return { seed: i + 1, valid, values: run && valid ? rows.map(row => row.read(run)) : rows.map(() => ({} as Record<string, number | null>)) };
  });
  const validRuns = selected.filter(run => run.valid).length;
  return rows.map((row, index) => {
    const keys = [...new Set(selected.flatMap(run => Object.keys(run.values[index])))];
    const values = Object.fromEntries(keys.map(key => {
      const seeds = selected.map(run => ({ seed: run.seed, valid: run.valid, value: run.values[index][key] ?? null }));
      const mean = tenRunMean(seeds, row.target, 'at-least', row.perFollower ? 1 : 8);
      return [key, { seeds, mean: mean.mean, pass: validRuns < 8 ? undefined : mean.pass }];
    }));
    const measured = Object.values(values);
    const pass = validRuns < 8 || !measured.length ? undefined : measured.some(value => value.pass === false) ? false : measured.every(value => value.pass === true) ? true : undefined;
    return { id: row.id, clause: row.clause, target: row.target, measurementTier: 'high', status: pass === undefined ? 'NOT CHECKED' : pass ? 'PASS' : 'FAIL', validRuns, values, pass };
  });
}
