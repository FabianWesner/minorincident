/** Owns review instructions, remaining evidence and historical acceptance metadata for this level. */
import type { ReportPolicy } from '../reportPolicy';
export const reportPolicy: ReportPolicy = {
  emptyKiting: 'MISSING on-foot sample',
  completedObjectives: false,
  threatRows: () => ({ before: '', after: '' }),
  threatCriteria: { 'phase/collapse': 'L2-07', 'phase/escape': 'L2-12' },
  flagCriteria: [],
  checkKinds: {},
  subjectiveReview: {},
  remainingChecks: {
    'L2-01': 'Inspect exact four seated positions on two benches; native alarm/crew clocks and calm combat counts are measured.',
    'L2-02': 'Actual no-axe pickup avoidance and completion are measured; inspect the rack ring from the game camera.',
    'L2-03': 'Inspect visible crew/courier overlap; native ride seating and clocks are measured.',
    'L2-05': 'Inspect panic bang/press/plead loops behind glass; native first-exit clock is measured.',
    'L2-06':
      'Fix cited low-tier ambush count; measure direction angular separation and first visible admission rather than authored door count.',
    'L2-08': 'Fix measured idle snowball/turned-firefighter shortfall; rerun idle full120s contact windows at both qualities.',
    'L2-09':
      'Requalify the separately labelled uninterrupted +10/+90s census; count-only protection cannot establish mortality. Retain the15m route qualification and independent mortal death trial.',
    'L2-15':
      'Inspect police light bars and visible officer firing; gate timing/crossing and prepared officer/civilian identities are measured.',
  },
  objectiveReviews: {
    'L2-01':
      'Inspect four civilians seated on two benches in the current low/high opening frames; clocks and calm combat remain native checks.',
    'L2-03':
      'Inspect crew and courier visibility during boarding, ride and market arrival in both qualities; opaque engine occlusion is an objective failure.',
    'L2-02':
      'Inspect the rack ring clear of the sign and bollards from the game camera in low/high; no-axe completion remains a native check.',
    'L2-05': true,
    'L2-06': true,
    'L2-13': true,
    'L2-11': true,
    'L2-14': true,
    'L2-15': true,
  },
  scopedReviews: {
    'L2-16':
      'Compare the intact predecessor and current streets at matching zoom and quality: does sunlight read higher/harder, and do the blocks look more wounded while buildings still stand?',
  },
  forceSubjective: ['L2-16'],
  expectedClause: [],
  historical: null,
};
