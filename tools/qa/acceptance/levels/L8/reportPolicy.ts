/** Owns review instructions, remaining evidence and historical acceptance metadata for this level. */
import type { ReportPolicy } from '../reportPolicy';
export const reportPolicy: ReportPolicy = {
  emptyKiting: 'MISSING on-foot sample',
  completedObjectives: false,
  threatRows(levels) {
    let text = '';
    const l8 = levels.find(item => item.level === 'L8'),
      breach = l8?.passiveObservation?.waves.find(wave => wave.key === 'tunnel-breach');
    const outletCounts = breach?.outletCohorts?.map(row => row.spawned) ?? [];
    const breachLedger = breach
      ? `${breach.spawned}/${breach.expected ?? '—'} across ${outletCounts.length} outlets [${outletCounts.join(', ')}]`
      : 'not measured';
    const breachLedgerPass = !!breach && !breach.flags.some(flag => flag.startsWith('BREACH_'));
    text += `| L8-04 | ${breachLedger} | — | ≥3 outlets ≥20m apart, ≥6 each; no pop-in | ${breachLedgerPass ? 'LEDGER PASS; visual pending' : 'FAIL'} |\n`;

    return { before: text, after: '' };
  },
  threatCriteria: {},
  flagCriteria: [
    { prefix: 'L8/wave/', criterion: 'L8-04, L8-06, G-22' },
    { prefix: 'L8/step/escape', criterion: 'L8-06' },
  ],
  checkKinds: {},
  subjectiveReview: {},
  remainingChecks: {
    'L8-06':
      'The fresh low/high complete breach-phase ledgers record 3.49/3.11 player-plus-group windups per minute against the unchanged 4/min target. Investigate route pressure if small and understood; otherwise retain this measured FAIL. Stationary clocks and reachability also remain part of the row.',
  },
  objectiveReviews: { 'L8-04': true, 'L8-03': true, 'L8-10': true, 'L8-09': true, 'L8-08': true, 'L8-07': true },
  scopedReviews: {},
  forceSubjective: [],
  expectedClause: [],
  historical: null,
};
