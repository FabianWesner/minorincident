/** Owns review instructions, remaining evidence and historical acceptance metadata for this level. */
import type { ReportPolicy } from '../reportPolicy';
export const reportPolicy: ReportPolicy = {
  emptyKiting: 'MISSING on-foot sample',
  completedObjectives: true,
  threatRows: () => ({ before: '', after: '' }),
  threatCriteria: {},
  flagCriteria: [
    { prefix: 'L4/wave/war-0', criterion: 'L4-06, G-22' },
    { prefix: 'L4/wave/breach-', criterion: 'L4-05, G-22' },
    { prefix: 'L4/step/hold', criterion: 'L4-07' },
  ],
  checkKinds: { 'L4-11': ['browser-visual', 'browser-input', 'PO'] },
  subjectiveReview: {
    'L4-11':
      'PO: does firing at a riot infected feel effective? Review the perceived hit feedback only; HP chips, recoil, TTK, bars and the full-health duel retain objective checks.',
    'L4-18':
      'PO: do the war frames read as a huge mixed war? Use the reviewed battle captures; player readability remains an objective inspection.',
  },
  remainingChecks: {
    'L4-09': 'Native line/fallback clocks and absence of opening-fight gameplay camera takeovers are measured at both qualities.',
    'L4-11':
      'Inspect visible HP chip/recoil and always-shown riot bar; add mortal full-health continuous-fire duel. Isolated frontal/flank TTK is measured.',
    'L4-16': 'Isolated uninterrupted bar timing is measured; inspect entry roster, low-pass audibility and the same-basement handover.',
  },
  objectiveReviews: { 'L4-15': true, 'L4-02': true, 'L4-08': true },
  scopedReviews: {},
  forceSubjective: [],
  expectedClause: [],
  historical: {
    match: /^L4-19$/,
    value: {
      level: 'L4',
      status: 'NOT CHECKED',
      value: 'New PO 2026-12-16 waypoint criterion; no historical qualification.',
      evidence: [],
      method: 'Measure the complete criterion on current source at both qualities; keep browser clauses open until reviewed.',
    },
  },
};
