import type { SimWorld } from '../root/SimWorld';

/**
 * Extra setup for named QA arenas (cones on the drive course, a horde, a blast car). The arenas live in src/debug/scenarios
 * (QA builds, tests and tools only) and register their setup here, so the simulation never imports QA or test code.
 * `SimWorld.loadScenario` runs the setup of the loaded name once all systems exist.
 */
const setups = new Map<string, (world: SimWorld) => void>();

export function registerScenarioSetup(names: readonly string[], setup: (world: SimWorld) => void): void {
  for (const name of names) setups.set(name, setup);
}

export function runScenarioSetup(world: SimWorld, name: string): void {
  setups.get(name)?.(world);
}
