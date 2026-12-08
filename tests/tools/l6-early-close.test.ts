import { expect, test } from 'vitest';
import { verdictPolicy } from '../../tools/qa/acceptance/levels/L6/verdictPolicy';

const flags = (spawned: number, phaseFlags: string[]) => {
  const observation = {
      l6Admissions: { spawns: [], hatches: [] },
      phases: [{ key: 'step/exit', flags: phaseFlags }],
      waves: [{ key: 'l6.breach1', spawned, firstAttackSeconds: 21, observedSeconds: 160, flags: ['WAVE_FIRST_ATTACK_OVER_20_SECONDS'] }],
    },
    out: string[] = [];
  verdictPolicy.early!((() => ({ native: { run: { completed: true }, observation } })) as never, observation as never, out);
  return out;
};

test('L6 early close: a wave the skilled bot shoots first is fine, a wave that is too small or a stuck chaser is not', () => {
  expect(flags(4, ['SLOW_FOLLOWER:2'])).toEqual([]);
  expect(flags(2, [])).toEqual(['early-close/wave/l6.breach1:WAVE_FEWER_THAN_THREE_COHORT_MEMBERS']);
  expect(flags(4, ['STUCK_CHASER_OVER_30_SECONDS'])).toEqual(['early-close/step/exit:STUCK_CHASER_OVER_30_SECONDS']);
});
