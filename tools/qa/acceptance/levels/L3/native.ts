import { passivePolicy } from './passivePolicy';
import { fixtureTasks } from './controlledFixtures';
import { fixturePlan } from './fixturePlan';
import { verdictPolicy } from './verdictPolicy';
import { kitingPolicy } from './kitingPolicy';
import { stages } from './stages';
/** Owns this level's native QA route, input cadence and extra report fields. */
import { probePolicy } from './probePolicy';
import type { NativePolicy } from '../nativePolicy';
import { LevelThreeBot, type L3StreetChoice } from '../../../../../src/debug/bot/levels/L3/bot';
import { followFrustum } from '../../frustum';
export const nativePolicy: NativePolicy<'L3'> = {
  id: 'L3',
  probe: probePolicy,
  stages,
  passive: passivePolicy,
  fixtures: fixtureTasks,
  fixturePlan,
  verdict: verdictPolicy,
  kiting: kitingPolicy,
  maxSeconds: 1200,
  typical: false,
  ownReport: false,

  run({ world, report, maxSeconds, street }) {
    const policy = report.policy;
    const generalPolicy = policy === 'typical' ? 'complete' : policy;

    // E21: the shared L3 policy (ordinary inputs only), same as the browser bot.
    const bot = new LevelThreeBot(world, generalPolicy, street as L3StreetChoice | undefined);
    for (let tick = 0; tick < maxSeconds * 60 && !bot.finished; tick++) {
      followFrustum(world);
      world.applyInput(bot.sample(), 'keyboard');
      world.update();
    }

    return report;
  },
};
