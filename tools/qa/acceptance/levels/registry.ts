/** Registers one QA package per level and combines their observation fields without level-specific dispatch. */
import type { SimWorld } from '../../../../src/sim/root/SimWorld';
import type { RunnerLevel } from '../../../sim-runner/levels';
import type { PhaseReceipt } from '../../accept/census';
import { followerSampleMinimum } from '../../accept/census';
import { measureFollowerPaceGroup } from '../../accept/followerPace';
import type { LevelProbe } from './probe';
import { qa as qa1 } from './L1/qa';
import { qa as qa2 } from './L2/qa';
import { qa as qa3 } from './L3/qa';
import { qa as qa4 } from './L4/qa';
import { qa as qa5 } from './L5/qa';
import { qa as qa6 } from './L6/qa';
import { qa as qa7 } from './L7/qa';
import { qa as qa8 } from './L8/qa';
import { qa as qa9 } from './L9/qa';
import { qa as qa10 } from './L10/qa';
import { verifyPenFixtures } from './L8/probe';
import { verifyFixtures as verifyEscortFixtures } from './L7/probe';

const packages = [qa1, qa2, qa3, qa4, qa5, qa6, qa7, qa8, qa9, qa10] as const;
type Probe = ReturnType<(typeof packages)[number]['createProbe']>;
type Result<T, Key extends PropertyKey> = T extends Record<Key, (...args: never[]) => infer Value> ? Value : never;
type Intersection<T> = (T extends unknown ? (value: T) => void : never) extends (value: infer Value) => void ? Value : never;
type AcceptanceFields = Intersection<Result<Probe, 'acceptance'>>;
type CaptureFields = Intersection<Result<Probe, 'capture'>>;
type ThreatFields = Intersection<Result<Probe, 'threatReceipt'>>;
const registry = Object.fromEntries(packages.map(qa => [qa.id, qa])) as Record<RunnerLevel, (typeof packages)[number]>;
export const levelQa = (level: RunnerLevel) => registry[level];
export function fixtureActorId(level: RunnerLevel, world: SimWorld, index: number): number | undefined {
  const probe: LevelProbe = registry[level].createProbe();
  return probe.fixtureActorId?.(world, index);
}
export async function verifyLevelFixtures(): Promise<void> {
  for (const qa of packages) qa.wave.verifyFixtures?.();
  await verifyEscortFixtures();
  verifyPenFixtures();
}
/** Fresh probes for one observed run; only the observed level's probe is attached to the world. */
export function levelProbes(): Record<RunnerLevel, LevelProbe> {
  return Object.fromEntries(packages.map(qa => [qa.id, qa.createProbe()])) as Record<RunnerLevel, LevelProbe>;
}
const fixtureProbes = levelProbes();
export function healthBarTraits(entity: import('../../../../src/sim/world/types').EntitySnapshot) {
  return Object.values(fixtureProbes)
    .map(probe => probe.healthBarTraits?.(entity))
    .find(traits => traits !== undefined) ?? {};
}
export function setupHealthBarFixture(label: string, entity: import('../../../../src/sim/world/types').EntitySnapshot): void {
  for (const probe of Object.values(fixtureProbes)) probe.setupHealthBarFixture?.(label, entity);
}
export function healthBarCells(specimen: import('../../../../src/sim/world/types').EntitySnapshot) {
  return Object.values(fixtureProbes).flatMap(probe => probe.healthBarCells?.(specimen) ?? []);
}
export type LevelProbes = ReturnType<typeof levelProbes>;
export const levelRows = Object.fromEntries(packages.map(qa => [qa.id, qa.rows])) as Record<RunnerLevel, (typeof packages)[number]['rows']>;
export function acceptanceFields(probes: LevelProbes): AcceptanceFields {
  return Object.assign({}, ...Object.values(probes).map(probe => probe.acceptance?.() ?? {})) as AcceptanceFields;
}
export function captureFields(probes: LevelProbes, world: SimWorld): CaptureFields {
  return Object.assign({}, ...Object.values(probes).map(probe => probe.capture?.(world) ?? {})) as CaptureFields;
}
export function threatFields(probes: LevelProbes, level: RunnerLevel, world: SimWorld): Partial<ThreatFields> {
  return (probes[level].threatReceipt?.(world) ?? {}) as Partial<ThreatFields>;
}
export const followerPaceChecks = Object.fromEntries(
  packages.flatMap(qa => {
    const probe: LevelProbe = qa.createProbe();
    return probe.followerPace ? [[qa.id, probe.followerPace]] : [];
  }),
) as Partial<Record<RunnerLevel, NonNullable<LevelProbe['followerPace']>>>;
/** The moving native route must cover every reported follower, even when the
 * passive combat route keeps the courier still or loses the escort cohort. */
export function followerCoverageFlags(
  level: RunnerLevel,
  phases: readonly Pick<PhaseReceipt, 'key' | 'followerSpeeds' | 'followerMedian'>[],
  companionIds: readonly number[] = [],
): string[] {
  const check = followerPaceChecks[level];
  if (!check) return [];
  const row = phases.find(p => p.key === check.phase),
    flags: string[] = [];
  const pace = measureFollowerPaceGroup(row?.followerSpeeds ?? [], companionIds);
  for (const id of check.ids) {
    const follower = row?.followerSpeeds.find(f => f.id === id);
    if (!follower || follower.samples < followerSampleMinimum || !pace.groupMedian)
      flags.push(`${check.phase}:FOLLOWER_PACE_UNOBSERVED:${id}`);
    else if (pace.rows.find(measured => measured.id === id)?.pass === false) flags.push(`${check.phase}:SLOW_FOLLOWER:${id}`);
  }
  return flags;
}

/** All installed QA packages in campaign order. */
export const levelQaPackages = () => packages;

export const diagnosticPackages = () => packages.map(qa => qa.diagnostics);
