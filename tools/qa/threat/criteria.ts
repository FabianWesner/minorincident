/** Combines level-owned focused criteria in their stable evidence-phase order. */
import type { LevelReceipt } from './verdict';
import type { CombatTarget } from '../acceptance/targets';
import { levelQaPackages } from '../acceptance/levels/registry';
export interface CriterionRow {
  id: string;
  passive: string;
  skilled: string;
  expected: string;
  verdict: 'PASS' | 'FAIL' | 'NOT MEASURED' | 'NEEDS CLARIFICATION';
}
export type CriterionPhase = 'opening' | 'route' | 'hold';
export type Add = (id: string, passive: string, expected: string, pass: boolean | undefined, skilled?: string) => void;
export function firstAttackCriterion(receipt: LevelReceipt | undefined, target: CombatTarget, add: Add): void {
  const id = `${target.id} first attack`,
    limit = target.firstAttackSeconds!;
  const row = receipt?.passiveObservation?.phases.find(p => p.key === target.window);
  add(
    id,
    row?.firstAttackSeconds === null || !row ? 'not measured' : `${row.firstAttackSeconds.toFixed(2)} s`,
    `≤${limit} s`,
    row && row.firstAttackSeconds !== null && row.firstAttackSeconds <= limit,
  );
}
export function focusedCriteria(levels: LevelReceipt[]): CriterionRow[] {
  const rows: CriterionRow[] = [];
  const add: Add = (id, passive, expected, pass, skilled = '—') =>
    rows.push({ id, passive, skilled, expected, verdict: pass === undefined ? 'NOT MEASURED' : pass ? 'PASS' : 'FAIL' });
  for (const phase of ['opening', 'route', 'hold'] as const)
    for (const qa of levelQaPackages())
      qa.native.verdict.focus(
        phase,
        levels.find(receipt => receipt.level === qa.id),
        add,
      );
  return rows;
}
