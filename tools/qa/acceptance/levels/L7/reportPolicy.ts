/** Owns review instructions, remaining evidence and historical acceptance metadata for this level. */
import type { ReportPolicy } from '../reportPolicy';
export const reportPolicy: ReportPolicy = {
  emptyKiting: 'MISSING on-foot sample',
  completedObjectives: false,
  threatRows: () => ({ before: '', after: '' }),
  threatCriteria: {},
  flagCriteria: [],
  checkKinds: {},
  subjectiveReview: {
    'L7-12':
      'PO: does L7 read as the worst destruction so far, and do Alpha silhouettes read as human? Use the separately listed quantitative matrix result for player contrast≥3:1.',
  },
  remainingChecks: {
    'L7-01':
      'Inspect approach collection; perform pickup/first-shot frame gate only in orchestrator quiet window. Exit distance is measured.',
    'L7-09': 'Inspect all bars and pressing-crowd body orientation; retain the measured individual human pace checks.',
  },
  objectiveReviews: { 'L7-01': true, 'L7-08': true, 'L7-06': true, 'L7-11': true },
  scopedReviews: {},
  forceSubjective: [],
  expectedClause: [],
  historical: null,
};
