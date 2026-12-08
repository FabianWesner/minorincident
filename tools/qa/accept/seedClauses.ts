/** Votes shared bot-course clauses using full native receipts; fixed facts keep their seed-1 verdict. */
import type { Clause } from './evaluate';
import type { NativeReceipt } from './probe';
import { seedVoteVerdict } from '../seedVote';

export function voteSharedClauses(receipt: NativeReceipt, base: Clause[], extras: Clause[][]): Clause[] {
  return base.map(check => {
    if (check.basis !== 'course') return check;
    if (check.value && typeof check.value === 'object' && 'vote' in check.value) return check;
    const allRows = [check, ...extras.map(checks => checks.find(other => other.id === check.id && other.clause === check.clause))];
    const allSeeds = [receipt.seed, ...(receipt.seedReceipts ?? []).map(extra => extra.seed)];
    // Other course clauses retain their established 2-of-3 rule.
    const rows = allRows.slice(0, 3), seeds = allSeeds.slice(0, 3);
    const vote = seedVoteVerdict(rows.map((row, i) => ({
      seed: seeds[i], valid: !!row && row.status !== 'NOT CHECKED',
      pass: !row || row.status === 'NOT CHECKED' ? null : row.status === 'PASS',
    })));
    return { ...check, status: vote.pass === undefined ? 'NOT CHECKED' : vote.pass ? 'PASS' : 'FAIL',
      target: `${check.target}; two of three seeds pass`,
      value: { vote: `${vote.within}/${vote.measured}`, seeds: rows.map((row, i) => ({ seed: seeds[i], status: row?.status ?? 'NOT CHECKED', value: row?.value ?? null })) },
    };
  });
}
