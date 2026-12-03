/** Exposes the registered level targets and shared global thresholds to acceptance and threat runners. */
import '../../../src/levels/install';
import type { RunnerLevel } from '../../sim-runner/levels';
import { levelPackage } from '../../../src/sim/level/levelRegistry';
import { runOutRule } from '../../../src/sim/missions/Respawn';
import { levelQa, levelQaPackages } from './levels/registry';
import type { CombatTarget, ExtraThreatWindow } from './targetPolicy';
export type { CombatTarget, Tier, SamplePolicy } from './targetPolicy';
import { bridgeTarget } from './levels/L2/targets';
import { checkpointTarget } from './levels/L3/targets';
import { lookTarget } from './levels/L5/targets';
import { retreatTarget } from './levels/L6/targets';
export { streamTargets } from './levels/L3/targets';
export { holdTargets } from './levels/L4/targets';
export const skilledTargets = { bridge: bridgeTarget, look: lookTarget, checkpoint: checkpointTarget, retreat: retreatTarget } as const;
export const globalTargets = {
  infectedPeak: { id: 'G-05', max: 200, doc: ['infected ≤ 200 on both tiers'] },
  pickupReach: { id: 'G-10', groundM: 1.5, shelfM: 2.2, doc: ['≤ 1.5 m ground, ≤ 2.2 m shelf'] },
  followerPace: { id: 'G-13', ratio: 0.95, minSamples: 10, waitingPercent: 10, doc: ['≥ 0.95× the group median', '≤ 10 % of escort time'] },
  runOut: { id: 'G-20', ticks: runOutRule.seconds * 60, doc: [`runs ${runOutRule.seconds} s more`] },
  cohort: { id: 'G-22', minMembers: 3, firstAttackSeconds: 20, doc: ['first attack ≤ 20 s after the announcement'] },
} as const;
export const kitingTargets = { attacksPerMinute: 2, landedHitsPerMinute: 2, circlesMovingShare: 0.95 } as const;
export function startArsenal(level: RunnerLevel): string[] {
  const racks = levelPackage(level)!.campaign.startRack;
  return [...racks.LEFT, ...racks.RIGHT];
}

export const combatTarget = (level: RunnerLevel): CombatTarget | undefined => levelQa(level).targets.combat;
export const combatTargets = (): Partial<Record<RunnerLevel, CombatTarget>> =>
  Object.fromEntries(levelQaPackages().flatMap(qa => (qa.targets.combat ? [[qa.id, qa.targets.combat]] : [])));
export const extraThreatWindowsFor = (level: RunnerLevel): ExtraThreatWindow[] => levelQa(level).targets.extra;
export const extraThreatWindows = (): Partial<Record<RunnerLevel, ExtraThreatWindow[]>> =>
  Object.fromEntries(levelQaPackages().flatMap(qa => (qa.targets.extra.length ? [[qa.id, qa.targets.extra]] : [])));
export const threatOnlyWindows = (level: RunnerLevel): string[] => levelQa(level).targets.observed;
export function waveRoles(): { opening: string[]; reinforcement: string[] } {
  const roles = levelQaPackages().map(qa => qa.targets.roles);
  return {
    opening: roles
      .flatMap(r => r.opening)
      .sort((a, b) => a.order - b.order)
      .map(r => r.prefix),
    reinforcement: roles
      .flatMap(r => r.reinforcement)
      .sort((a, b) => a.order - b.order)
      .map(r => r.prefix),
  };
}
export function waveRole(key: string): 'opening' | 'reinforcement' | null {
  const roles = waveRoles();
  return roles.opening.some(prefix => key.startsWith(prefix))
    ? 'opening'
    : roles.reinforcement.some(prefix => key.startsWith(prefix))
      ? 'reinforcement'
      : null;
}
export function docFragments(): { id: string; fragments: string[] }[] {
  return [
    ...Object.values(combatTargets()).map(target => ({ id: target!.id, fragments: target!.doc })),
    ...levelQaPackages()
      .flatMap(qa => qa.targets.docs)
      .sort((a, b) => a.order - b.order)
      .map(({ id, fragments }) => ({ id, fragments })),
    ...Object.values(globalTargets).map(target => ({ id: target.id, fragments: [...target.doc] })),
  ];
}
