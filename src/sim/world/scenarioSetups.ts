import type { SimWorld } from '../root/SimWorld';

/**
 * Extra setup for named fixture arenas (cones on the drive course, a horde, a blast car). The fixtures live under
 * tests/fixtures/scenarios and register their setup here when their definitions are loaded, so the simulation never
 * imports test code. `SimWorld.loadScenario` runs the setup of the loaded name once all systems exist.
 */
const setups = new Map<string, (world: SimWorld) => void>();

export function registerScenarioSetup(names: readonly string[], setup: (world: SimWorld) => void): void {
  for (const name of names) setups.set(name, setup);
}

export function runScenarioSetup(world: SimWorld, name: string): void {
  setups.get(name)?.(world);
}
