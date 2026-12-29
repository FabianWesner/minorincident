import { mkdir, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import { stateHash } from '../../../../../src/sim/world/stateHash';
import { loadMission } from '../../../../sim-runner/load';
import { runL1, type L1Profile } from './runner';

/** Runs the L1 bot profiles exposed by the simulator's scenario CLI. */
export async function runScenario(scenario: string, seed: number, ticks: number, out?: string): Promise<boolean> {
  const match = /^l1-(complete|newbie|idle|evade-only)$/.exec(scenario);
  if (!match) return false;
  const { world, mission } = await loadMission('L1', seed);
  try {
    const started = performance.now();
    const report = runL1(world, mission, match[1] as L1Profile, { seed, maxSeconds: ticks === 600 ? 900 : ticks / 60 });
    const output = out ?? `test-results/sim/${scenario}-seed-${seed}.json`;
    await mkdir(dirname(output), { recursive: true });
    await writeFile(output, JSON.stringify({ ...report, ticks: world.tick, wallMs: Math.round(performance.now() - started), stateHash: stateHash(world.getState()) }, null, 2) + '\n');
    console.log(JSON.stringify({ output, outcome: report.outcome, simSeconds: report.simSeconds, deaths: report.deaths, maxInfected: report.maxInfected }));
    return true;
  } finally {
    world.dispose();
  }
}
