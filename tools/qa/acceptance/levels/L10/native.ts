import { passivePolicy } from './passivePolicy';
import { fixtureTasks } from './controlledFixtures';
import { fixturePlan } from './fixturePlan';
import { verdictPolicy } from './verdictPolicy';
import { kitingPolicy } from './kitingPolicy';
import { stages } from './stages';
/** Owns this level's native QA route, input cadence and extra report fields. */
import { probePolicy } from './probePolicy';
import type { NativePolicy } from '../nativePolicy';
import { runTen } from './runner';
export const nativePolicy: NativePolicy<'L10'> = {
  id: 'L10',
  probe: probePolicy,
  stages,
  passive: passivePolicy,
  fixtures: fixtureTasks,
  fixturePlan,
  verdict: verdictPolicy,
  kiting: kitingPolicy,
  maxSeconds: 1800,
  typical: false,
  ownReport: false,

  run({ world, report, maxSeconds, hooks }) {
    const policy = report.policy;

    if (hooks?.l10Walk) {
      const apply = world.applyInput.bind(world);
      world.applyInput = (frame, scheme) => apply({ ...frame, walk: true }, scheme);
    }
    report.cureReleases = 0;
    const stop = world.events.on('mission.signal', e => {
      if (e.type === 'mission.signal' && e.name === 'cure-released') report.cureReleases!++;
    });
    try {
      const result = runTen(world, policy, maxSeconds, hooks?.passive ? (hooks.passiveHoldSeconds ?? 60) : undefined);
      report.regions = result.regions;
      report.maxConcurrentInfected = result.maxConcurrentInfected;
    } finally {
      stop();
    }
    return report;
  },
};

declare module '../../../../sim-runner/load' {
  interface LevelRunHooks {
    l10Walk?: boolean;
  }
}
