import type { LevelReceipt } from '../../threat/verdict';
/** Defines the review metadata owned by a level and resolves it for a source acceptance row. */
import { isLevelId } from '../../../../src/sim/level/levelRegistry';
import { levelQa } from './registry';
import type { CheckKind } from '../../accept/check-kinds';
export interface ReportPolicy {
  emptyKiting: string;
  completedObjectives: boolean;
  threatRows(levels: readonly LevelReceipt[]): { before: string; after: string };
  threatCriteria: Record<string, string>;
  flagCriteria: readonly { prefix: string; criterion: string }[];
  checkKinds: Record<string, CheckKind[]>;
  subjectiveReview: Record<string, string>;
  remainingChecks: Record<string, string>;
  objectiveReviews: Record<string, string | true>;
  scopedReviews: Record<string, string | true | null>;
  forceSubjective: readonly string[];
  expectedClause: readonly string[];
  historical: { match: RegExp; value: { level: string; status: 'NOT CHECKED'; value: string; evidence: string[]; method: string } } | null;
}
const ordinaryReport: ReportPolicy = {
  emptyKiting: 'MISSING on-foot sample',
  completedObjectives: false,
  threatRows: () => ({ before: '', after: '' }),
  threatCriteria: {},
  flagCriteria: [],
  checkKinds: {},
  subjectiveReview: {},
  remainingChecks: {},
  objectiveReviews: {},
  scopedReviews: {},
  forceSubjective: [],
  expectedClause: [],
  historical: null,
};
export function policyForRow(id: string): ReportPolicy {
  const level = id.split('-')[0];
  return isLevelId(level) ? levelQa(level).report : ordinaryReport;
}
