/** Owns the three-seed acceptance votes for the fair route, density and follower formation. */
import type { NativeReceipt } from '../../../accept/probe';
import type { Clause } from '../../../accept/evaluate';
import type { EvaluateSeed } from '../evaluationPolicy';
import { seedVoteVerdict } from '../../targetPolicy';
import { tenRunMean } from '../../../accept/tenRunMean';
import { lookTarget } from './targets';
export function evaluateReceipt(receipt: NativeReceipt, path: string, evaluateSeed: EvaluateSeed): Clause[] {
  const base = evaluateSeed(receipt, path);
  if (!receipt.seedReceipts?.length) return base;
  // PO 2026-11-29 ("Yes, 2-of-3 seeds"): the L5 combat, route-density, follower-formation and rescue clauses keep their unchanged
  // targets and pass when 2 of 3 valid seeds (1 = this receipt, 2 and 3 = seedReceipts) meet them. A seed is valid when the clause was measured.
  const extras = receipt.seedReceipts.map(extra => ({
    seed: extra.seed,
    valid: !!extra.run?.completed && !extra.error,
    checks: evaluateSeed({ ...extra, seedReceipts: undefined }, path),
  }));
  return base.map(check => {
    if (check.basis !== 'course') return check;
    if ((check.id === 'G-13' && check.clause === 'each observed follower median versus its phase group median') ||
        (check.id === 'L5-08' && check.clause === 'observed human follower pace versus phase group median')) return check;
    const allRows = [
      { seed: receipt.seed, check, valid: !!receipt.run?.completed && !receipt.error },
      ...extras.map(extra => ({
        seed: extra.seed,
        check: extra.checks.find(other => other.id === check.id && other.clause === check.clause),
        valid: extra.valid,
      })),
    ];
    if (check.id === lookTarget.id && check.clause === 'real player/group windups per minute') {
      const values = receipt.tenRunAttackStarts ?? [];
      const mean = tenRunMean(values, lookTarget.perMinute);
      return { ...check, status: mean.pass === undefined ? 'NOT CHECKED' : mean.pass ? 'PASS' : 'FAIL',
        target: `mean ≥${lookTarget.perMinute} player + group attack starts/min in ${lookTarget.window} over complete seeds 1–10`,
        value: { measurementTier: receipt.tenRunQuality ?? 'unknown', mean: mean.mean, valid: mean.valid, seeds: values } } as Clause;
    }
    const rows = allRows.slice(0, 3);
    const vote = seedVoteVerdict(
      rows.map(row => ({
        seed: row.seed,
        valid: !!row.check && row.check.status !== 'NOT CHECKED',
        pass: !row.check || row.check.status === 'NOT CHECKED' ? null : row.check.status === 'PASS',
      })),
    );
    return {
      ...check,
      status: vote.pass === undefined ? 'NOT CHECKED' : vote.pass ? 'PASS' : 'FAIL',
      value: {
        vote: `${vote.within}/${vote.measured}`,
        seeds: rows.map(row => ({ seed: row.seed, status: row.check?.status ?? 'NOT CHECKED', value: row.check?.value ?? null })),
      },
      target: `${check.target}; 3 seeds, 2 of 3 valid seeds pass (PO 2026-11-29)`,
    } as Clause;
  });
}
