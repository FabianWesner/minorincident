import { runnerLevels, type RunnerLevel } from '../../sim-runner/levels';
import { combatTargets, extraThreatWindows, threatOnlyWindows } from '../acceptance/targets';
import type { SimWorld } from '../../../src/sim/world/SimWorld';
import { l7DepartureOf, l7EncountersOf } from '../../../src/levels/L7/services';
import { l8Of } from '../../../src/levels/L8/access';
import { l9Of } from '../../../src/levels/L9/access';

// Threat windows come from the acceptance targets: every combat row's window plus the extra passive windows
// (tools/qa/acceptance/targets.ts). `step/<id>` windows are objective steps, `phase/<name>` controller phases.
const windows = (level: RunnerLevel): { window: string; label: string }[] => [
  ...(combatTargets[level] ? [{ window: combatTargets[level]!.window, label: `combat; ${combatTargets[level]!.id}` }] : []),
  ...(extraThreatWindows[level] ?? []).map(extra => ({ window: extra.window, label: `pressure; ${extra.row}` })),
  ...(threatOnlyWindows[level] ?? []).map(window => ({ window, label: 'threat window without its own floor' })),
];
const byLevel = <T>(value: (level: RunnerLevel) => T): Record<RunnerLevel, T> =>
  Object.fromEntries(runnerLevels.map(level => [level, value(level)])) as Record<RunnerLevel, T>;
export const threatSteps = byLevel(level =>
  Object.fromEntries(
    windows(level)
      .filter(row => row.window.startsWith('step/'))
      .map(row => [row.window.slice(5), row.label]),
  ),
);
const threatPhases = byLevel(level =>
  windows(level)
    .filter(row => row.window.startsWith('phase/'))
    .map(row => row.window.slice(6)),
);

export interface Phase {
  key: string;
  label: string;
  threat: boolean;
}
export function phases(world: SimWorld, level: RunnerLevel): Phase[] {
  const mission = world.missions!;
  // The final objective is already achieved. Gates can safely isolate the
  // courier during the required invulnerable ending; that is no longer a
  // combat reachability window (G-20).
  if (mission.state.runOutUntil !== undefined) return [{ key: 'phase/run-out', label: 'level-end run-out', threat: false }];
  const rows = mission.def.steps
    .filter(step => mission.state.steps[step.id]?.status === 'active')
    .map(step => ({
      key: `step/${step.id}`,
      label: `${step.id}: ${step.text}`,
      threat: !!threatSteps[level][step.id],
    }));
  const s = mission.state;
  let controller: string | undefined = s.l1?.phase ?? s.l2?.phase ?? s.l3?.phase ?? s.l4?.phase ?? s.l5?.phase ?? s.l6?.phase;
  if (level === 'L7')
    controller =
      l7DepartureOf(world)!.state.phase === 'waiting'
        ? l7EncountersOf(world)!.state.started
          ? 'encounters'
          : 'pickup'
        : l7DepartureOf(world)!.state.phase;
  if (level === 'L8')
    controller = world.vehicles?.active === l8Of(mission)!.state.carId ? 'boarding' : l8Of(mission)!.state.breachedAt ? 'breached' : 'sanctuary';
  if (level === 'L9') controller = l9Of(mission)?.state.phase;
  if (controller)
    rows.push({ key: `phase/${controller}`, label: `controller: ${controller}`, threat: threatPhases[level].includes(controller) });
  return rows;
}
