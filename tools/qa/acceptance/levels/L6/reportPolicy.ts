/** Owns review instructions, remaining evidence and historical acceptance metadata for this level. */
import type { ReportPolicy } from '../reportPolicy';
export const reportPolicy: ReportPolicy = {
  emptyKiting: 'MISSING on-foot sample',
  completedObjectives: false,
  threatRows() {
    let text = '';
    text += '| L6-03/04 | Breach cohorts: see L6 wave table | — | breach 1 4; breach 2 5 | See wave flags |\n';

    return { before: text, after: '' };
  },
  threatCriteria: {},
  flagCriteria: [],
  checkKinds: {},
  subjectiveReview: {},
  remainingChecks: {
    'L6-08':
      'Qualify2.2m/s group and injured-follower speed in controlled walks; inspect every bar. Individual route pace ratios are measured.',
    'L6-13':
      'Both mortal unarmed completion/evade attempts time out after repeated deaths; diagnose policy versus game soft-lock before asserting FAIL.',
  },
  objectiveReviews: {
    'L6-01': true,
    'L6-02': true,
    'L6-04': true,
    'L6-06': true,
    'L6-08': true,
    'L6-09': true,
    'L6-11': true,
    'L6-12': true,
    'L6-14': true,
  },
  scopedReviews: { 'L6-07': null },
  forceSubjective: [],
  expectedClause: [],
  historical: {
    match: /^L6-15$/,
    value: {
      level: 'L6',
      status: 'NOT CHECKED',
      value: 'New PO criterion of 2027-01-01 (three views); no historical qualification.',
      evidence: [],
      method: 'Measure the complete criterion on current source at both qualities; keep browser clauses open until reviewed.',
    },
  },
};
