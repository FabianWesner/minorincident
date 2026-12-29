import { levelQaPackages } from '../qa/acceptance/levels/registry';
export async function runRegisteredScenario(scenario: string, seed: number, ticks: number, out?: string): Promise<boolean> {
  for (const qa of levelQaPackages())
    if ('simScenario' in qa && typeof qa.simScenario === 'function' && await qa.simScenario(scenario, seed, ticks, out)) return true;
  return false;
}
