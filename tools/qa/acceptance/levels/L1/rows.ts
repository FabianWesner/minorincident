/** L1 acceptance rows: the level's clauses evaluated from one native receipt (tools/qa/accept/evaluate.ts runs the shared rows). */
import type { RowContext } from '../../../accept/evaluate';

export function l1Rows(ctx: RowContext): void {
  const { course, receipt, add, number, observation, initial, competent, offered } = ctx;
  const s1 = ctx.state.l1;
  if (competent) {
    course.add('L1-01', 'native mission graph completion', receipt.run?.outcome, 'complete', receipt.run?.completed);
    add(
      'L1-01',
      'mission deadline and initial weapons',
      { weapons: offered },
      'no global fail timer (the mission engine has none); no starting weapons',
      offered.length === 0,
    );
  }
  number('L1-02', 'initial civilian entity census', initial.census.filter(e => e.civilian && !e.infected && !e.animal).length, 50, 60);
  add(
    'L1-02',
    'morning infected/combat census',
    observation.calm,
    'zero infected and combat events during morning',
    observation.calm.ticks ? observation.calm.maxAlive === 0 && observation.calm.combatEvents === 0 : undefined,
  );
  const calm = observation.phaseStarts.find(p => p.phase === 'calm'),
    accident = observation.phaseStarts.find(p => p.phase === 'accident');
  number('L1-05', 'objective-free calm controller interval', calm && accident ? (accident.tick - calm.tick) / 60 : null, 4, 6);
  number('L1-06', 'native Annex exit identities', s1?.exitIds.length, 5, 5);
  add(
    'L1-06',
    'technician is first exit identity',
    s1 ? { technician: s1.techId, exits: s1.exitIds, headings: s1.exitHeadingsDeg } : null,
    'exitIds[0] equals technician id',
    s1?.exitIds.length ? s1.exitIds[0] === s1.techId : undefined,
  );
  number('L1-14', 'admitted garage refuge residents', s1?.house?.ids.length, 6, Infinity);
}
