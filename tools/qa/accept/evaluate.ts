import { voteSharedClauses } from './seedClauses';
import type { NativeRow, NativeRequirement } from '../acceptance/levels/evaluationPolicy';
import type { NativeReceipt } from './probe';
import type { PhaseReceipt } from './census';
import type { CombatTarget } from '../acceptance/targets';
import { levelRows, levelQa, levelQaPackages } from '../acceptance/levels/registry';
import { evaluateSharedRows } from './sharedRows';
import { levelIds } from '../../../src/sim/level/level';

export type Verdict = 'PASS' | 'FAIL' | 'NOT CHECKED';
type Observation = NonNullable<NativeReceipt['observation']>;
type Snapshot = NonNullable<Observation['final']>;
/** What evaluate.ts lends a level's row module (tools/qa/acceptance/levels/LN/rows.ts): the receipt, the clause writers and
 *  the shared reads of the observation. */
export interface RowContext {
  readonly receipt: NativeReceipt;
  course: Pick<RowContext, 'add' | 'number'>;
  /** Adds one clause; `pass` undefined = NOT CHECKED. */
  add(id: string, clause: string, value: unknown, target: string, pass: boolean | undefined, evidencePath?: string): void;
  /** Adds a range clause (`min ≤ value ≤ max`); a missing value is NOT CHECKED. */
  number(id: string, clause: string, value: number | null | undefined, min: number, max: number): void;
  readonly observation: Observation & { initial: NonNullable<Observation['initial']>; final: Snapshot };
  readonly threat: NativeReceipt['threat'];
  readonly initial: NonNullable<Observation['initial']>;
  readonly final: Snapshot;
  readonly state: Snapshot['mission'];
  /** The complete (skilled) policy, else the stationary one. */
  readonly competent: boolean;
  phase(key: string): PhaseReceipt | undefined;
  /** Firearms in the opening racks (fists and kick excluded). */
  readonly offered: readonly string[];
  /** The level's combat target (undefined for L9). */
  readonly attack: CombatTarget | undefined;
  /** Pickups collected by the courier or in reach of it. */
  readonly distances: Observation['pickups'];
}
export interface Clause {
  basis?: 'course';
  id: string;
  clause: string;
  tier: string;
  policy: string;
  status: Verdict;
  level?: string;
  value: unknown;
  target: string;
  receipt: string;
}

/** Each clause states its limited scope. Passing a subset never closes a compound source row. */
export function evaluate(receipt: NativeReceipt, path: string): Clause[] {
  const evaluateOne = (row: NativeReceipt) => levelQa(row.level).evaluate(row, path, evaluateSeed);
  const base = evaluateOne(receipt);
  const voted = receipt.seedReceipts ? voteSharedClauses(receipt, base, receipt.seedReceipts.map(extra => evaluateOne({ ...extra, seedReceipts: undefined }))) : base;
  if (receipt.policy !== 'complete') return voted;
  const definitions = levelQa(receipt.level).native.verdict.meanRows;
  const retained = voted.filter(check => !definitions.some(row => row.id === check.id && (row.clause === check.clause || row.replaces.includes(check.clause))));
  return [...retained, ...(receipt.meanRows ?? definitions.map(row => ({ ...row, pass: undefined, values: {}, validRuns: 0 }))).map(row => ({
    id: row.id, clause: row.clause, tier: receipt.tier, policy: receipt.policy, level: receipt.level,
    status: row.pass === undefined ? 'NOT CHECKED' as const : row.pass ? 'PASS' as const : 'FAIL' as const,
    value: row, target: `mean ≥${row.target}; seeds 1–10 HIGH, reported for both tiers; at least 8 valid runs`, receipt: path,
  }))];
}
function evaluateSeed(receipt: NativeReceipt, path: string): Clause[] {
  const checks: Clause[] = [];
  const add = (id: string, clause: string, value: unknown, target: string, pass: boolean | undefined, evidencePath = path, basis?: 'course') => {
    checks.push({
      id,
      clause,
      ...(basis ? { basis } : {}),
      level: receipt.level,
      tier: receipt.tier,
      policy: receipt.policy,
      status: pass === undefined ? 'NOT CHECKED' : pass ? 'PASS' : 'FAIL',
      value,
      target,
      receipt: evidencePath,
    });
  };
  const number = (id: string, clause: string, value: number | null | undefined, min: number, max: number, basis?: 'course') =>
    add(id, clause, value ?? null, `${min} ≤ value ≤ ${max}`, value == null ? undefined : value >= min && value <= max, undefined, basis);
  const course: RowContext['course'] = {
    add: (id, clause, value, target, pass, evidencePath) => add(id, clause, value, target, pass, evidencePath, 'course'),
    number: (...args) => number(...args, 'course'),
  };
  const observation = receipt.observation,
    threat = receipt.threat;
  if (!observation?.initial || !observation.final || receipt.error) {
    add(
      'G-25',
      'native probe execution (not browser console coverage)',
      receipt.error ?? receipt.run?.outcome ?? 'missing observation',
      'complete probe receipt',
      undefined,
    );
    return checks;
  }
  const { initial, final } = observation,
    state = final.mission,
    competent = receipt.policy === 'complete';
  const phase = (key: string): PhaseReceipt | undefined => threat?.phases.find(p => p.key === key);

  const { offered, attack, distances } = evaluateSharedRows({
    receipt,
    observation: observation as RowContext['observation'],
    threat,
    initial,
    final,
    state,
    competent,
    phase,
    add,
    number,
    course,
  });
  levelRows[receipt.level]({
    receipt,
    add,
    number,
    course,
    observation: observation as RowContext['observation'],
    threat,
    initial,
    final,
    state,
    competent,
    phase,
    offered,
    attack,
    distances,
  });
  return checks;
}
const sharedNativeRows: NativeRow[] = [
  [
    2,
    'G-11',
    [
      ...levelIds.map(level => ({
        clause: 'duplicate pickup transactions since the last restore',
        policy: 'complete',
        level,
      })),
    ],
  ],
  [
    5,
    'G-16',
    levelIds.map(level => ({
      clause: 'weapons offered in the ordinary initial racks',
      policy: 'complete',
      level,
    })),
  ],
  [
    6,
    'G-25',
    levelIds.map(level => ({
      clause: 'physical WASD/mouse full-level browser console',
      policy: 'real-input-webgl2',
      level,
    })),
  ],
];
/** Combines level-owned coverage requirements in the original stable row order. */
export const completeNativeRows = new Map<string, NativeRequirement[]>();
for (const [, id, requirements] of [...sharedNativeRows, ...levelQaPackages().flatMap(qa => qa.nativeRows)].sort((a, b) => a[0] - b[0])) {
  completeNativeRows.set(id, [...(completeNativeRows.get(id) ?? []), ...requirements]);
}
