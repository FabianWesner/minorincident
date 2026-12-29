import { runLevel } from '../../../../sim-runner/levels';
import { startCampaign } from '../../../../../src/sim/progression/Campaign';
import { SimObserver } from '../../../accept/observer';
for (const seed of [1, 2, 3]) {
  let observer: SimObserver;
  const run = await runLevel('L8', 'complete', seed, 210, 'auto', startCampaign('L8', seed), undefined, 0, {
    passive: true,
    beforeBegin: world => {
      observer = new SimObserver(world, 'L8', { acceptance: false, paths: false, followersOnly: true });
    },
    beforeDispose: () => {
      console.log(
        'PASSIVE',
        seed,
        JSON.stringify(observer.finishThreat().phases.map(({ key, followerSpeeds }) => ({ key, followerSpeeds }))),
      );
    },
  });
  console.log('PASSIVE_RESULT', seed, run.outcome, run.time);
}
