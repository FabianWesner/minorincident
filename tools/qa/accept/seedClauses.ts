/** Votes shared bot-course clauses using full native receipts; fixed facts keep their seed-1 verdict. */
import type { Clause } from './evaluate';
import type { NativeReceipt } from './probe';
import { seedVoteVerdict } from '../seedVote';

export function voteSharedClauses(receipt: NativeReceipt, base: Clause[], extras: Clause[][]): Clause[] {
  const selected = new Set([
    'combat hard rule on actual player windups',
    'competent bridge player attack rate',
    'retreat player/group windups per minute',
    'actual HP lost during retreat',
    'hold player windups per minute',
    'hold bounded-path reachable share',
    'ordinary retreat route completion',
    'native mission graph completion',
    'actual handgun pickup clock',
    'latest attack clock',
    'opening wave visible within two seconds',
    'fallback within sixty seconds without player fire',
    'first breach level clock',
    'second breach delay',
    'Mega first widest-frame sighting',
    'distinct route sections with close Mega encounters',
    'longest gap between encounters on the complete route',
    'real player/group windups per minute',
    'minimum bounded-path reachable share within30m (path≤2.5×direct)',
    'stationary far-follower time upper bound',
  ]);
  return base.map(check => {
    if (!(selected.has(check.clause) || check.clause.startsWith('stationary first real player attack') || check.clause.startsWith('announcement first attack ') || check.clause.startsWith('stationary first attack after '))) return check;
    if (check.value && typeof check.value === 'object' && 'vote' in check.value) return check;
    const rows = [check, ...extras.map(checks => checks.find(other => other.id === check.id && other.clause === check.clause))];
    const seeds = [receipt.seed, ...(receipt.seedReceipts ?? []).map(extra => extra.seed)];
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
