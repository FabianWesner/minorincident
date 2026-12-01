import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { LevelRunStopped, runLevel, type LevelReport, type RunnerLevel } from '../../sim-runner/levels';
import { newCampaign, preset, type ProgressionPreset } from '../../../src/sim/progression/Campaign';
import { stateHash } from '../../../src/sim/world/stateHash';
import { ThreatObserver } from './observer';
import { L4HoldCensus } from './l4-hold';
import { l3SharedSeeds, type L3SharedSeed } from './l3SharedSeeds';
import { runSeed } from './followerPaceSeeds';
import type { FollowerPaceSeed } from './followerPace';
import { installKitingPolicy, finishKitingReceipt, type KitingReceipt, type KitingStyle } from './kiting';
import { probeRun, provenance, type NativeReceipt } from '../accept/probe';
import { AcceptanceObserver, type AcceptanceObservation } from '../accept/observer';
import type { SimWorld } from '../../../src/sim/world/SimWorld';

export interface StageJob {
  id: string;
  level: RunnerLevel;
  kind: 'native' | 'follower' | 'l3' | 'high-hold' | 'low-hold' | 'high-stationary' | 'low-stationary' | 'early-close';
  seed: number;
  passive: boolean;
}
export interface NativeStage {
  run: LevelReport | null;
  observation: ReturnType<ThreatObserver['finish']> | null;
  definitions: ThreatObserver['definitions'];
  quality: string;
  nativeStateHash: string | null;
  kiting?: KitingReceipt;
}
export interface StageResult {
  job: StageJob;
  seconds: number;
  startedAt: number;
  endedAt: number;
  error?: string;
  /** Diagnostic split of `seconds`, kept out of the receipts. */
  split?: { skilledSeconds?: number; kitingSeconds?: number; observerSeconds?: number; simSeconds?: number };
  native?: NativeStage;
  l3?: L3SharedSeed;
  follower?: FollowerPaceSeed;
  highHold?: ReturnType<L4HoldCensus['finish']>;
  lowHold?: ReturnType<L4HoldCensus['finish']>;
  highStationary?: ReturnType<L4HoldCensus['finish']>;
  lowStationary?: ReturnType<L4HoldCensus['finish']>;
  /** Acceptance low/complete receipt of the skilled route (same native run as `native`). */
  acceptance?: NativeReceipt;
}
export interface ShardSpec {
  index: number;
  count: number;
}
export const stageId = (level: RunnerLevel, passive: boolean, seed = 1): string => `${level}/${passive ? 'passive' : 'skilled'}/${seed}`;
const kitingStyle: KitingStyle = process.env.MI_THREAT_KITING_STYLE === 'circles' ? 'circles' : 'retreat';
const campaignFor = (level: RunnerLevel, seed: number) => {
  const campaign = level === 'L1' ? newCampaign('female', seed) : preset(`${level}-default` as ProgressionPreset);
  campaign.seed = seed;
  campaign.settings.quality = 'low';
  return campaign;
};
/** L3 skilled seed: the shared runL3 route; seed 1 also carries the acceptance observer (same native state as runLevel). */
async function runL3Stage(job: StageJob, result: StageResult): Promise<void> {
  // Seed 1 is also the acceptance L3 low/complete run (runL3 and runLevel end in the same native state).
  let acceptance: AcceptanceObserver | undefined,
    observed: AcceptanceObservation | null = null;
  const hooks =
    job.seed === 1
      ? {
          begin: (world: SimWorld) => {
            acceptance = new AcceptanceObserver(world);
          },
          end: () => {
            observed = acceptance?.finish() ?? null;
          },
        }
      : undefined;
  const shared = (await l3SharedSeeds('low', campaignFor('L3', job.seed), [job.seed], hooks))[0];
  result.l3 = shared;
  if (hooks)
    result.acceptance = {
      version: 2,
      level: 'L3',
      tier: 'low',
      policy: 'complete',
      seed: 1,
      ...provenance(undefined, 'L3'),
      generatedAt: new Date().toISOString(),
      run: shared.run,
      observation: observed,
      threat: shared.observation,
      nativeStateHash: shared.nativeStateHash,
      error: null,
      threatDefinitions: shared.definitions,
      threatQuality: shared.quality,
    };
}

/** L4 hold/stationary population census on either tier. */
async function runL4Census(job: StageJob, result: StageResult): Promise<void> {
  let census: L4HoldCensus | undefined;
  const quality = job.kind === 'high-hold' || job.kind === 'high-stationary' ? 'high' : 'low';
  const stationary = job.kind === 'high-stationary' || job.kind === 'low-stationary';
  await runLevel('L4', 'complete', 1, 250, 'auto', undefined, undefined, 0, {
    quality,
    passive: true,
    ...(stationary ? { l4Profile: 'idle' as const } : {}),
    beforeBegin: world => {
      census = new L4HoldCensus(world);
    },
    beforeDispose: () => {
      result.highHold = census!.finish();
    },
  });
  if (job.kind === 'low-hold') {
    result.lowHold = result.highHold;
    delete result.highHold;
  }
  if (job.kind === 'high-stationary') {
    result.highStationary = result.highHold;
    delete result.highHold;
  }
  if (job.kind === 'low-stationary') {
    result.lowStationary = result.highHold;
    delete result.highHold;
  }
}

async function execute(job: StageJob): Promise<StageResult> {
  const start = performance.now(),
    startedAt = Date.now();
  console.log(`[qa:threat:stage] start ${job.id}`);
  const result: StageResult = { job, seconds: 0, startedAt, endedAt: startedAt };
  try {
    if (job.kind === 'follower') result.follower = await runSeed({ ...job, tier: 'low' });
    else if (job.kind === 'l3') await runL3Stage(job, result);
    else if (job.kind === 'high-hold' || job.kind === 'low-hold' || job.kind === 'high-stationary' || job.kind === 'low-stationary')
      await runL4Census(job, result);
    else {
      let observer: ThreatObserver | undefined;
      const native: NativeStage = { run: null, observation: null, definitions: [], quality: 'missing', nativeStateHash: null };
      const kiting: KitingReceipt = { kitingSeconds: 0, attacks: 0, attacksPerMinute: 0, samples: 0 };
      result.native = native;
      // Preserve every existing passive observation window, including L5's full 1,200 seconds.
      // L8's fenced tour can take 180 s; retain at least the full 20 s breach attack window.
      const windows: Partial<Record<RunnerLevel, number>> = { L3: 70, L4: 250, L6: 300, L8: 210 };
      const runStarted = performance.now();
      if (!job.passive && job.kind === 'native') {
        // The skilled route is the acceptance low/complete run: one native run carries both observers, and qa:accept
        // takes its receipt from here (`acceptance`) instead of simulating the route again.
        const receipt = await probeRun(job.level, 'low', 'complete', provenance(undefined, job.level), job.seed);
        result.acceptance = receipt;
        native.run = receipt.run;
        native.observation = receipt.threat;
        native.definitions = receipt.threatDefinitions ?? [];
        native.quality = receipt.threatQuality ?? 'missing';
        native.nativeStateHash = receipt.nativeStateHash;
        result.split = { skilledSeconds: (performance.now() - runStarted) / 1000 };
        if (receipt.error) throw new Error(receipt.error);
      } else {
        native.run = await runLevel(
          job.level,
          'complete',
          job.seed,
          job.passive ? windows[job.level] : undefined,
          'auto',
          campaignFor(job.level, job.seed),
          undefined,
          0,
          {
            quality: 'low',
            passive: job.passive,
            ...(job.kind === 'early-close' ? { l6Profile: 'early-close' as const } : {}),
            beforeBegin: world => {
              observer = new ThreatObserver(world, job.level);
              native.definitions = observer.definitions;
              native.quality = observer.quality;
            },
            beforeDispose: world => {
              native.observation = observer?.finish() ?? null;
              if (!job.passive) native.nativeStateHash = stateHash(world.getState());
            },
          },
        );
        result.split = {
          skilledSeconds: (performance.now() - runStarted) / 1000,
          observerSeconds: (observer?.overheadMilliseconds ?? 0) / 1000,
          simSeconds: (observer?.simMilliseconds ?? 0) / 1000,
        };
      }
      if (!job.passive) {
        native.kiting = finishKitingReceipt(kiting);
      }
      if (!job.passive && job.kind !== 'early-close' && job.level !== 'L9') {
        // L9 is a driving/crawl route, explicitly exempt from the on-foot
        // kiting sample. Replaying its whole drive cannot collect that sample.
        let kitingComplete = () => false;
        const kitingStarted = performance.now();
        try {
          await runLevel(job.level, 'complete', job.seed, undefined, 'auto', campaignFor(job.level, job.seed), undefined, 0, {
            quality: 'low',
            beforeBegin: world => {
              kitingComplete = installKitingPolicy(world, kiting, job.level, kitingStyle);
            },
            // Cinematic inputs can repeat at one sim tick (L4 has 1,227 inputs
            // in its 1,200-tick window). Preserve the whole clock, not a frame cap.
            stopWhen: () => kitingComplete(),
            beforeDispose: () => {
              native.kiting = finishKitingReceipt(kiting);
            },
          });
        } catch (error) {
          if (!(error instanceof LevelRunStopped)) throw error;
        }
        result.split!.kitingSeconds = (performance.now() - kitingStarted) / 1000;
      }
    }
  } catch (error) {
    result.error = String(error);
  }
  result.seconds = (performance.now() - start) / 1000;
  result.endedAt = Date.now();
  console.log(`[qa:threat:stage] ${job.id}: ${result.seconds.toFixed(3)}s`);
  return result;
}

/** Measured stage seconds (4-vCPU runner, pool of four); longest-first packing uses them. */
const measured: Record<string, number> = {
  'L8/skilled/1': 454,
  'L5/passive/1': 297,
  'L5/passive/2': 277,
  'L7/passive/1': 240,
  'L9/skilled/1': 238,
  'L5/passive/3': 232,
  'L7/passive/2': 227,
  'L7/passive/3': 224,
  'L4/skilled/1': 154,
  'L10/skilled/1': 137,
  'L4/high-hold': 130,
  'L4/low-hold': 130,
  'L4/high-stationary': 130,
  'L4/low-stationary': 130,
  'L3/skilled/2': 108,
  'L4/passive/1': 107,
  'L9/passive/1': 94,
  'L2/passive/1': 92,
  'L10/passive/1': 77,
  'L5/skilled/1': 77,
  'L3/skilled/1': 75,
  'L2/skilled/1': 72,
  'L8/passive/1': 66,
  'L5/skilled/2': 64,
  'L3/skilled/3': 64,
  'L5/skilled/3': 59,
  'L1/skilled/1': 49,
  'L7/skilled/1': 49,
  'L7/skilled/3': 48,
  'L7/skilled/2': 40,
  'L6/skilled/1': 32,
  'L1/passive/1': 29,
  'L3/passive/1': 19,
  'L6/passive/1': 13,
};

/** Independent routes share a fixed pool: no level worker can hold a core idle while its seed jobs run. */
export async function runStages(levels: readonly RunnerLevel[], maxWorkers: number, shard?: ShardSpec): Promise<Map<string, StageResult>> {
  const jobs: StageJob[] = [];
  for (const level of levels) {
    jobs.push({ id: stageId(level, false), level, kind: level === 'L3' ? 'l3' : 'native', seed: 1, passive: false });
    jobs.push({ id: stageId(level, true), level, kind: 'native', seed: 1, passive: true });
    if (level === 'L6') jobs.push({ id: 'L6/early-close/1', level, kind: 'early-close', seed: 1, passive: false });
    if (level === 'L4') {
      jobs.push({ id: 'L4/high-hold', level, kind: 'high-hold', seed: 1, passive: true });
      jobs.push({ id: 'L4/low-hold', level, kind: 'low-hold', seed: 1, passive: true });
      jobs.push({ id: 'L4/high-stationary', level, kind: 'high-stationary', seed: 1, passive: true });
      jobs.push({ id: 'L4/low-stationary', level, kind: 'low-stationary', seed: 1, passive: true });
    }
    if (level === 'L3') for (const seed of [2, 3]) jobs.push({ id: stageId(level, false, seed), level, kind: 'l3', seed, passive: false });
    if (level === 'L5' || level === 'L7')
      for (const passive of [false, true])
        for (const seed of [2, 3]) jobs.push({ id: stageId(level, passive, seed), level, kind: 'follower', seed, passive });
  }
  // Measured stage durations in seconds on a 4-vCPU runner running the pool of four workers (docs/reports/r23-threattime,
  // stages.json of the unbounded diagnostic run). Longest-first on these numbers is the classic LPT packing; the
  // old guesses put L7 passive seed 1 (240 s) and L8 skilled (454 s) last or in the middle and left two workers idle.
  const cost = (job: StageJob) => measured[job.id] ?? (job.kind === 'follower' ? (job.passive ? 230 : 55) : job.passive ? 80 : 90);
  jobs.sort((a, b) => cost(b) - cost(a) || a.id.localeCompare(b.id));
  if (shard) {
    // Deterministic static split: longest-first onto count x 4 virtual workers, shard = virtual worker / 4. Every shard
    // then runs its own jobs through the same 4-worker pool, so the packing the split assumed is the packing it gets.
    const loads = new Array<number>(shard.count * maxWorkers).fill(0),
      owner = new Map<string, number>();
    for (const job of jobs) {
      const w = loads.indexOf(Math.min(...loads));
      loads[w] += cost(job);
      owner.set(job.id, Math.floor(w / maxWorkers));
    }
    const mine = jobs.filter(job => owner.get(job.id) === shard.index);
    jobs.length = 0;
    jobs.push(...mine);
    console.log(
      `[qa:threat] shard ${shard.index + 1}/${shard.count}: ${jobs.length} stages, planned ${loads
        .slice(shard.index * maxWorkers, (shard.index + 1) * maxWorkers)
        .map(Math.round)
        .join('/')} s per worker`,
    );
  }
  const results = new Map<string, StageResult>();
  if (maxWorkers === 1) {
    for (const job of jobs) results.set(job.id, await execute(job));
    return results;
  }
  const worker = async () => {
    // Four workers remain within the runner's memory budget while collecting
    // short-lived simulation allocations less frequently.
    const child = fork(fileURLToPath(import.meta.url), [], {
      execArgv: ['--max-semi-space-size=64', '--import', 'tsx/esm'],
      env: { ...process.env, MI_THREAT_STAGE_WORKER: '1' },
      stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    });
    const exited = new Promise<number | null>((resolve, reject) => {
      child.once('error', reject);
      child.once('exit', resolve);
    });
    let finished = false;
    try {
      for (let job = jobs.shift(); job; job = jobs.shift()) {
        const reply = new Promise<StageResult>(resolve => {
          child.once('message', value => {
            resolve(value as StageResult);
          });
        });
        child.send(job);
        const result = await Promise.race([
          reply,
          exited.then(code => {
            throw new Error(`Threat stage worker exited ${code} during ${job!.id}`);
          }),
        ]);
        if (result.job.id !== job.id || results.has(job.id)) throw new Error(`Invalid threat stage result for ${job.id}`);
        results.set(job.id, result);
      }
      child.disconnect();
      const code = await exited;
      if (code !== 0) throw new Error(`Threat stage worker exited ${code}`);
      finished = true;
    } finally {
      if (!finished) {
        child.kill('SIGTERM');
        await exited.catch(() => {});
      }
    }
  };
  const workers = await Promise.allSettled(Array.from({ length: Math.min(maxWorkers, jobs.length) }, worker));
  for (const result of workers) if (result.status === 'rejected') throw result.reason;
  return results;
}

if (process.env.MI_THREAT_STAGE_WORKER === '1' && process.send) {
  process.on('message', async (job: StageJob) => {
    const result = await execute(job);
    if (process.connected) process.send!(result);
  });
  process.once('disconnect', () => {
    process.removeAllListeners('message');
  });
}
