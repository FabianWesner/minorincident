/** Shared receipt writer and physical simulation helpers for controlled fixtures. */
import { SimWorld } from '../../../../src/sim/root/SimWorld';
import type { FixtureReceipt } from '../../accept/fixtures';
import type { Tier } from '../../accept/probe';
import type { RunnerLevel } from '../../../sim-runner/levels';
export interface FixtureContext {
  level: RunnerLevel;
  following: RunnerLevel | undefined;
  tier: Tier;
  sourceHash: string;
  path: string;
  result: FixtureReceipt;
  add(id: string, clause: string, value: unknown, target: string, pass: boolean | undefined): void;
  fixture(name: string, run: () => Promise<void> | void): Promise<void>;
}
export type FixtureTasks = Record<string, () => Promise<void>>;
export async function arena(tier: Tier, scenario = 'horde-arena') {
  const world = new SimWorld();
  await world.init();
  try {
    world.loadScenario(scenario, 1);
    return world;
  } catch (error) {
    world.dispose();
    throw error;
  }
}
export const step = (world: SimWorld, ticks: number) => {
  for (let i = 0; i < ticks; i++) world.update();
};
