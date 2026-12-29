/** Owns review instructions, remaining evidence and historical acceptance metadata for this level. */
import type { ReportPolicy } from '../reportPolicy';
export const reportPolicy: ReportPolicy = {
  emptyKiting: 'MISSING on-foot sample',
  completedObjectives: true,
  threatRows: () => ({ before: '', after: '' }),
  threatCriteria: {},
  flagCriteria: [
    { prefix: 'L3/wave/', criterion: 'L3-02, G-22' },
    { prefix: 'L3/step/defend', criterion: 'L3-03' },
  ],
  checkKinds: {},
  subjectiveReview: {},
  remainingChecks: {
    'L3-01': 'Fire600 real handgun shots and inspect reload/ammo UI; native acquisition clock and two-hit40HP fixture are measured.',
    'L3-02':
      'Make tagged yard-cover arrivals visibly clear the truck within2s; qualify actual rendered bodies, not frustum membership. Preserve five directions, wave totals and20% station-door police census. See fix63-a cover sheet.',
    'L3-04':
      'Retain the exact first-of threshold ledger; qualify a natural same-ID uniformed officer conversion before fallback at both qualities.',
    'L3-06':
      'Moving fire is implemented and reviewed at zoom1.5 low/high. Fix low3–6m follow failures and obtain high calm survivors while retaining at most2 at army; two tighter-controller trials regressed attrition and were reverted. See fix63-a.',
    'L3-07':
      'Measure squad gun hits from formation through segment1, including the yard retreat; kills are not required. Retain player damage for the entire same window and review visible firing. See fix64-a.',
    'L3-08':
      'Fix segment population/density failures; retain distinction between authored pending slots and actual live concurrent entities.',
    'L3-11': 'Fix cited competent attack-rate failure; native medkit census and mortal newbie low-health share are now measured.',
    'L3-12': 'Inspect HUD real-destination distance and route readability; native l3-zone marker coordinates are fixed.',
    'L3-16':
      'Review current smoke counterexamples, then recapture all three streets at both zooms/qualities after a game fix. Light and distinct damage remain PO review; smoke count stays objective.',
  },
  objectiveReviews: {
    'L3-01': true,
    'L3-10': true,
    'L3-05': true,
    'L3-14': true,
    'L3-15': true,
    'L3-07': true,
    'L3-06': true,
    'L3-02': true,
    'L3-13': true,
    'L3-12': true,
  },
  scopedReviews: {
    'L3-16':
      'Review Boulevard, Commerce and Oak frames at both zooms/qualities: does the light read late afternoon, and does each street communicate its distinct damage? The required two smoke columns per frame remain an objective check.',
  },
  forceSubjective: ['L3-16'],
  expectedClause: [],
  historical: null,
};
