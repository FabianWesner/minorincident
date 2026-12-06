import { ordinaryPassive as passivePolicy } from '../passivePolicy';
import { fixtureTasks } from './controlledFixtures';
import { fixturePlan } from './fixturePlan';
import { verdictPolicy } from './verdictPolicy';
import { ordinaryKiting as kitingPolicy } from '../kitingPolicy';
import { stages } from './stages';
/** Owns the native pickup, encounter and bus route, with its event-based completion report. */
import { probePolicy } from './probePolicy';
import type { NativePolicy } from '../nativePolicy';
import type { SimWorld } from '../../../../../src/sim/root/SimWorld';
import type { MissionResult } from '../../../../../src/sim/missions/types';
import type { LevelReport } from '../../../../sim-runner/levels';
import { LevelSevenBot } from '../../../../../src/debug/bot/levels/L7/bot';
import { followFrustum } from '../../frustum';
import { emptyInput, type InputFrame } from '../../../../../src/core/InputFrame';
import { l7DepartureOf, l7EncountersOf } from '../../../../../src/levels/L7/services';
export const nativePolicy: NativePolicy<'L7'> = {
  id: 'L7',
  probe: probePolicy,
  stages,
  passive: passivePolicy,
  fixtures: fixtureTasks,
  fixturePlan,
  verdict: verdictPolicy,
  kiting: kitingPolicy,
  maxSeconds: 1200,
  typical: true,
  ownReport: true,
  run: ({ world, report, maxSeconds, onComplete }) => runSeven(world, report, maxSeconds, onComplete),
};
function runSeven(
  world: SimWorld,
  report: LevelReport,
  maxSeconds: number,
  onComplete?: (world: SimWorld, result: MissionResult) => void,
): LevelReport {
  const bot = new LevelSevenBot(world, report.policy);
  let lastFrame: InputFrame = emptyInput();
  const stop = world.events.on('level.completed', e => {
    if (e.type !== 'level.completed' || e.id !== 'L7') return;
    report.completed = true;
    report.outcome = 'complete';
    report.time = world.tick / 60;
    report.damageTaken = e.result.damage;
    report.survivorsSaved = e.result.rescued;
    report.survivorsTotal = l7EncountersOf(world)!.state.roster.length;
    onComplete?.(world, e.result);
  });
  const deathStop = world.events.on('player.died', () => {
    report.deaths++;
  });
  try {
    for (let tick = 0; tick < maxSeconds * 60 && !report.completed; tick++) {
      followFrustum(world);
      const p = world.entities.get(1)!;
      if (p.health.current <= 0) {
        world.applyInput(emptyInput(), 'keyboard');
        world.update();
        continue;
      }
      report.furthestObjective = l7EncountersOf(world)!.state.started ? 'bus-departure' : 'rocket-pickup';
      const f = report.policy === 'typical' && tick % 6 !== 0 ? lastFrame : bot.sample();
      if (report.policy === 'typical' && tick % 6 === 0) lastFrame = f;
      world.applyInput(f, 'keyboard');
      world.update();
    }
    if (!report.completed) {
      report.time = world.tick / 60;
      report.failures[report.outcome] = 1;
      report.blocker = {
        objective: report.furthestObjective,
        detail: JSON.stringify({
          phase: l7DepartureOf(world)!.state.phase,
          hp: world.entities.get(1)!.health.current,
          roster: l7EncountersOf(world)!.state.roster.map(r => ({ ...r, at: world.entities.get(r.id)?.transform })),
        }),
        player: { ...world.entities.get(1)!.transform },
      };
    }
    return report;
  } finally {
    stop();
    deathStop();
  }
}
