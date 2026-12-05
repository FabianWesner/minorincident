import { runScenario } from '../qa/acceptance/levels/L1/simScenario';
export async function runRegisteredScenario(scenario: string, seed: number, ticks: number, out?: string): Promise<boolean> {
  return runScenario(scenario, seed, ticks, out);
}
