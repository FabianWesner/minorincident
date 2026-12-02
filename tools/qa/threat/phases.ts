import type { RunnerLevel } from '../../sim-runner/levels';
import { levelIds as runnerLevels } from '../../../src/sim/level/level';
import { combatTarget, extraThreatWindowsFor, threatOnlyWindows } from '../acceptance/targets';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import { levelProbes } from '../acceptance/levels/registry';
import type { LevelProbe } from '../acceptance/levels/probe';

// Threat windows come from the acceptance targets: every combat row's window plus the extra passive windows
// (tools/qa/acceptance/targets.ts). `step/<id>` windows are objective steps, `phase/<name>` controller phases.
const windows = (level: RunnerLevel): { window: string; label: string }[] => [
  ...(combatTarget(level) ? [{ window: combatTarget(level)!.window, label: `combat; ${combatTarget(level)!.id}` }] : []),
  ...(extraThreatWindowsFor(level) ?? []).map(extra => ({ window: extra.window, label: `pressure; ${extra.row}` })),
  ...(threatOnlyWindows(level) ?? []).map(window => ({ window, label: 'threat window without its own floor' })),
];
const byLevel = <T>(value: (level: RunnerLevel) => T): Record<RunnerLevel, T> =>
  Object.fromEntries(runnerLevels.map(level => [level, value(level)])) as Record<RunnerLevel, T>;
interface WindowTables {
  steps: Record<RunnerLevel, Record<string, string>>;
  phases: Record<RunnerLevel, string[]>;
  browser: Record<RunnerLevel, { steps: string[]; phases: string[] }>;
}
let cached: WindowTables | undefined;
function windowTables(): WindowTables {
  if (cached) return cached;
  const steps = byLevel(level =>
    Object.fromEntries(
      windows(level)
        .filter(row => row.window.startsWith('step/'))
        .map(row => [row.window.slice(5), row.label]),
    ),
  );
  const phases = byLevel(level =>
    windows(level)
      .filter(row => row.window.startsWith('phase/'))
      .map(row => row.window.slice(6)),
  );
  return (cached = { steps, phases, browser: byLevel(level => ({ steps: Object.keys(steps[level]), phases: phases[level] })) });
}
export const threatSteps = (level: RunnerLevel) => windowTables().steps[level];
export const threatPhases = (level: RunnerLevel) => windowTables().phases[level];
/** Serializable combat-window data for browser observers. */
export const browserThreatWindows = () => windowTables().browser;

/** Controller phase names come from the level probes (stateless for this read). */
let controllers: Record<RunnerLevel, LevelProbe> | undefined;

export interface Phase {
  key: string;
  label: string;
  threat: boolean;
}
export function phases(world: SimWorld, level: RunnerLevel): Phase[] {
  const mission = world.systems.missions!;
  // The final objective is already achieved. Gates can safely isolate the
  // courier during the required invulnerable ending; that is no longer a
  // combat reachability window (G-20).
  if (mission.state.runOutUntil !== undefined) return [{ key: 'phase/run-out', label: 'level-end run-out', threat: false }];
  const rows = mission.def.steps
    .filter(step => mission.state.steps[step.id]?.status === 'active')
    .map(step => ({
      key: `step/${step.id}`,
      label: `${step.id}: ${step.text}`,
      threat: !!threatSteps(level)[step.id],
    }));
  controllers ??= levelProbes();
  const controller = controllers[level].controllerPhase?.(world);
  if (controller)
    rows.push({ key: `phase/${controller}`, label: `controller: ${controller}`, threat: threatPhases(level).includes(controller) });
  return rows;
}
