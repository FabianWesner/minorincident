import { fork } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { runLevel, type LevelReport, type RunnerLevel } from '../../sim-runner/levels';
import { LevelRunStopped } from '../../sim-runner/load';
import { campaignFor } from '../acceptance/levels/stagePolicy';
import { levelQa } from '../acceptance/levels/registry';
import { stateHash } from '../../../src/sim/world/stateHash';
import { runSeed } from './followerPaceSeeds';
import type { FollowerPaceSeed } from './followerPace';
import { installKitingPolicy, finishKitingReceipt, type KitingReceipt, type KitingStyle } from './kiting';
import { probeRun, provenance, type NativeReceipt } from '../accept/probe';
import { SimObserver, type ThreatObservation } from '../accept/observer';

export interface StageJob {
  id: string;
  level: RunnerLevel;
  kind: 'native' | 'follower' | 'l3' | 'high-hold' | 'low-hold' | 'high-stationary' | 'low-stationary' | 'early-close';
  seed: number;
  passive: boolean;
  quality?: 'low' | 'high';
}
export interface NativeStage {
  run: LevelReport | null;
  observation: ThreatObservation | null;
  definitions: SimObserver['definitions'];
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
  follower?: FollowerPaceSeed;
  /** Acceptance low/complete receipt of the skilled route (same native run as `native`). */
  acceptance?: NativeReceipt;
}
export interface ShardSpec {
  index: number;
  count: number;
}
export const stageId = (level: RunnerLevel, passive: boolean, seed = 1): string => `${level}/${passive ? 'passive' : 'skilled'}/${seed}`;
const kitingStyle: KitingStyle = process.env.MI_THREAT_KITING_STYLE === 'circles' ? 'circles' : 'retreat';
async function execute(job: StageJob): Promise<StageResult> {
  const start = performance.now(),
    startedAt = Date.now();
  console.log(`[qa:threat:stage] start ${job.id}`);
  const result: StageResult = { job, seconds: 0, startedAt, endedAt: startedAt };
  try {
    if (job.kind === 'follower') result.follower = await runSeed({ ...job, tier: 'low' });
    else if (await levelQa(job.level).native.stages.execute(job, result)) {
      // The level owns special census and seed stages.
    } else {
      let observer: SimObserver | undefined;
      const native: NativeStage = { run: null, observation: null, definitions: [], quality: 'missing', nativeStateHash: null };
      const kiting: KitingReceipt = { kitingSeconds: 0, attacks: 0, attacksPerMinute: 0, samples: 0 };
      result.native = native;
      const runStarted = performance.now();
      if (!job.passive && job.kind === 'native') {
        // The skilled route is the acceptance low/complete run: one native run carries both observers, and qa:accept
        // takes its receipt from here (`acceptance`) instead of simulating the route again.
        const receipt = await probeRun(job.level, job.quality ?? 'low', 'complete', provenance(undefined, job.level), job.seed);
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
          job.passive ? levelQa(job.level).native.stages.passiveSeconds : undefined,
          'auto',
          campaignFor(job.level, job.seed),
          undefined,
          0,
          {
            quality: job.quality ?? 'low',
            passive: job.passive,
            ...levelQa(job.level).native.stages.hooks(job),
            beforeBegin: world => {
              observer = new SimObserver(world, job.level, { acceptance: false, quality: 'low' });
              native.definitions = observer.definitions;
              native.quality = observer.quality;
            },
            beforeDispose: world => {
              native.observation = observer?.finishThreat() ?? null;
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
      if (!job.passive && job.kind !== 'early-close' && (!job.quality || job.seed === 1) && levelQa(job.level).native.stages.kiting) {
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

/** Independent routes share a fixed pool: no level worker can hold a core idle while its seed jobs run. */
export async function runStages(levels: readonly RunnerLevel[], maxWorkers: number, shard?: ShardSpec, cacheRoot?: string, reuseCached = false): Promise<Map<string, StageResult>> {
  const jobs = levels.flatMap(level => {
    const scheduled = levelQa(level).native.stages.jobs();
    const template = scheduled.find(job => job.quality === 'high' && !job.passive && job.seed === 1);
    if (!template || !levelQa(level).native.verdict.meanRows.length) return scheduled;
    return [...scheduled.filter(job => job.quality !== 'high' || job.passive),
      ...Array.from({ length: 10 }, (_, i) => ({ ...template, seed: i + 1, id: stageId(level, false, i + 1) }))];
  });
  const results = new Map<string, StageResult>();
  if (cacheRoot && reuseCached) {
    for (let index = jobs.length - 1; index >= 0; index--) {
      const job = jobs[index];
      if (!job.quality || job.passive) continue;
      const path = join(cacheRoot, `${job.level}-ten-run-${job.seed}.json`);
      if (!existsSync(path)) continue;
      const saved = JSON.parse(readFileSync(path, 'utf8')) as { sourceHash: string; observerHash: string; job: StageJob; result: StageResult };
      const identity = provenance(undefined, job.level);
      if (saved.sourceHash !== identity.sourceHash || saved.observerHash !== identity.observerHash || saved.job.id !== job.id || saved.job.quality !== job.quality) continue;
      const endedAt = Date.now();
      results.set(job.id, { ...saved.result, startedAt: endedAt - saved.result.seconds * 1000, endedAt });
      jobs.splice(index, 1);
      console.log(`[qa:threat:stage] ${job.id}: reuse matching ten-run receipt`);
    }
  }
  // Measured stage durations in seconds on a 4-vCPU runner running the pool of four workers (docs/reports/r23-threattime,
  // stages.json of the unbounded diagnostic run). Longest-first on these numbers is the classic LPT packing; the
  // old guesses put L7 passive seed 1 (240 s) and L8 skilled (454 s) last or in the middle and left two workers idle.
  const cost = (job: StageJob) =>
    levelQa(job.level).native.stages.measured[job.id] ?? (job.kind === 'follower' ? (job.passive ? 230 : 55) : job.passive ? 80 : 90);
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
  const save = (job: StageJob, result: StageResult) => {
    if (!cacheRoot || !job.quality || job.passive) return;
    mkdirSync(cacheRoot, { recursive: true });
    const identity = provenance(undefined, job.level);
    writeFileSync(join(cacheRoot, `${job.level}-ten-run-${job.seed}.json`), JSON.stringify({ ...identity, job, result }, null, 2) + '\n');
  };
  if (maxWorkers === 1) {
    for (const job of jobs) {
      const result = await execute(job);
      results.set(job.id, result);
      save(job, result);
    }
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
        save(job, result);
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
