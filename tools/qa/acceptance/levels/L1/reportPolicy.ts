/** Owns review instructions, remaining evidence and historical acceptance metadata for this level. */
import type { ReportPolicy } from '../reportPolicy';
export const reportPolicy: ReportPolicy = {
  emptyKiting: 'MISSING on-foot sample',
  completedObjectives: false,
  threatRows: () => ({ before: '', after: '' }),
  threatCriteria: { 'step/escape': '—', 'phase/spread': 'L1-08' },
  flagCriteria: [],
  checkKinds: { 'L1-05': ['perf-quiet-window'] },
  subjectiveReview: {},
  remainingChecks: {
    'L1-01': 'Native mission completion/no-deadline/start-arsenal clauses are fully measured at both qualities.',
    'L1-02': 'Requalify high-quality civilian count after fix; inspect sidewalk routines and player visibility separately.',
    'L1-06': 'Inspect native Annex exit stream timing/directions on screen; IDs and technician-first ordering are measured.',
    'L1-13': 'Fix the measured native fist/bat hit counts (10/3 versus6–7/2), then rerun both qualities.',
  },
  objectiveReviews: {
    'L1-02': true,
    'L1-04': true,
    'L1-03': 'Inspect the continuous same-actor depot handover, walk back through the shop door and door closure in both qualities.',
    'L1-06': true,
    'L1-10': true,
    'L1-11': true,
    'L1-12': true,
    'L1-14': true,
    'L1-15': true,
    'L1-16': true,
  },
  scopedReviews: {
    'L1-17':
      'Review the morning depot/Annex frames for an inhabited suburb, then the outbreak frames for the feeling that there are too many infected to fight.',
  },
  forceSubjective: [],
  expectedClause: [],
  historical: null,
};
