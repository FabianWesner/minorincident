import { execFileSync } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { runnerLevels, type RunnerLevel, type LevelReport } from '../sim-runner/levels';
import { ThreatObserver, followerCoverageFlags, followerPaceChecks, followerWaitFlags } from './threat/observer';
import { threatSteps } from './threat/phases';
import { proveThreatAudit, provePassiveFrom } from './threat/proof';
import { renderReport } from './threat/report';
import { L4HoldCensus } from './threat/l4-hold';
import { focusedCriteria } from './threat/criteria';
import { armyLineVerdict, type ArmyLineVerdict } from './threat/l3ArmyLine';
import { followerPaceVerdict, type FollowerPaceSeed, type FollowerPaceVerdict } from './threat/followerPace';
import { runStages, stageId, type StageResult } from './threat/stageJobs';
import { readFile } from 'node:fs/promises';
import type { L3SurvivalSeed } from './threat/l3SurvivalSeeds';
import type { KitingReceipt } from './threat/kiting';
import { provenance } from './accept/probe';
import { l6Entries } from '../../src/data/l6';
import { combatTargets, extraThreatWindows, kitingTargets, skilledTargets } from './acceptance/targets';

export interface LevelReceipt {
  level: RunnerLevel;
  quality: string;
  definitions: ThreatObserver['definitions'];
  run: LevelReport | null;
  observation: ReturnType<ThreatObserver['finish']> | null;
  flags: string[];
  wallSeconds: number;
  nativeStateHash: string | null;
  passiveRun: LevelReport | null;
  passiveObservation: ReturnType<ThreatObserver['finish']> | null;
  passiveFlags: string[];
  l6EarlyClose?: { run: LevelReport | null; observation: ReturnType<ThreatObserver['finish']> | null };
  highHold?: ReturnType<L4HoldCensus['finish']>;
  lowHold?: ReturnType<L4HoldCensus['finish']>;
  highStationary?: ReturnType<L4HoldCensus['finish']>;
  lowStationary?: ReturnType<L4HoldCensus['finish']>;
  /** L3-06 army line over seeds 1–3 (tools/qa/threat/l3ArmyLine.ts). */
  l3Army?: ArmyLineVerdict;
  l3SurvivalSeeds?: L3SurvivalSeed[];
  followerPace?: FollowerPaceVerdict;
  passiveFollowerPace?: FollowerPaceVerdict;
  followerPaceSeeds?: FollowerPaceSeed[];
  passiveFollowerPaceSeeds?: FollowerPaceSeed[];
  kiting: KitingReceipt | null;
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
const { values } = parseArgs({
  options: {
    maxWorkers: { type: 'string', default: '4' },
    levels: { type: 'string' },
    out: { type: 'string', default: 'test-results/qa-threat' },
    report: { type: 'string' },
    proof: { type: 'boolean' },
    'passive-from': { type: 'string' },
    /** `i/n`: run only shard i (1-based) of n; writes shard-i.json instead of receipts. */
    shard: { type: 'string' },
    /** Comma-separated shard output directories whose stage results replace running the simulation. */
    merge: { type: 'string' },
  },
});
const maxWorkers = Number(values.maxWorkers);
if (!Number.isInteger(maxWorkers) || maxWorkers < 1 || maxWorkers > 4) throw new Error('--maxWorkers must be 1–4');
if (values.proof) {
  await proveThreatAudit();
  process.exit(0);
}
if (values['passive-from']) {
  await provePassiveFrom(values['passive-from'], values.out!, values.report);
  process.exit(0);
}
const selected = values.levels ? (values.levels.split(',') as RunnerLevel[]) : [...runnerLevels];
if (selected.some(level => !runnerLevels.includes(level)) || new Set(selected).size !== selected.length)
  throw new Error('--levels must be comma-separated unique L1–L10 IDs');
const git = (...args: string[]): string | null => {
  try {
    return execFileSync('git', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  } catch {
    return null;
  } // run.sh uses a commit-less manifest repo; its caller supplies provenance.
};
const revision = process.env.QA_THREAT_REVISION ?? git('rev-parse', 'HEAD') ?? 'manifest-only';
const mainRevision = process.env.QA_THREAT_MAIN_REVISION ?? git('rev-parse', 'refs/heads/main') ?? 'not-supplied';
const sourceMatchesMain =
  process.env.QA_THREAT_SOURCE_MATCHES_MAIN !== undefined
    ? process.env.QA_THREAT_SOURCE_MATCHES_MAIN === 'true'
    : mainRevision === 'not-supplied'
      ? null
      : git('diff', mainRevision, '--', 'src', 'public') === '' &&
        git('ls-files', '--others', '--exclude-standard', '--', 'src', 'public') === '';
const started = performance.now(),
  levels: LevelReceipt[] = [];
await mkdir(values.out!, { recursive: true });
const shardMatch = values.shard?.match(/^([1-9]\d*)\/([1-9]\d*)$/);
if (values.shard && (!shardMatch || Number(shardMatch[1]) > Number(shardMatch[2]))) throw new Error('--shard must be i/n with 1 <= i <= n');
if (shardMatch && values.merge) throw new Error('--shard and --merge are exclusive');
let stages: Map<string, StageResult>,
  shardWall = 0;
if (values.merge) {
  stages = new Map();
  for (const dir of values.merge.split(',')) {
    const part = JSON.parse(await readFile(join(dir, 'shard.json'), 'utf8')) as { seconds: number; results: StageResult[] };
    shardWall = Math.max(shardWall, part.seconds);
    for (const row of part.results) {
      if (stages.has(row.job.id)) throw new Error(`Stage ${row.job.id} appears in two shards`);
      stages.set(row.job.id, row);
    }
  }
} else
  stages = await runStages(
    selected,
    maxWorkers,
    shardMatch ? { index: Number(shardMatch[1]) - 1, count: Number(shardMatch[2]) } : undefined,
  );
if (shardMatch) {
  const seconds = (performance.now() - started) / 1000;
  await writeFile(join(values.out!, 'shard.json'), JSON.stringify({ seconds, results: [...stages.values()] }) + '\n');
  console.log(`[qa:threat] shard ${values.shard}: ${stages.size} stages in ${seconds.toFixed(1)}s`);
  process.exit([...stages.values()].some(row => row.error) ? 1 : 0);
}
await writeFile(
  join(values.out!, 'stages.json'),
  JSON.stringify(
    [...stages.values()].map(({ job, seconds, startedAt, endedAt, error, split }) => ({
      ...job,
      seconds,
      startedAt,
      endedAt,
      ...(split ? { split } : {}),
      ...(error ? { error } : {}),
    })),
    null,
    2,
  ) + '\n',
);
const stage = (id: string) => {
  const result = stages.get(id);
  if (!result) throw new Error(`Missing threat stage ${id}`);
  return result;
};
for (const level of selected) {
  const multiSeedPace = level === 'L5' || level === 'L7';
  const levelStages = [...stages.values()].filter(row => row.job.level === level);
  const wallSeconds = (Math.max(...levelStages.map(row => row.endedAt)) - Math.min(...levelStages.map(row => row.startedAt))) / 1000;
  const skilledStage = stage(stageId(level, false));
  const skilled = skilledStage.l3 ?? skilledStage.native;
  const run = skilled?.run ?? null,
    observation = skilled?.observation ?? null;
  const definitions = skilled?.definitions ?? [],
    quality = skilled?.quality ?? 'missing';
  const flags: string[] = [];
  if (skilledStage.error) flags.push(`AUDIT_ERROR:${skilledStage.error}`);
  if (!run?.completed) flags.push(`INCOMPLETE_NATIVE_POLICY:${run?.outcome ?? 'error'}`);
  if (!observation?.phases.length) flags.push('MISSING_PHASE_OBSERVATIONS');
  if (quality !== 'low') flags.push(`WRONG_POPULATION_TIER:${quality}`);
  for (const id of Object.keys(threatSteps[level])) {
    if (!definitions.some(step => step.id === id)) flags.push(`THREAT_INVENTORY_DRIFT:${id}`);
    if (!observation?.phases.some(row => row.key === `step/${id}`)) flags.push(`UNOBSERVED_THREAT_STEP:${id}`);
  }
  for (const row of observation?.phases ?? [])
    flags.push(...row.flags.filter(flag => !multiSeedPace || !flag.startsWith('SLOW_FOLLOWER:')).map(flag => `${row.key}:${flag}`));
  for (const wave of observation?.waves ?? []) flags.push(...wave.flags.map(flag => `wave/${wave.key}:${flag}`));
  const passiveStage = stage(stageId(level, true));
  const passiveRun = passiveStage.native?.run ?? null,
    passiveObservation = passiveStage.native?.observation ?? null;
  const earlyStage = level === 'L6' ? stage('L6/early-close/1') : undefined;
  const l6EarlyClose = earlyStage
    ? { run: earlyStage.native?.run ?? null, observation: earlyStage.native?.observation ?? null }
    : undefined;
  const passiveFlags: string[] = passiveStage.error ? [`AUDIT_ERROR:${passiveStage.error}`] : [];
  if (level === 'L6' && (earlyStage?.error || !l6EarlyClose?.run?.completed))
    passiveFlags.push(`L6_EARLY_CLOSE_INCOMPLETE:${earlyStage?.error ?? l6EarlyClose?.run?.outcome ?? 'missing'}`);
  if (level === 'L6') {
    const admissionFlags = (source: ReturnType<ThreatObserver['finish']> | null, label: string): string[] => {
      const trace = source?.l6Admissions;
      if (!trace) return [`${label}:MISSING_L6_ADMISSION_TRACE`];
      const allowed = new Set(l6Entries.map(entry => entry.door)),
        out: string[] = [];
      for (const spawn of trace.spawns) {
        if (spawn.wave <= 2) {
          if (spawn.door === 0 || spawn.door === 1) continue; // authored shelter breach
          out.push(`${label}:ILLEGAL_L6_BREACH_DOOR_${spawn.door}_WAVE_${spawn.wave}`);
          continue;
        }
        if (!allowed.has(spawn.door)) out.push(`${label}:ILLEGAL_L6_ENTRY_DOOR_${spawn.door}_WAVE_${spawn.wave}`);
        const hatch = trace.hatches.find(entry => entry.door === spawn.door);
        if (hatch?.closedAt && spawn.tick >= hatch.closedAt && (!hatch.brokenAt || spawn.tick < hatch.brokenAt))
          out.push(`${label}:SPAWN_THROUGH_CLOSED_L6_HATCH_${spawn.door}`);
      }
      return out;
    };
    passiveFlags.push(...admissionFlags(observation, 'skilled'));
    passiveFlags.push(...admissionFlags(l6EarlyClose?.observation ?? null, 'early-close'));
    for (const row of l6EarlyClose?.observation?.phases ?? [])
      passiveFlags.push(...row.flags.map(flag => `early-close/${row.key}:${flag}`));
    for (const wave of l6EarlyClose?.observation?.waves ?? [])
      passiveFlags.push(...wave.flags.map(flag => `early-close/wave/${wave.key}:${flag}`));
  }
  // L9 has no bounded passive observation window: both its skilled and passive
  // driving routes must reach the evacuation. Other passive policies may end
  // at their documented observation cap with a tick-budget outcome.
  if (level === 'L9' && !passiveRun?.completed) passiveFlags.push(`INCOMPLETE_NATIVE_POLICY:${passiveRun?.outcome ?? 'error'}`);
  const kiting = skilled?.kiting ?? null;
  if (!kiting) passiveFlags.push('MISSING_KITING_POLICY_RECEIPT');
  else if (kiting.kitingSeconds === 0 && level !== 'L9') passiveFlags.push('MISSING_KITING_ON_FOOT_SAMPLE');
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
    if (row.threat && row.attacks + row.groupAttacks === 0 && !(level === 'L10' && row.key === 'step/hold'))
      passiveFlags.push(`${row.key}:SKILLED_ZERO_ATTACK_WINDUPS`);
  // L10-11 explicitly measures a stationary ground policy. The skilled route
  // uses the protected minigun platform and must survive/complete instead.
  const skilledFloors =
    level === 'L2'
      ? { key: skilledTargets.l2Bridge.window, rate: skilledTargets.l2Bridge.perMinute.min }
      : level === 'L5'
        ? { key: skilledTargets.l5Look.window, rate: skilledTargets.l5Look.perMinute }
        : null;
  if (skilledFloors) {
    const row = observation?.phases.find(p => p.key === skilledFloors.key);
    if (!row || row.attacksPerMinute + row.groupAttacksPerMinute < skilledFloors.rate)
      passiveFlags.push(`${skilledFloors.key}:SKILLED_BELOW_ATTACKS_PER_MINUTE_${skilledFloors.rate}`);
  }
  if (level === 'L6') {
    const target = skilledTargets.l6Retreat,
      retreat = observation?.phases.find(row => row.key === target.window);
    // PO 2026-11-26 "Ship easier L6": the 50 % L6 retreat is gated at first player attack <= 75 s and >= 1.5/min (11/min stays the reported target).
    if (!retreat || retreat.firstAttackSeconds === null || retreat.firstAttackSeconds > target.firstAttackSeconds)
      passiveFlags.push('step/retreat:SKILLED_FIRST_PLAYER_ATTACK_OVER_75_SECONDS');
    if (!retreat || retreat.attacksPerMinute < target.playerPerMinute)
      passiveFlags.push('step/retreat:SKILLED_PLAYER_ATTACKS_PER_MINUTE_BELOW_1_5');
    if (!retreat || retreat.groupAttacksPerMinute < target.followerPerMinute)
      passiveFlags.push('step/retreat:SKILLED_FOLLOWER_ATTACKS_PER_MINUTE_BELOW_5');
    if ((run?.damageTaken ?? 0) < target.damageHp) passiveFlags.push('SKILLED_DAMAGE_BELOW_30_HP');
  }
  if (!passiveRun && !passiveObservation) passiveFlags.push('INCOMPLETE_PASSIVE_POLICY:error');
  if (!passiveObservation?.phases.length) passiveFlags.push('MISSING_PASSIVE_OBSERVATIONS');
  for (const id of Object.keys(threatSteps[level]))
    if (!passiveObservation?.phases.some(row => row.key === `step/${id}`)) passiveFlags.push(`UNOBSERVED_PASSIVE_CRITERION_STEP:${id}`);
  for (const row of passiveObservation?.phases ?? [])
    passiveFlags.push(
      ...row.flags
        .filter(flag => flag !== 'ZERO_ATTACKS' && (!multiSeedPace || !flag.startsWith('SLOW_FOLLOWER:')))
        .map(flag => `${row.key}:${flag}`),
    );
  const floors = new Map<string, { attacks: number; reachability?: number; includeGroup: boolean; firstAttack?: number }>();
  const combatRow = combatTargets[level];
  if (combatRow)
    floors.set(combatRow.window, {
      attacks: combatRow.perMinute,
      reachability: combatRow.reachPercent,
      includeGroup: combatRow.includeGroup,
      firstAttack: combatRow.passiveClock === 'window' ? combatRow.firstAttackSeconds : undefined,
    });
  for (const extra of extraThreatWindows[level] ?? [])
    floors.set(extra.window, { attacks: extra.perMinute, includeGroup: extra.includeGroup });
  for (const row of passiveObservation?.phases ?? []) {
    const step = row.key.startsWith('step/') ? row.key.slice(5) : row.key.startsWith('phase/') ? row.key.slice(6) : '';
    const floor = floors.get(row.key);
    if (!floor) continue;
    const complete = (level === 'L3' || level === 'L4') && passiveRun?.objectiveTimeline.some(objective => objective.id === step);
    if ((row.seconds >= 20 || complete) && row.attacksPerMinute + (floor.includeGroup ? row.groupAttacksPerMinute : 0) < floor.attacks)
      passiveFlags.push(`${row.key}:BELOW_ATTACKS_PER_MINUTE_${floor.attacks}`);
    if (
      floor.firstAttack !== undefined &&
      (row.seconds >= floor.firstAttack || complete) &&
      (row.firstAttackSeconds === null || row.firstAttackSeconds > floor.firstAttack)
    )
      passiveFlags.push(`${row.key}:FIRST_ATTACK_OVER_${floor.firstAttack}_SECONDS`);
    if (
      floor.reachability !== undefined &&
      row.last &&
      row.last.alive > 0 &&
      (row.last.reachable * 100) / row.last.alive < floor.reachability
    )
      passiveFlags.push(`${row.key}:BELOW_REACHABILITY_PERCENT_${floor.reachability}`);
  }
  for (const wave of passiveObservation?.waves ?? []) passiveFlags.push(...wave.flags.map(flag => `wave/${wave.key}:${flag}`));
  if (!multiSeedPace) passiveFlags.push(...followerCoverageFlags(level, observation?.phases ?? []));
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
    ...(l6EarlyClose ? { l6EarlyClose } : {}),
    kiting,
    wallSeconds,
    nativeStateHash: skilled?.nativeStateHash ?? null,
  };
  if (level === 'L4') {
    const hold = stage('L4/high-hold');
    if (hold.error || !hold.highHold) throw new Error(`Missing L4 high hold: ${hold.error ?? 'no census'}`);
    receipt.highHold = hold.highHold;
    console.log(`[qa:threat] L4 high hold: ${JSON.stringify(receipt.highHold)}`);
    const lowHold = stage('L4/low-hold');
    if (lowHold.error || !lowHold.lowHold) throw new Error(`Missing L4 low hold: ${lowHold.error ?? 'no census'}`);
    receipt.lowHold = lowHold.lowHold;
    console.log(`[qa:threat] L4 low hold: ${JSON.stringify(receipt.lowHold)}`);
    const highStationary = stage('L4/high-stationary');
    if (highStationary.error || !highStationary.highStationary)
      throw new Error(`Missing L4 high stationary census: ${highStationary.error ?? 'no census'}`);
    receipt.highStationary = highStationary.highStationary;
    console.log(`[qa:threat] L4 high stationary: ${JSON.stringify(receipt.highStationary)}`);
    const lowStationary = stage('L4/low-stationary');
    if (lowStationary.error || !lowStationary.lowStationary)
      throw new Error(`Missing L4 low stationary census: ${lowStationary.error ?? 'no census'}`);
    receipt.lowStationary = lowStationary.lowStationary;
    console.log(`[qa:threat] L4 low stationary: ${JSON.stringify(receipt.lowStationary)}`);
  }
  if (level === 'L3') {
    receipt.l3Army = armyLineVerdict(
      [1, 2, 3].map(seed => stage(stageId(level, false, seed)).l3?.army ?? { seed, valid: false, army: null, attacksPerMinute: null }),
    );
    receipt.l3SurvivalSeeds = [1, 2, 3].map(
      seed =>
        stage(stageId(level, false, seed)).l3?.survival ?? {
          seed,
          valid: false,
          s1: null,
          density: { near30: [], maxConcurrent: 0, cap: 0 },
        },
    );
    console.log(`[qa:threat] L3 army line over seeds 1–3: ${JSON.stringify(receipt.l3Army)}`);
  }
  if (multiSeedPace) {
    const extraSeeds = (passive: boolean): FollowerPaceSeed[] =>
      [2, 3].map(seed => {
        const result = stage(stageId(level, passive, seed));
        return result.follower ?? { seed, valid: false, companions: [], phases: [], error: result.error ?? 'Missing seed result' };
      });
    receipt.followerPaceSeeds = [
      {
        seed: 1,
        outcome: run?.outcome,
        nativeStateHash: skilled?.nativeStateHash ?? undefined,
        valid: !!run?.completed,
        companions: [],
        phases: observation?.phases ?? [],
      },
      ...extraSeeds(false),
    ];
    receipt.passiveFollowerPaceSeeds = [
      {
        seed: 1,
        outcome: passiveRun?.outcome,
        valid: !!passiveRun && (passiveRun.completed || passiveRun.outcome === 'tick-budget'),
        companions: [],
        phases: passiveObservation?.phases ?? [],
      },
      ...extraSeeds(true),
    ];
    receipt.followerPace = followerPaceVerdict(receipt.followerPaceSeeds, { required: followerPaceChecks[level] });
    receipt.passiveFollowerPace = followerPaceVerdict(receipt.passiveFollowerPaceSeeds);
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
  await writeFile(join(values.out!, `${level}.json`), JSON.stringify(receipt, null, 2) + '\n');
}
const seconds = values.merge ? shardWall : (performance.now() - started) / 1000;
const flags = levels.flatMap(level => level.passiveFlags.map(flag => `${level.level}/${flag}`));
if (values.report && sourceMatchesMain !== true) flags.push('BASELINE_MAIN_SOURCE_NOT_VERIFIED');
const receipt: AuditReceipt = {
  ...provenance(revision),
  mainRevision,
  sourceMatchesMain,
  seed: 1,
  policy: 'kiting + passive',
  tier: 'low',
  workers: maxWorkers,
  seconds,
  flags,
  levels,
};
await writeFile(join(values.out!, 'audit.json'), JSON.stringify(receipt, null, 2) + '\n');
const reportPath = values.report ?? join(values.out!, 'README.md');
await mkdir(dirname(reportPath), { recursive: true });
await writeFile(reportPath, renderReport(receipt, !!values.report));
if (values.report) await writeFile(join(dirname(reportPath), 'baseline.json'), JSON.stringify(receipt, null, 2) + '\n');
console.log(`[qa:threat] ${seconds.toFixed(1)}s; ${flags.length} fail flags; ${reportPath}`);
process.exitCode = flags.length ? 1 : 0;
