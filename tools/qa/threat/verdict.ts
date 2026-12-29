import { collectMeanRows } from '../accept/tenRunRows';
/**
 * Threat verdicts per level: turns the stage results of tools/qa/threat/stageJobs.ts into one LevelReceipt per level
 * (skilled/passive flags, kiting, follower pace, L3/L4 censuses, focused criteria). Used by `qa:threat` and by
 * `qa:accept`, which feeds the same stage results to the acceptance evaluator.
 */
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { RunnerLevel, LevelReport } from '../../sim-runner/levels';
import type { ThreatObservation } from '../accept/observer';
import { followerWaitFlags } from '../accept/census';
import { followerCoverageFlags, followerPaceChecks } from '../acceptance/levels/registry';
import { threatSteps } from './phases';
import { focusedCriteria } from './criteria';
import { followerPaceVerdict, type FollowerPaceSeed, type FollowerPaceVerdict } from './followerPace';
import { stageId, type StageResult } from './stageJobs';
import type { KitingReceipt } from './kiting';
import { levelQa } from '../acceptance/levels/registry';
import { combatTarget, extraThreatWindowsFor, globalTargets, kitingTargets } from '../acceptance/targets';
import { evaluateRate } from '../accept/rateVerdict';

export interface LevelReceipt {
  level: RunnerLevel;
  quality: string;
  definitions: { id: string; text: string; type: string }[];
  run: LevelReport | null;
  observation: ThreatObservation | null;
  flags: string[];
  wallSeconds: number;
  nativeStateHash: string | null;
  passiveRun: LevelReport | null;
  passiveObservation: ThreatObservation | null;
  passiveFlags: string[];
  followerPace?: FollowerPaceVerdict;
  passiveFollowerPace?: FollowerPaceVerdict;
  followerPaceSeeds?: FollowerPaceSeed[];
  passiveFollowerPaceSeeds?: FollowerPaceSeed[];
  kiting: KitingReceipt | null;
  tenRunEvidence?: unknown;
}
export interface AuditReceipt {
  revision: string;
  mainRevision: string;
  sourceMatchesMain: boolean | null;
  seed: number;
  policy: string;
  tier: string;
  sourceHash?: string;
  observerHash?: string;
  workers: number;
  seconds: number;
  flags: string[];
  levels: LevelReceipt[];
  passivity?: { seconds: number; levels: number; matches: boolean };
}
/** One LevelReceipt per selected level from the stage results; writes `<out>/<level>.json`. */
export async function levelReceipts(
  stages: Map<string, StageResult>,
  selected: readonly RunnerLevel[],
  out: string,
): Promise<LevelReceipt[]> {
  const levels: LevelReceipt[] = [];
  const stage = (id: string) => {
    const result = stages.get(id);
    if (!result) throw new Error(`Missing threat stage ${id}`);
    return result;
  };
  for (const level of selected) {
    const policy = levelQa(level).native.verdict;
    const multiSeedPace = policy.multiSeedPace;
    const multiSeedRate = policy.meanRows.some(row => row.replaces.includes('real player/group windups per minute'));
    const levelStages = [...stages.values()].filter(row => row.job.level === level);
    const wallSeconds = (Math.max(...levelStages.map(row => row.endedAt)) - Math.min(...levelStages.map(row => row.startedAt))) / 1000;
    const skilledStage = stage(stageId(level, false));
    const skilled = policy.source(skilledStage);
    const run = skilled?.run ?? null,
      observation = skilled?.observation ?? null;
    const definitions = skilled?.definitions ?? [],
      quality = skilled?.quality ?? 'missing';
    const flags: string[] = [];
    if (skilledStage.error) flags.push(`AUDIT_ERROR:${skilledStage.error}`);
    if (!run?.completed) flags.push(`INCOMPLETE_NATIVE_POLICY:${run?.outcome ?? 'error'}`);
    if (!observation?.phases.length) flags.push('MISSING_PHASE_OBSERVATIONS');
    const expectedQuality = levelQa(level).native.stages.tenRunQuality ?? 'low';
    if (quality !== expectedQuality) flags.push(`WRONG_POPULATION_TIER:${quality}`);
    for (const id of Object.keys(threatSteps(level))) {
      if (!definitions.some(step => step.id === id)) flags.push(`THREAT_INVENTORY_DRIFT:${id}`);
      if (!observation?.phases.some(row => row.key === `step/${id}`)) flags.push(`UNOBSERVED_THREAT_STEP:${id}`);
    }
    for (const row of observation?.phases ?? [])
      flags.push(...row.flags.filter(flag => !multiSeedPace || !flag.startsWith('SLOW_FOLLOWER:')).map(flag => `${row.key}:${flag}`));
    const seedObservation = (n: number) => (n === 1 ? observation : (policy.source(stage(stageId(level, false, n)))?.observation ?? null));
    flags.push(...waveFlags(policy.waveFirstAttackSeeds, observation, seedObservation));
    const passiveStage = stage(stageId(level, true));
    const passiveRun = passiveStage.native?.run ?? null,
      passiveObservation = passiveStage.native?.observation ?? null;
    const passiveFlags: string[] = passiveStage.error ? [`AUDIT_ERROR:${passiveStage.error}`] : [];
    const extras = policy.early(stage, observation, passiveFlags);
    if (policy.passiveCompletion && !passiveRun?.completed) passiveFlags.push(`INCOMPLETE_NATIVE_POLICY:${passiveRun?.outcome ?? 'error'}`);
    const kiting = pooledKiting(skilled?.kiting ?? null, policy.kitingSeeds, seed => policy.source(stage(stageId(level, false, seed)))?.kiting);
    if (!kiting) passiveFlags.push('MISSING_KITING_POLICY_RECEIPT');
    else if (kiting.kitingSeconds === 0 && policy.kitingOnFoot) passiveFlags.push('MISSING_KITING_ON_FOOT_SAMPLE');
    else if (kiting.kitingSeconds > 0 && kiting.attacksPerMinute < kitingTargets.attacksPerMinute)
      passiveFlags.push(`KITING_BELOW_ATTACKS_PER_MINUTE_${kitingTargets.attacksPerMinute}:${kiting.attacksPerMinute.toFixed(2)}`);
    if (kiting && kiting.kitingSeconds > 0 && (kiting.hitsPerMinute ?? 0) < kitingTargets.landedHitsPerMinute)
      passiveFlags.push(`KITING_LANDED_HITS_BELOW_${kitingTargets.landedHitsPerMinute}:${(kiting.hitsPerMinute ?? 0).toFixed(2)}`);
    if (
      kiting?.style === 'circles' &&
      kiting.kitingSeconds > 0 &&
      (kiting.diagnostics?.movingSeconds ?? 0) / Math.max(1 / 60, kiting.kitingSeconds - (kiting.diagnostics?.immobilizedSeconds ?? 0)) <
        kitingTargets.circlesMovingShare
    )
      passiveFlags.push('CIRCLES_MOVING_COVERAGE_BELOW_95_PERCENT');
    // The acceptance hard rule applies to competent combat as well as passive
    // threat potential. Interrupted windups and group grabs are real attempts.
    for (const row of observation?.phases ?? [])
      if (row.threat && row.attacks + row.groupAttacks === 0 && !policy.zeroAttackExempt(row.key))
        passiveFlags.push(`${row.key}:SKILLED_ZERO_ATTACK_WINDUPS`);
    // L10-11 explicitly measures a stationary ground policy. The skilled route
    // uses the protected minigun platform and must survive/complete instead.
    const skilledFloors = policy.skilledFloor;
    if (skilledFloors) {
      const row = observation?.phases.find(p => p.key === skilledFloors.key);
      if (!multiSeedRate && (!row || row.attacksPerMinute + row.groupAttacksPerMinute < skilledFloors.rate))
        passiveFlags.push(`${skilledFloors.key}:SKILLED_BELOW_ATTACKS_PER_MINUTE_${skilledFloors.rate}`);
    }
    policy.skilled(observation, run, passiveFlags, seedObservation);
    const means = collectMeanRows(policy.meanRows, levelStages.flatMap(result => result.acceptance ? [result.acceptance] : []));
    const tenRun = { evidence: means.length ? means : undefined, flags: means.flatMap(row => row.pass === true ? [] : [`${row.id}:${row.clause}:${row.pass === false ? 'FAIL' : 'NOT_CHECKED'}`]) };
    passiveFlags.push(...tenRun.flags);
    if (!passiveRun && !passiveObservation) passiveFlags.push('INCOMPLETE_PASSIVE_POLICY:error');
    if (!passiveObservation?.phases.length) passiveFlags.push('MISSING_PASSIVE_OBSERVATIONS');
    for (const id of Object.keys(threatSteps(level)))
      if (!passiveObservation?.phases.some(row => row.key === `step/${id}`)) passiveFlags.push(`UNOBSERVED_PASSIVE_CRITERION_STEP:${id}`);
    for (const row of passiveObservation?.phases ?? [])
      passiveFlags.push(
        ...row.flags
          .filter(flag => flag !== 'ZERO_ATTACKS' && (!multiSeedPace || !flag.startsWith('SLOW_FOLLOWER:')))
          .map(flag => `${row.key}:${flag}`),
      );
    const floors = new Map<string, { attacks: number; reachability?: number; includeGroup: boolean; firstAttack?: number }>();
    const combatRow = combatTarget(level);
    if (combatRow)
      floors.set(combatRow.window, {
        attacks: combatRow.perMinute,
        reachability: combatRow.reachPercent,
        includeGroup: combatRow.includeGroup,
        firstAttack: combatRow.passiveClock === 'window' ? combatRow.firstAttackSeconds : undefined,
      });
    for (const extra of extraThreatWindowsFor(level) ?? [])
      floors.set(extra.window, { attacks: extra.perMinute, includeGroup: extra.includeGroup });
    for (const row of passiveObservation?.phases ?? []) {
      const step = row.key.startsWith('step/') ? row.key.slice(5) : row.key.startsWith('phase/') ? row.key.slice(6) : '';
      const floor = floors.get(row.key);
      if (!floor) continue;
      const complete = policy.completedWindows && passiveRun?.objectiveTimeline.some(objective => objective.id === step);
      if (
        (row.seconds >= 20 || complete) &&
        evaluateRate(row.attacksPerMinute + (floor.includeGroup ? row.groupAttacksPerMinute : 0), floor.attacks).pass === false
      )
        passiveFlags.push(`${row.key}:BELOW_ATTACKS_PER_MINUTE_${floor.attacks}`);
      if (
        floor.firstAttack !== undefined &&
        (row.seconds >= floor.firstAttack || complete) &&
        (row.firstAttackSeconds === null || row.firstAttackSeconds > floor.firstAttack)
      )
        passiveFlags.push(`${row.key}:FIRST_ATTACK_OVER_${floor.firstAttack}_SECONDS`);
      // Reachable % = minimum bounded-path share (path ≤ 2.5× direct within 30 m), the doc's definition and the
      // evaluator's measurement (orchestrator decision 2026-12-01; replaced the last-snapshot share).
      if (floor.reachability !== undefined && row.boundedPaths?.samples && row.boundedPaths.minimumPercent < floor.reachability)
        passiveFlags.push(`${row.key}:BELOW_REACHABILITY_PERCENT_${floor.reachability}`);
    }
    const passiveSeed = (n: number) => (n === 1 ? passiveObservation : (stages.get(stageId(level, true, n))?.native?.observation ?? null));
    passiveFlags.push(...waveFlags(policy.waveFirstAttackSeeds, passiveObservation, passiveSeed));
    if (!multiSeedPace) passiveFlags.push(...followerCoverageFlags(level, observation?.phases ?? [], observation?.companionIds ?? []));
    if (followerPaceChecks[level]) passiveFlags.push(...followerWaitFlags(observation?.followerWait));
    const receipt: LevelReceipt = {
      level,
      quality,
      definitions,
      run,
      observation,
      flags,
      passiveRun,
      passiveObservation,
      passiveFlags,
      ...extras,
      kiting,
      wallSeconds,
      nativeStateHash: skilled?.nativeStateHash ?? null,
      tenRunEvidence: tenRun.evidence,
    };
    policy.enrich(receipt, stage);
    if (multiSeedPace && !policy.meanRows.some(row => row.perFollower)) {
      const extraSeeds = (passive: boolean): FollowerPaceSeed[] =>
        [2, 3].map(seed => {
          const result = stage(stageId(level, passive, seed)), source = result.acceptance?.threat ?? result.native?.observation;
          return result.follower ?? (source ? {
            seed, valid: !!result.acceptance?.run?.completed || !!result.native?.run?.completed,
            companions: source.companionIds, phases: source.phases,
            outcome: result.acceptance?.run?.outcome ?? result.native?.run?.outcome,
            nativeStateHash: result.acceptance?.nativeStateHash ?? result.native?.nativeStateHash ?? undefined,
          } : { seed, valid: false, companions: [], phases: [], error: result.error ?? 'Missing seed result' });
        });
      receipt.followerPaceSeeds = [
        {
          seed: 1,
          outcome: run?.outcome,
          nativeStateHash: skilled?.nativeStateHash ?? undefined,
          valid: !!run?.completed,
          companions: observation?.companionIds ?? [],
          phases: observation?.phases ?? [],
        },
        ...extraSeeds(false),
      ];
      receipt.passiveFollowerPaceSeeds = [
        {
          seed: 1,
          outcome: passiveRun?.outcome,
          valid: !!passiveRun && (passiveRun.completed || passiveRun.outcome === 'tick-budget'),
          companions: passiveObservation?.companionIds ?? [],
          phases: passiveObservation?.phases ?? [],
        },
        ...extraSeeds(true),
      ];
      receipt.followerPace = followerPaceVerdict(receipt.followerPaceSeeds, { required: followerPaceChecks[level], humanGroup: true });
      receipt.passiveFollowerPace = followerPaceVerdict(receipt.passiveFollowerPaceSeeds, { humanGroup: true });
      flags.push(...receipt.followerPace.flags);
      passiveFlags.push(...receipt.followerPace.flags, ...receipt.passiveFollowerPace.flags);
      console.log(
        `[qa:threat] ${level} follower pace over seeds 1–3: skilled ${receipt.followerPace.flags.length}, passive ${receipt.passiveFollowerPace.flags.length} flags`,
      );
    }
    for (const row of focusedCriteria([receipt])) if (row.verdict === 'FAIL') passiveFlags.push(`criterion/${row.id}:FAIL`);
    levels.push(receipt);
    console.log(
      `[qa:threat] ${level}: skilled ${run?.outcome ?? 'error'}, passive ${passiveRun?.outcome ?? 'error'}, ${passiveFlags.length} passive flags (${receipt.wallSeconds.toFixed(1)}s)`,
    );
    await writeFile(join(out, `${level}.json`), JSON.stringify(receipt, null, 2) + '\n');
  }
  return levels;
}

/** Seeds 1..n of the skilled route pooled into one kiting receipt (rates over the summed sample time); n = 1 keeps seed 1. */
function pooledKiting(first: KitingReceipt | null, seeds: number, of: (seed: number) => KitingReceipt | undefined): KitingReceipt | null {
  if (!first || seeds <= 1) return first;
  const bySeed = [first, ...Array.from({ length: seeds - 1 }, (_, i) => of(i + 2))].map((r, i) => ({ seed: i + 1, r }));
  const rows = bySeed.flatMap(({ r }) => (r ? [r] : []));
  const sum = (pick: (r: KitingReceipt) => number) => rows.reduce((total, r) => total + pick(r), 0);
  const samples = sum(r => r.samples),
    seconds = samples / 60;
  return {
    ...first,
    kitingSeconds: seconds,
    attacks: sum(r => r.attacks),
    hits: sum(r => r.hits ?? 0),
    stationaryHits: sum(r => r.stationaryHits ?? 0),
    samples,
    attacksPerMinute: seconds > 0 ? (sum(r => r.attacks) * 60) / seconds : 0,
    hitsPerMinute: seconds > 0 ? (sum(r => r.hits ?? 0) * 60) / seconds : 0,
    seeds: bySeed.flatMap(({ seed, r }) => (r ? [{ seed, kitingSeconds: r.kitingSeconds, attacks: r.attacks, hits: r.hits ?? 0 }] : [])),
  };
}

/** Announced-wave flags of one route; waves the level pools (`waveFirstAttackSeeds`) judge the G-22 first attack as the mean of
 * the measured seeds 1..n instead of seed 1 alone (other wave flags stay per run). */
function waveFlags(
  pooled: { seeds: number; waves: readonly string[] } | null,
  observation: ThreatObservation | null,
  seed: (n: number) => ThreatObservation | null,
): string[] {
  const out: string[] = [];
  for (const wave of observation?.waves ?? []) {
    const pool = pooled?.waves.includes(wave.key) ? pooled : null;
    out.push(...wave.flags.filter(flag => !pool || flag !== 'WAVE_FIRST_ATTACK_OVER_20_SECONDS').map(flag => `wave/${wave.key}:${flag}`));
    if (!pool) continue;
    const firsts = Array.from({ length: pool.seeds }, (_, i) => seed(i + 1)?.waves.find(w => w.key === wave.key)?.firstAttackSeconds ?? null),
      measured = firsts.filter((s): s is number => s !== null);
    if (measured.length && measured.reduce((a, b) => a + b, 0) / measured.length > globalTargets.cohort.firstAttackSeconds)
      out.push(`wave/${wave.key}:WAVE_FIRST_ATTACK_OVER_20_SECONDS`);
  }
  return out;
}
