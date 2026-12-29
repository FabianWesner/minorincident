import { ordinaryPassive as passivePolicy } from '../passivePolicy';
import { fixtureTasks } from './controlledFixtures';
import { fixturePlan } from './fixturePlan';
import { ordinaryVerdict as verdictPolicy } from '../verdictPolicy';
import { kitingPolicy } from './kitingPolicy';
import { stages } from './stages';
/** Owns this level's native QA route, input cadence and extra report fields. */
import { probePolicy } from './probePolicy';
import type { NativePolicy } from '../nativePolicy';
import { runL1 } from './runner';
export const nativePolicy: NativePolicy<'L1'> = {
  id: 'L1',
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

  run({ world, report, maxSeconds }) {
    const mission = world.systems.missions!;
    const policy = report.policy;
    const seed = report.seed;
    const generalPolicy = policy === 'typical' ? 'complete' : policy;

    const l1 = runL1(world, mission, generalPolicy, { seed, maxSeconds });
    report.outcome = l1.outcome === 'complete' ? 'complete' : 'tick-budget';

    return report;
  },
};
