/**
 * l9-train meet probe: `npx tsx tools/qa/acceptance/levels/L9/trainMeet.ts [seed] [startM]` runs the L9 complete bot with the train's
 * start phase overridden (default: the authored one) and prints when the APC crossed each rail leg, where the train was, every train
 * hit and the longest wait west of a leg. Use a start phase that puts the train on the bot's crossing to prove the careful driver waits.
 */
import '../../../../../src/levels/install';
import { runLevel } from '../../../../sim-runner/levels';
import { l9Of } from '../../../../../src/levels/L9/access';
import { trainTuning, trainCars, legS, aheadOfNose } from '../../../../../src/levels/L9/driving/trainLoop';
import type { SimWorld } from '../../../../../src/sim/root/SimWorld';

const seed = Number(process.argv[2] ?? 1);
if (process.argv[3] !== undefined) (trainTuning as { startM: number }).startM = Number(process.argv[3]);
const crossings: { leg: number; tick: number; z: number; noseAheadM: number }[] = [];
let lastX = -Infinity,
  waitStart: number | null = null,
  longestWait = 0,
  hits: unknown[] = [];
const report = await runLevel('L9', 'complete', seed, undefined, 'auto', undefined, undefined, 0, {
  onTick(w: SimWorld) {
    const l9 = l9Of(w.systems.missions);
    const car = l9 && w.systems.vehicles?.cars.get(l9.state.carId);
    if (!l9 || !car || l9.state.phase !== 'driving') return;
    const p = car.entity.transform;
    for (const leg of [trainTuning.x0, trainTuning.x1])
      if (lastX < leg && p.x >= leg) crossings.push({ leg, tick: w.tick, z: Math.round(p.z), noseAheadM: Math.round(aheadOfNose(w.tick, legS(leg, p.z))) });
    const nearLeg = [trainTuning.x0, trainTuning.x1].some(leg => p.x > leg - 45 && p.x < leg);
    if (nearLeg && car.physics.speed < 0.5) waitStart ??= w.tick;
    else if (waitStart !== null) {
      longestWait = Math.max(longestWait, w.tick - waitStart);
      waitStart = null;
    }
    lastX = p.x;
    hits = l9.driving.state.trainHits ?? [];
    void trainCars;
  },
} as never);
console.log(JSON.stringify({ seed, startM: trainTuning.startM, completed: report.completed, time: report.time, crossings, longestWaitS: longestWait / 60, hits }));
