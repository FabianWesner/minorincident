import { ordinaryPassive as passivePolicy } from '../passivePolicy';
import { fixtureTasks } from './controlledFixtures';
import { fixturePlan } from './fixturePlan';
import { verdictPolicy } from './verdictPolicy';
import { ordinaryKiting as kitingPolicy } from '../kitingPolicy';
import { stages } from './stages';
/** Owns this level's native QA route, input cadence and extra report fields. */
import { probePolicy } from './probePolicy';
import type { NativePolicy } from '../nativePolicy';
import { LevelSixBot } from '../../../../../src/debug/bot/levels/L6/bot';
import { followFrustum } from '../../frustum';
import { emptyInput, type InputFrame } from '../../../../../src/core/InputFrame';
export const nativePolicy: NativePolicy<'L6'> = {
  id: 'L6',
  probe: probePolicy,
  stages,
  passive: passivePolicy,
  fixtures: fixtureTasks,
  fixturePlan,
  verdict: verdictPolicy,
  kiting: kitingPolicy,
  maxSeconds: 1200,
  typical: true,
  ownReport: false,

  run({ world, report, maxSeconds, hooks }) {
    const policy = report.policy;

    const bot = new LevelSixBot(world, hooks?.l6Profile ?? policy);
    let frame: InputFrame = emptyInput();
    for (let i = 0; i < maxSeconds * 60 && !bot.finished; i++) {
      followFrustum(world);
      if (policy !== 'typical' || i % 6 === 0) frame = bot.sample();
      world.applyInput(frame, 'keyboard');
      world.update();
    }

    return report;
  },
};

import type { L6Profile } from '../../../../../src/debug/bot/levels/L6/bot';
declare module '../../../../sim-runner/load' {
  interface LevelRunHooks {
    l6Profile?: L6Profile;
  }
}
