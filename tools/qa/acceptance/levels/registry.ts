/**
 * Level-probe registry of the sim observer: one probe per level (L1..L10), the extra receipt fields they contribute, and
 * the per-level follower pace checks the threat verdicts and reports read, and each level's acceptance rows.
 */
import type { SimWorld } from '../../../../src/sim/world/SimWorld';
import type { RunnerLevel } from '../../../sim-runner/levels';
import type { PhaseReceipt } from '../../accept/census';
import { followerSampleMinimum } from '../../accept/census';
import type { LevelProbe } from './probe';
import { L1Probe } from './L1';
import { L2Probe } from './L2';
import { L3Probe } from './L3';
import { L4Probe } from './L4';
import { L5Probe } from './L5';
import { L6Probe } from './L6';
import { L7Probe } from './L7';
import { L8Probe } from './L8';
import { L9Probe } from './L9';
import { L10Probe } from './L10';
import type { RowContext } from '../../accept/evaluate';
import { l1Rows } from './L1/rows';
import { l2Rows } from './L2/rows';
import { l3Rows } from './L3/rows';
import { l4Rows } from './L4/rows';
import { l5Rows } from './L5/rows';
import { l6Rows } from './L6/rows';
import { l7Rows } from './L7/rows';
import { l8Rows } from './L8/rows';
import { l9Rows } from './L9/rows';
import { l10Rows } from './L10/rows';

/** Fresh probes for one observed run; only the observed level's probe is attached to the world. */
export function levelProbes() {
  return {
    L1: new L1Probe(),
    L2: new L2Probe(),
    L3: new L3Probe(),
    L4: new L4Probe(),
    L5: new L5Probe(),
    L6: new L6Probe(),
    L7: new L7Probe(),
    L8: new L8Probe(),
    L9: new L9Probe(),
    L10: new L10Probe(),
  } satisfies Record<RunnerLevel, LevelProbe>;
}
export type LevelProbes = ReturnType<typeof levelProbes>;
/** Each level's acceptance rows (tools/qa/accept/evaluate.ts adds the shared rows, then the level's). */
export const levelRows: Record<RunnerLevel, (ctx: RowContext) => void> = {
  L1: l1Rows,
  L2: l2Rows,
  L3: l3Rows,
  L4: l4Rows,
  L5: l5Rows,
  L6: l6Rows,
  L7: l7Rows,
  L8: l8Rows,
  L9: l9Rows,
  L10: l10Rows,
};

/** Every level's acceptance fields (the observed level's measured, the others empty), so a receipt has one shape. */
export function acceptanceFields(probes: LevelProbes) {
  return {
    ...probes.L2.acceptance(),
    ...probes.L4.acceptance(),
    ...probes.L5.acceptance(),
    ...probes.L6.acceptance(),
    ...probes.L10.acceptance(),
  };
}
/** Level state captured at the start and end of the acceptance observation (null on other levels). */
export function captureFields(probes: LevelProbes, world: SimWorld) {
  return { ...probes.L7.capture(world), ...probes.L8.capture(world), ...probes.L9.capture(world), ...probes.L10.capture(world) };
}
/** The observed level's extra threat receipt fields. */
export function threatFields(probes: LevelProbes, level: RunnerLevel, world: SimWorld) {
  return { ...(level === 'L6' ? probes.L6.threatReceipt(world) : {}), ...(level === 'L3' ? probes.L3.threatReceipt(world) : {}) };
}

const probes = levelProbes();
export const followerPaceChecks: Partial<Record<RunnerLevel, { phase: string; ids: readonly number[] }>> = {
  L5: probes.L5.followerPace,
  L7: probes.L7.followerPace,
  L8: probes.L8.followerPace,
};
/** The moving native route must cover every reported follower, even when the
 * passive combat route keeps the courier still or loses the escort cohort. */
export function followerCoverageFlags(
  level: RunnerLevel,
  phases: readonly Pick<PhaseReceipt, 'key' | 'followerSpeeds' | 'followerMedian'>[],
): string[] {
  const check = followerPaceChecks[level];
  if (!check) return [];
  const row = phases.find(p => p.key === check.phase),
    flags: string[] = [];
  for (const id of check.ids) {
    const follower = row?.followerSpeeds.find(f => f.id === id);
    if (!follower || follower.samples < followerSampleMinimum || !row?.followerMedian)
      flags.push(`${check.phase}:FOLLOWER_PACE_UNOBSERVED:${id}`);
    else if (follower.median < 0.95 * row.followerMedian) flags.push(`${check.phase}:SLOW_FOLLOWER:${id}`);
  }
  return flags;
}
