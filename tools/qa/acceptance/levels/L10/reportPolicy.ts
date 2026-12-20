/** Owns review instructions, remaining evidence and historical acceptance metadata for this level. */
import type { ReportPolicy } from '../reportPolicy';
export const reportPolicy: ReportPolicy = {
  emptyKiting: 'MISSING on-foot sample',
  completedObjectives: false,
  threatRows: () => ({ before: '', after: '' }),
  threatCriteria: {},
  flagCriteria: [{ prefix: 'L10/step/hold', criterion: 'L10-11' }],
  checkKinds: {},
  subjectiveReview: {},
  remainingChecks: {
    'L10-03':
      'PO 2026-12-20: qualify the ordered farms, restricted zone, safe hangar and delivery journey at about 440 seconds; browser place/route review remains open.',
    'L10-04':
      'PO 2026-11-08: measure quiet/scare cadence, small moving route groups and no stationary widest-frame arrivals; the finale alone is a crowd fight.',
  },
  objectiveReviews: { 'L10-08': true, 'L10-03': true, 'L10-12': true, 'L10-14': true, 'L10-07': true, 'L10-05': true },
  scopedReviews: { 'L10-14': true },
  forceSubjective: [],
  expectedClause: [],
  historical: null,
};
