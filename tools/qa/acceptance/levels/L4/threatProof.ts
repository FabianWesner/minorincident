/** Owns the level's threat audit counterexamples and policy contract checks. */
import assert from 'node:assert/strict';

import { focusedCriteria } from '../../../threat/criteria';
import type { LevelReceipt } from '../../../threat-audit';

export function proveThreat(): void {
  const hold = {
    holdComplete: true,
    arrivalEdges: [0, 2, 4],
    threeDirectionsAtLeast60Degrees: true,
    maxGroupAtOneSourcePerTick: 5,
    firstBreachLevelSeconds: 45,
    firstBreachAfterTurnSeconds: 15,
    aliveAtFirstBreach: 74,
    minPlazaAliveAfter45Seconds: 40,
    samplesAfter45Seconds: 6000,
    lineBreakAfterTurnSeconds: 180,
  };
  const census = (highHold: object) =>
    focusedCriteria([{ level: 'L4', highHold } as LevelReceipt]).filter(r => r.id.startsWith('L4-05') || r.id.startsWith('L4-06'));
  assert(census(hold).every(r => r.verdict === 'PASS'));
  assert(census({ ...hold, maxGroupAtOneSourcePerTick: 6 }).some(r => r.verdict === 'FAIL'));
  assert(census({ ...hold, minPlazaAliveAfter45Seconds: 17 }).some(r => r.verdict === 'FAIL'));
  assert(census({ ...hold, holdComplete: false }).some(r => r.verdict === 'FAIL'));
  for (const firstBreachLevelSeconds of [29.99, 60.01])
    assert(census({ ...hold, firstBreachLevelSeconds }).some(r => r.verdict === 'FAIL'));
  for (const firstBreachLevelSeconds of [30, 60]) assert(census({ ...hold, firstBreachLevelSeconds }).every(r => r.verdict === 'PASS'));
  assert(census({ ...hold, aliveAtFirstBreach: 26 }).some(r => r.verdict === 'FAIL'));
  const highOnly = census(hold);
  const lowDoesNotGate = focusedCriteria([
    { level: 'L4', highHold: hold, lowHold: { ...hold, aliveAtFirstBreach: 0, minPlazaAliveAfter45Seconds: 0 } } as LevelReceipt,
  ]).filter(r => r.id.startsWith('L4-06'));
  assert(lowDoesNotGate.every(r => r.verdict === 'PASS'));
  assert(lowDoesNotGate.every(r => r.passive.includes('LOW information (not gated)')));
  assert(highOnly.every(r => r.verdict === 'PASS'));
}
