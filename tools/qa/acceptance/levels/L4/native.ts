import { passivePolicy } from './passivePolicy';
import { fixtureTasks } from './controlledFixtures';
import { fixturePlan } from './fixturePlan';
import { verdictPolicy } from './verdictPolicy';
import { ordinaryKiting as kitingPolicy } from '../kitingPolicy';
import { stages } from './stages';
/** Owns this level's native QA route, input cadence and extra report fields. */
import { probePolicy } from './probePolicy';
import type { NativePolicy } from '../nativePolicy';
import { LevelFourBot } from '../../../../../src/debug/bot/levels/L4/bot';
import { followFrustum } from '../../frustum';
import { emptyInput } from '../../../../../src/core/InputFrame';
import { markerAnchor } from '../../../../../src/presentation/markerAnchor';
import { strikeAt, visibleThreats } from '../../../../../src/sim/bot/helpers';
import { dHypot, dCos, dSin } from '../../../../../src/core/deterministicMath';
const distance = (a: { x: number; z: number }, b: { x: number; z: number }) => dHypot(a.x - b.x, a.z - b.z);
export const nativePolicy: NativePolicy<'L4'> = {
  id: 'L4',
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

  run({ world, report, maxSeconds, hooks }) {
    const policy = report.policy;
    const generalPolicy = policy === 'typical' ? 'complete' : policy;

    // E22: the shared L4 policy (ordinary inputs only), same as the browser bot.
    const bot = new LevelFourBot(world, hooks?.l4Profile ?? generalPolicy);
    let observation = { x: 0, z: 0, tick: 0 },
      recoveryUntil = 0,
      recoveryAttempt = 0;
    for (let tick = 0; tick < maxSeconds * 60 && !bot.finished; tick++) {
      followFrustum(world);
      const escape = hooks?.l4VisibleMarker && world.systems.missions!.state.l4?.phase === 'collapse';
      const frame = escape ? emptyInput() : bot.sample();
      if (escape) {
        const marker = markerAnchor(world.systems.missions!),
          player = world.entities.get(1)!;
        if (marker) {
          const d = distance(player.transform, marker);
          if (world.tick - observation.tick >= 120) {
            if (dHypot(player.transform.x - observation.x, player.transform.z - observation.z) < 0.7) {
              recoveryUntil = world.tick + 75;
              recoveryAttempt++;
            } else if (world.tick >= recoveryUntil) recoveryAttempt = 0;
            observation = { x: player.transform.x, z: player.transform.z, tick: world.tick };
          }
          const dx = marker.x - player.transform.x,
            dz = marker.z - player.transform.z,
            length = dHypot(dx, dz) || 1;
          const turn = world.tick < recoveryUntil ? (recoveryAttempt % 2 ? Math.PI / 2 : -Math.PI / 2) : 0;
          frame.move = {
            x: (dx * dCos(turn) - dz * dSin(turn)) / length,
            z: (dx * dSin(turn) + dz * dCos(turn)) / length,
          };
          frame.interact = d <= (marker.radius ?? 1.4);
          const target = visibleThreats(world, player.transform, 5).find(e =>
            world.systems.infected!.director.inPlayerView(e.transform, 5),
          );
          if (target)
            strikeAt(frame, target, distance(player.transform, target.transform) < 2.4 ? 'LEFT' : 'RIGHT', player.transform, false);
        }
      }
      world.applyInput(frame, 'keyboard');
      world.update();
    }

    return report;
  },
};

import type { L4Profile } from '../../../../../src/debug/bot/levels/L4/bot';
declare module '../../../../sim-runner/load' {
  interface LevelRunHooks {
    l4Profile?: L4Profile;
    l4VisibleMarker?: boolean;
  }
}
