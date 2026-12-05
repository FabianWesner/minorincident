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
    'L5-05':
      'PO: can a competent player still just walk, pick up the survivors and walk away? Review perceived rescue pressure only; reachability, route density, attack rate and first-attack clock retain numeric checks.',
    'L5-14': 'PO: do the matched campaign-era views read as the same place after the fall? Sun intensity reduction remains a numeric clause.',
  },
  remainingChecks: {
    'L5-05':
      'Reachability/contact clauses are measured; qualify competent route density≥1 infected per40m. Perceived rescue pressure is a separate PO question.',
    'L5-08':
      'PO95%/2s checker is wired and boundary-proved. Low followers31/32/28 reach92.12/89.22/85.26% in band and fail; high passes band tolerance. Combat pace and every visible bar remain unqualified. No L5 game change in fix63-a.',
  },
  objectiveReviews: {},
  scopedReviews: {},
  forceSubjective: ['L5-11', 'L5-14'],
  expectedClause: ['L5-11'],
  historical: null,
};
