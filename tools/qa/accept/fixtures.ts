import { nextLevel } from '../../../src/sim/level/level';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { type RunnerLevel } from '../../sim-runner/levels';
import { Clause } from './evaluate';
import { Tier } from './probe';
import { levelQa } from '../acceptance/levels/registry';
import { fixtureTasks as commonFixtures } from './fixtureTasks';

/** Every source under a fixture directory, sorted so the hash does not depend on directory order. */
function fixtureFiles(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => a.name.localeCompare(b.name))
    .flatMap(entry => (entry.isDirectory() ? fixtureFiles(`${dir}/${entry.name}`) : [`${dir}/${entry.name}`]));
}
/** Shared fixture inputs outside the level folders; the level folders themselves are walked. */
const sharedFixtureFiles = [
  'tools/qa/accept/fixtureTasks.ts',
  'tools/qa/accept/health-bar-fixtures.ts',
  'tools/qa/accept/fixtures.ts',
  'src/debug/scenarios/infected.ts',
  'src/debug/scenarios/combat-arena.ts',
];
export const fixtureHash = () => {
  const hash = createHash('sha256');
  for (const file of [...fixtureFiles('tools/qa/acceptance/levels'), ...sharedFixtureFiles]) hash.update(readFileSync(file));
  return hash.digest('hex');
};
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
  const context = { level, following: nextLevel(level), tier, sourceHash, path, result, add, fixture };
  const tasks = { ...commonFixtures(context), ...levelQa(level).native.fixtures(context) };
  for (const key of plan) {
    const task = tasks[key];
    if (!task) throw new Error(`Unknown fixture: ${key}`);
    const started = performance.now();
    await task();
    console.log(`[qa:accept:time] ${level} ${tier}/fixture ${key}: ${((performance.now() - started) / 1000).toFixed(1)} s`);
  }
  return result;
}
