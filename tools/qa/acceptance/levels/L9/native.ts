import { ordinaryPassive as passivePolicy } from '../passivePolicy';
import { fixtureTasks } from './controlledFixtures';
import { fixturePlan } from './fixturePlan';
import { verdictPolicy } from './verdictPolicy';
import { ordinaryKiting as kitingPolicy } from '../kitingPolicy';
import { stages } from './stages';
/** Owns this level's native QA route, input cadence and extra report fields. */
import { probePolicy } from './probePolicy';
import type { NativePolicy } from '../nativePolicy';
import { LevelNineBot } from '../../../../../src/debug/bot/levels/L9/bot';
import { l9Of } from '../../../../../src/levels/L9/access';
import { emptyInput, type InputFrame } from '../../../../../src/core/InputFrame';
export const nativePolicy: NativePolicy<'L9'> = {
  id: 'L9',
  probe: probePolicy,
  stages,
  passive: passivePolicy,
  fixtures: fixtureTasks,
  fixturePlan,
  verdict: verdictPolicy,
  kiting: kitingPolicy,
  maxSeconds: 600,
  typical: true,
  ownReport: false,

  run({ world, report, maxSeconds, hooks }) {
    const mission = world.systems.missions!;
    const policy = report.policy;

    const bot = new LevelNineBot(world, hooks?.l9Route ?? 'road', hooks?.l9Detour ?? true, policy === 'typical' ? 0.7 : 1, policy);
    let frame: InputFrame = emptyInput();
    for (let i = 0; i < maxSeconds * 60 && mission.state.phase !== 'result' && mission.state.phase !== 'progression'; i++) {
      if (policy !== 'typical' || i % 6 === 0) frame = bot.sample();
      world.applyInput(frame, 'keyboard');
      world.update();
    }
    const evacuation = l9Of(world.systems.missions!)!.driving.state;
    report.survivorsTotal = evacuation.roster.length;
    report.survivorsSaved = evacuation.evacuated.length;

    return report;
  },
};

declare module '../../../../sim-runner/load' {
  interface LevelRunHooks {
    l9Route?: string;
    l9Detour?: boolean;
  }
}
