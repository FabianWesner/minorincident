import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { type RunnerLevel } from '../../sim-runner/levels';
import { Clause } from './evaluate';
import { Tier } from './probe';
import { levelQa, fixtureSources } from '../acceptance/levels/registry';
import { fixtureTasks as commonFixtures } from './fixtureTasks';

export const fixtureHash = () =>
  fixtureSources()
    .reduce((hash, file) => hash.update(readFileSync(file)), createHash('sha256'))
    .update(readFileSync(new URL('./fixtureTasks.ts', import.meta.url)))
    .update(readFileSync(new URL('../acceptance/levels/nativeWeapons.ts', import.meta.url)))
    .update(readFileSync(new URL('../acceptance/levels/fixtureContext.ts', import.meta.url)))
    .update(readFileSync(new URL('../acceptance/levels/L6/trajectories.ts', import.meta.url)))
    .update(readFileSync(new URL('../acceptance/levels/L5/alphas.ts', import.meta.url)))
    .update(readFileSync(new URL('../acceptance/levels/L6/fists-route.ts', import.meta.url)))
    .update(readFileSync(new URL('../acceptance/levels/L5/shotgun.ts', import.meta.url)))
    .update(readFileSync(new URL('../acceptance/levels/L6/pickup-approach-fixture.ts', import.meta.url)))
    .update(readFileSync(new URL('./fixtures.ts', import.meta.url)))
    .update(readFileSync(new URL('../acceptance/levels/L1/spread.ts', import.meta.url)))
    .update(readFileSync(new URL('../acceptance/levels/L3/fallback.ts', import.meta.url)))
    .update(readFileSync(new URL('../acceptance/levels/L3/pressure.ts', import.meta.url)))
    .update(readFileSync(new URL('./health-bar-fixtures.ts', import.meta.url)))
    .update(readFileSync(new URL('../acceptance/levels/L4/fixtures.ts', import.meta.url)))
    .update(readFileSync('tools/qa/acceptance/levels/L2/runner.ts'))
    .update(readFileSync('tools/qa/acceptance/levels/L3/runner.ts'))
    .update(readFileSync('tools/qa/acceptance/levels/L6/runner.ts'))
    .update(readFileSync('src/debug/scenarios/infected.ts'))
    .update(readFileSync('src/debug/scenarios/combat-arena.ts'))
    .update(readFileSync('tools/qa/acceptance/levels/L2/visibility.ts'))
    .update(
      existsSync('docs/reports/fix55-a/L2-06-visibility.json')
        ? readFileSync('docs/reports/fix55-a/L2-06-visibility.json')
        : 'missing-visibility-evidence',
    )
    .digest('hex');
export interface FixtureReceipt {
  version: 1;
  level: RunnerLevel;
  tier: Tier;
  sourceHash: string;
  fixtureHash: string;
  checks: Clause[];
  errors: string[];
  observations?: Record<string, unknown>;
}
export async function runFixtures(level: RunnerLevel, tier: Tier, sourceHash: string, path: string): Promise<FixtureReceipt> {
  const plan = levelQa(level).native.fixturePlan;
  const result: FixtureReceipt = { version: 1, level, tier, sourceHash, fixtureHash: fixtureHash(), checks: [], errors: [] };
  const add = (id: string, clause: string, value: unknown, target: string, pass: boolean | undefined) =>
    result.checks.push({
      id,
      clause,
      value,
      target,
      status: pass === undefined ? 'NOT CHECKED' : pass ? 'PASS' : 'FAIL',
      tier,
      policy: 'controlled-fixture',
      receipt: path,
    });
  async function fixture(name: string, run: () => Promise<void> | void) {
    try {
      await run();
    } catch (error) {
      result.errors.push(`${name}: ${String(error)}`);
    }
  }
  const context = { level, tier, sourceHash, path, result, add, fixture };
  const tasks = { ...commonFixtures(context), ...levelQa(level).native.fixtures(context) };
  for (const key of plan) {
    const task = tasks[key];
    if (!task) throw new Error(`Unknown fixture: ${key}`);
    await task();
  }
  return result;
}
