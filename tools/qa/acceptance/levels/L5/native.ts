import { ordinaryPassive as passivePolicy } from '../passivePolicy';
import { fixtureTasks } from './controlledFixtures';
import { fixturePlan } from './fixturePlan';
import { verdictPolicy } from './verdictPolicy';
import { kitingPolicy } from './kitingPolicy';
import { stages } from './stages';
/** Owns this level's native QA route, input cadence and extra report fields. */
import { probePolicy } from './probePolicy';
import type { NativePolicy } from '../nativePolicy';
import { LevelFiveBot } from '../../../../../src/debug/bot/levels/L5/bot';
export const nativePolicy: NativePolicy<'L5'> = {
  id: 'L5',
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
  carry({ world }, campaign) {
    campaign.survivors = [...(world.systems.missions!.state.result?.survivors ?? [])];
  },
  run({ world, report, maxSeconds, hooks }) {
    const policy = report.policy;
    const generalPolicy = policy === 'typical' ? 'complete' : policy;

    // E23: the shared L5 policy (ordinary inputs only), same as the browser bot.
    const bot = new LevelFiveBot(world, hooks?.passive ? 'evade-only' : generalPolicy);
    for (let tick = 0; tick < maxSeconds * 60 && !bot.finished; tick++) {
      world.applyInput(bot.sample(), 'keyboard');
      world.update();
    }

    return report;
  },
};
