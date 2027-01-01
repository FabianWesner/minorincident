/** Owns review instructions, remaining evidence and historical acceptance metadata for this level. */
import type { ReportPolicy } from '../reportPolicy';
export const reportPolicy: ReportPolicy = {
  emptyKiting: 'N/A: driving policy',
  completedObjectives: false,
  threatRows() {
    let text = '';
    text +=
      '| L9-03 | Not measured by this harness | Not measured | ≥ 1 group/wanderer in camera frame per 60 s, each route | NOT TESTED (harness gap) |\n';

    return { before: '', after: text };
  },
  threatCriteria: {},
  flagCriteria: [],
  checkKinds: { 'L9-13': ['browser-input'], 'L9-18': ['browser-input'] },
  subjectiveReview: {},
  remainingChecks: {
    'L9-07':
      'Fix wreck-objective-before-impact ordering; qualify zero-durability crash and inspect whole APC fall without floating wheels.',
  },
  objectiveReviews: { 'L9-01': true, 'L9-02': true, 'L9-06': true, 'L9-05': true, 'L9-07': true },
  scopedReviews: {},
  forceSubjective: [],
  expectedClause: [],
  historical: {
    match: /^L9-(1\d|2[0-5])$/,
    value: {
      level: 'L9',
      status: 'NOT CHECKED',
      value: 'New PO driving criterion (2026-11-08 or later); no historical qualification.',
      evidence: [],
      method: 'Measure the complete criterion on current source at both qualities; keep browser clauses open until reviewed.',
    },
  },
};
