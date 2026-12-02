/**
 * Installs the QA probes on the render/HUD views (presentation/viewProbes) from the page parameters. Called once from
 * main.ts in QA builds before the game is created; production never imports it.
 */
import { attribute } from '../ui/dom';
import { viewProbes } from '../presentation/viewProbes';

export function installViewProbes(params: URLSearchParams): void {
  const test = params.has('test');
  viewProbes.healthBars = test;
  viewProbes.routineHands = test;
  viewProbes.workerCpuRate = Number(params.get('workerCpu') ?? 1);
  viewProbes.mapPin = (pin, x, z) => {
    attribute(pin, 'data-world-x', String(x));
    attribute(pin, 'data-world-z', String(z));
  };
}
