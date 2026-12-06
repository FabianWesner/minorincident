import { ordinaryPassive as passivePolicy } from '../passivePolicy';
import type { FixtureTasks } from '../fixtureContext';
const fixtureTasks = (): FixtureTasks => ({});
import { fixturePlan } from './fixturePlan';
import { ordinaryVerdict as verdictPolicy } from '../verdictPolicy';
import { kitingPolicy } from './kitingPolicy';
import { stages } from './stages';
/** Owns the native zoo route and its survivor census. */
import { probePolicy } from './probePolicy';
import type { NativePolicy } from '../nativePolicy';
import { LevelEightBot } from '../../../../../src/debug/bot/levels/L8/bot';
import { followFrustum } from '../../frustum';
import { l8Of } from '../../../../../src/levels/L8/access';
export const nativePolicy: NativePolicy<'L8'> = {
  id: 'L8',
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
  finish({ world, report }) {
    const mission = world.systems.missions!;
    if (report.completed && mission.state.result) {
      report.survivorsSaved = mission.state.result.rescued;
      report.survivorsTotal = l8Of(mission)!.state.roster.length;
    }
  },
  run({ world, report, maxSeconds, hooks }) {
    const bot = new LevelEightBot(world, hooks?.passive ? 'threat-passive' : report.policy);
    for (let i = 0; i < maxSeconds * 60 && !bot.finished; i++) {
      followFrustum(world);
      world.applyInput(bot.sample(), 'keyboard');
      world.update();
    }
    return report;
  },
};
