/** Votes shared bot-course clauses using full native receipts; fixed facts keep their seed-1 verdict. */
import type { Clause } from './evaluate';
import type { NativeReceipt } from './probe';
import { seedVoteVerdict } from '../seedVote';

export function voteSharedClauses(receipt: NativeReceipt, base: Clause[], extras: Clause[][]): Clause[] {
  const selected = new Set([
    'combat hard rule on actual player windups',
    'same-id turned officer ledger',
    'distinct arrival street edges',
    'observed native survivor crossing prior rocket footprint',
    'first ordinary visible actor outlet start window',
    'stationary first player attack from actual doors-open clock',
    'stationary player windups/min after doors open',
    'visible infected encountered per30m of actual bridge route',
    'first alarm level clock (before any checkpoint rebasing)',
    'actual departure-to-arrival route time',
    'crew-exit start after arrival (not all-seven exit completion)',
    'first release after doors open',
    'gate delay after crossing',
    'convoy duration',
    'first physical breach level clock',
    'living infected at first breach',
    'sustained plaza living minimum after +45 s',
    'fallback after third line break',
    'native story route reaches credits',
    'route duration near fifteen-minute target',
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
    if (!(selected.has(check.clause) || check.clause.startsWith('actual infected hits on ') || check.clause.startsWith('stationary first real player attack') || check.clause.startsWith('announcement first attack ') || check.clause.startsWith('stationary first attack after ') || check.clause.endsWith(' actual beat after first turn'))) return check;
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
