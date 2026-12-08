import { retreatTarget, targets } from './targets';
/** L6 acceptance rows: the level's clauses evaluated from one native receipt (tools/qa/accept/evaluate.ts runs the shared rows). */
import type { RowContext } from '../../../accept/evaluate';
import { evaluateRate } from '../../../accept/rateVerdict';

export function l6Rows(ctx: RowContext): void {
  const { course, receipt, add, number, observation, threat, initial, state, competent, phase } = ctx;
  const s6 = ctx.state.l6;
  number('L6-01', 'initial shelter occupant identities', initial.mission.l6?.survivors.length, 24, 29);
  add(
    'L6-01',
    'initial shelter roster full health',
    initial.census
      .filter(e => initial.mission.l6?.survivors.some(survivor => survivor.id === e.id))
      .map(e => ({ id: e.id, hp: e.hp, maxHp: e.maxHp })),
    'every resident starts full health',
    initial.mission.l6?.survivors.length
      ? initial.mission.l6.survivors.every(survivor => {
          const entity = initial.census.find(e => e.id === survivor.id);
          return !!entity && entity.hp === entity.maxHp;
        })
      : undefined,
  );
  number('L6-02', 'new weapon pickup census', initial.census.filter(e => e.pickup && 'actionId' in e.pickup).length, 0, 0);
  // Use the committed breach event: checkpoint restore shifts future mission
  // timers, so the final scheduled deadline can be later than the actual breach.
  const breach1 = observation.ledger.find(event => event.type === 'l6.breach1');
  const breach2 = observation.ledger.find(event => event.type === 'l6.breach2');
  const bang = observation.ledger.find(event => event.type === 'l6.bang' && event.breach === 1);
  course.number('L6-03', 'first breach level clock', breach1 ? breach1.tick / 60 : null, 30, 40);
  number('L6-03', 'first breach bang lead', breach1 && bang ? (breach1.tick - bang.tick) / 60 : null, 1.5, Infinity);
  number(
    'L6-03',
    'actual first-wave spawn admissions (floor traversal still open)',
    s6?.spawnLog.filter(entry => entry.wave === 1).length,
    4,
    Infinity,
  );
  course.number('L6-04', 'second breach delay', breach1 && breach2 ? (breach2.tick - breach1.tick) / 60 : null, 20, 30);
  number('L6-04', 'second-wave admitted identities', s6?.spawnLog.filter(entry => entry.wave === 2).length, 5, Infinity);
  number(
    'L6-04',
    'second-wave source accesses',
    s6 ? new Set(s6.spawnLog.filter(entry => entry.wave === 2).map(entry => entry.door)).size : null,
    2,
    Infinity,
  );
  if (!competent)
    for (const name of ['l6.breach1', 'l6.breach2']) {
      const wave = threat?.waves.find(wave => wave.key === name);
      course.add(
        'L6-05',
        `stationary first attack after ${name}`,
        wave?.firstAttackSeconds ?? null,
        'player windup≤15s after this breach caption',
        wave?.firstAttackSeconds != null ? wave.firstAttackSeconds <= 15 : wave && wave.observedSeconds >= 15 ? false : undefined,
      );
    }
  if (competent) {
    course.add('L6-07', 'ordinary retreat route completion', receipt.run?.outcome, 'complete', receipt.run?.completed);
    const retreatRate = evaluateRate(
      phase('step/retreat') ? phase('step/retreat')!.attacksPerMinute + phase('step/retreat')!.groupAttacksPerMinute : null,
      targets.extra![0].perMinute,
    );
    course.add('L6-07', 'retreat player/group windups per minute', retreatRate.value, `≥${targets.extra![0].perMinute}`, retreatRate.pass);
    const tenRun = receipt.l6RetreatTenRun;
    course.add('L6-07', 'mean actual HP lost during retreat over seeds 1–10', tenRun ? { vote: 'ten-run mean', ...tenRun } : null,
      `mean ≥${retreatTarget.damageHp} HP; at least 8 valid runs`, tenRun?.damageMean.pass);
    course.add('L6-07', 'mean attacks on followers per minute during retreat over seeds 1–10', tenRun ? { vote: 'ten-run mean', ...tenRun } : null,
      `mean ≥${retreatTarget.followerPerMinute}/min; at least 8 valid runs`, tenRun?.followerMean.pass);
    number('L6-07', 'retreat concurrent infected cap', observation.phasePeaks.retreat?.alive, 0, retreatTarget.concurrentCap);
    const result = state.result;
    add(
      'L6-12',
      'result roster accounting',
      result ? { in: result.survivorsIn, out: result.rescued, lost: result.survivorsLost } : null,
      'in = out + lost',
      result?.survivorsIn !== undefined && result.survivorsLost !== undefined
        ? result.survivorsIn === result.rescued + result.survivorsLost
        : undefined,
    );
  }
}
