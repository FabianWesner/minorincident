import { lookTarget } from './targets';
/** Owns this level's threat verdict evidence and exceptions. */
import { ordinaryVerdict, type VerdictPolicy } from '../verdictPolicy';
import { tenRunMean } from '../../../accept/tenRunMean';
export const verdictPolicy: VerdictPolicy = {
  ...ordinaryVerdict,
  multiSeedPace: true,
  paceRunCount: 10,
  multiSeedRate: true,
  skilledFloor: { key: lookTarget.window, rate: lookTarget.perMinute },
  tenRun(stage) {
    const rows = Array.from({ length: 10 }, (_, i) => {
      const seed = i + 1, result = stage(`L5/skilled/${seed}`), run = result.native?.run, phase = result.native?.observation?.phases.find(row => row.key === lookTarget.window);
      const valid = !!run?.completed && !result.error;
      return { seed, valid, value: valid && phase ? phase.attacksPerMinute + phase.groupAttacksPerMinute : null };
    });
    const mean = tenRunMean(rows, lookTarget.perMinute);
    return { flags: mean.pass === false ? [`L5-05:MEAN_ATTACK_STARTS_BELOW_${lookTarget.perMinute}:${mean.mean}`] : mean.pass === undefined ? ['L5-05:MEAN_ATTACK_STARTS_NOT_CHECKED'] : [], evidence: { measurementTier: 'high', rows, mean } };
  },
};
