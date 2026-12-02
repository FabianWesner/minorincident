import { holdTargets, targets } from './targets';
/** Owns focused convoy hold and first-attack acceptance evidence for this level. */
import type { LevelReceipt } from '../../../threat/verdict';
import type { CriterionPhase, Add } from '../../../threat/criteria';
import { firstAttackCriterion } from '../../../threat/criteria';
type Level = LevelReceipt | undefined;
function holdRows(l4: Level, add: Add): void {
  const hold = l4?.highHold,
    edges = holdTargets.edges,
    breach = holdTargets.breach;
  const lowHold = l4?.lowHold;
  const lowInfo = lowHold
    ? `LOW information (not gated): first breach ${lowHold.firstBreachLevelSeconds?.toFixed(2) ?? '—'} s / ${lowHold.aliveAtFirstBreach ?? '—'} alive; peak ${lowHold.peakAlive}; plaza minimum ${lowHold.minPlazaAliveAfter45Seconds ?? '—'}`
    : 'LOW information: not measured';
  add(
    'L4-05 directions/groups',
    hold
      ? `${hold.arrivalEdges.length} edges; ≥60°: ${hold.threeDirectionsAtLeast60Degrees}; max group ${hold.maxGroupAtOneSourcePerTick}`
      : 'not measured',
    `≥${edges.min} edges ≥${edges.separationDeg}° apart; groups ≤${edges.maxGroup} at each source`,
    hold &&
      hold.arrivalEdges.length >= edges.min &&
      hold.threeDirectionsAtLeast60Degrees &&
      hold.maxGroupAtOneSourcePerTick <= edges.maxGroup,
  );
  add(
    'L4-06 first breach',
    hold
      ? `${hold.firstBreachLevelSeconds?.toFixed(2)} s level / +${hold.firstBreachAfterTurnSeconds?.toFixed(2)} s alarm; ${hold.aliveAtFirstBreach} alive; ${lowInfo}`
      : `not measured; ${lowInfo}`,
    `HIGH: level clock ${breach.levelSeconds.min}–${breach.levelSeconds.max} s; ≥${breach.aliveAtBreach} alive at first breach`,
    hold &&
      hold.firstBreachLevelSeconds !== null &&
      hold.firstBreachLevelSeconds >= breach.levelSeconds.min &&
      hold.firstBreachLevelSeconds <= breach.levelSeconds.max &&
      hold.aliveAtFirstBreach !== null &&
      hold.aliveAtFirstBreach >= breach.aliveAtBreach,
  );
  add(
    'L4-06 sustained horde',
    hold
      ? `HIGH: minimum ${hold.minPlazaAliveAfter45Seconds}; ${hold.samplesAfter45Seconds} observations; line break ${hold.lineBreakAfterTurnSeconds?.toFixed(2)} s; ${lowInfo}`
      : `not measured; ${lowInfo}`,
    `HIGH: ≥${breach.plazaAliveAfter45} living in authored plaza from alarm +45 s through line break`,
    hold &&
      hold.holdComplete &&
      hold.samplesAfter45Seconds > 0 &&
      hold.minPlazaAliveAfter45Seconds !== null &&
      hold.minPlazaAliveAfter45Seconds >= breach.plazaAliveAfter45,
  );
}

export function focusedCriteria(phase: CriterionPhase, receipt: Level, add: Add): void {
  if (phase === 'opening') firstAttackCriterion(receipt, targets.combat!, add);
  if (phase === 'hold') holdRows(receipt, add);
}
