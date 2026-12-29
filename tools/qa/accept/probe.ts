import { levelFromSourcePath } from '../../levelSelection';
import { levelQa } from '../acceptance/levels/registry';
import type { FollowerPaceSeed } from '../threat/followerPace';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { runLevel, type RunnerLevel, type LevelReport } from '../../sim-runner/levels';
import { startCampaign } from '../../../src/sim/progression/Campaign';
import { stateHash } from '../../../src/sim/world/stateHash';
import { SimObserver, type AcceptanceObservation, type ThreatObservation } from './observer';
import { storedSeed } from './seedParts';

export type Tier = 'low' | 'high';
export interface NativeReceipt {
  version: 2;
  level: RunnerLevel;
  tier: Tier;
  policy: 'complete' | 'stationary';
  seed: number;
  sourceHash: string;
  observerHash: string;
  revision: string;
  generatedAt: string;
  run: LevelReport | null;
  observation: AcceptanceObservation | null;
  threat: ThreatObservation | null;
  nativeStateHash: string | null;
  error: string | null;
  followerPaceSeeds?: FollowerPaceSeed[];
  /** L5 only (PO 2026-11-29: combat/follower/reach rows pass on 2 of 3 seeds): full receipts of seeds 2 and 3 under the same policy. */
  seedReceipts?: NativeReceipt[];
  /** Threat observer step inventory and population tier (the threat view reads them from the shared run). */
  threatDefinitions?: SimObserver['definitions'];
  threatQuality?: string;
  meanRows?: import('./tenRunRows').MeanRowReceipt[];
  tenRunQuality?: 'high';
}
const fileDigests = new Map<string, Buffer>();
function hashFiles(paths: string[]): string {
  const hash = createHash('sha256');
  for (const path of [...new Set(paths)].sort()) {
    let digest = fileDigests.get(path);
    if (!digest) fileDigests.set(path, (digest = createHash('sha256').update(readFileSync(path)).digest()));
    hash.update(path);
    hash.update('\0');
    hash.update(digest);
  }
  return hash.digest('hex');
}
let sourceFiles: string[] | undefined;
/** The level that owns a source file: `src/levels/LN/**` or a basename starting with `lN`/`LN` (l4Perimeter.ts, L1Arc.ts). */
export function levelOwner(path: string): RunnerLevel | null {
  return levelFromSourcePath(path);
}
/**
 * Receipt identity. Without a level: the whole game source (src, layouts). With a level, per layer:
 * `sim` hashes shared source without src/render and src/ui plus that level's own files (native and fixture rows; a HUD
 * or shader change keeps them valid); `view` hashes shared source including render/ui plus that level's files
 * (browser and visual rows). Files owned by another level never count. `observerHash` covers the code that produces
 * observations (observers, stage runner, sim runner, targets), not the evaluators (threat verdict/criteria) or reports.
 */
export function provenance(revision = sourceRevision(), level?: RunnerLevel, layer: 'sim' | 'view' = 'sim') {
  sourceFiles ??= execFileSync('git', ['ls-files', '-co', '--exclude-standard', '-z', '--', 'src', 'layouts', 'public/assets/layouts'], {
    encoding: 'utf8',
  })
    .split('\0')
    .filter(path => Boolean(path) && existsSync(path));
  const files = level
    ? sourceFiles.filter(path => {
        const owner = levelOwner(path);
        if (owner && owner !== level) return false;
        return layer === 'view' || !(path.startsWith('src/render/') || path.startsWith('src/ui/'));
      })
    : sourceFiles;
  const toolFiles = [
    'tools/qa/accept/observer.ts',
    'tools/qa/accept/acceptance-ledger.ts',
    'tools/qa/accept/census.ts',
    'tools/qa/accept/probe.ts',
    'tools/qa/accept/tenRunRows.ts',
    'tools/qa/accept/tenRunMean.ts',
    'tools/qa/acceptance/targets.ts',
    ...['tools/qa/acceptance/levels', 'tools/qa/threat', 'tools/sim-runner'].flatMap(dir =>
      readdirSync(dir, { recursive: true, encoding: 'utf8' })
        .filter(file => file.endsWith('.ts') && !['report.ts', 'criteria.ts', 'verdict.ts', 'rows.ts'].includes(basename(file)))
        .sort()
        .map(file => join(dir, file))
        // The fingerprint tools are not observers: changing them must not invalidate acceptance receipts.
        .filter(path => !path.startsWith('tools/sim-runner/fingerprint')),
    ),
  ];
  return { sourceHash: hashFiles(files), observerHash: hashFiles(toolFiles), revision };
}
/** Remote runners have a manifest index without Git history; content hashes remain the authority. */
function sourceRevision(): string {
  if (process.env.QA_ACCEPT_REVISION) return process.env.QA_ACCEPT_REVISION;
  try {
    return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  } catch {
    return 'manifest-only';
  }
}

/** Ordinary production bots, plus a separately labelled survival-protected stationary policy.
 * The stationary policy reaches its phase by ordinary input and then releases all controls. */
export async function probeRun(
  level: RunnerLevel,
  tier: Tier,
  policy: NativeReceipt['policy'],
  identity = provenance(),
  seed = 1,
): Promise<NativeReceipt> {
  const receipt: NativeReceipt = {
    version: 2,
    level,
    tier,
    policy,
    seed,
    ...identity,
    generatedAt: new Date().toISOString(),
    run: null,
    observation: null,
    threat: null,
    nativeStateHash: null,
    error: null,
  };
  const campaign = startCampaign(level, 1);
  campaign.settings.quality = tier;
  if (seed !== 1) campaign.seed = seed;
  const probe = levelQa(level).native.probe;
  let observer: SimObserver | undefined;
  let finishObservation: ((receipt: NativeReceipt) => void) | undefined;
  try {
    receipt.run = await runLevel(
      level,
      'complete',
      seed,
      policy === 'stationary' ? probe.stationarySeconds : undefined,
      'auto',
      campaign,
      undefined,
      0,
      {
        quality: tier,
        passive: policy === 'stationary',
        passiveHoldSeconds: probe.passiveHoldSeconds,
        beforeBegin: world => {
          probe.prepare(world, policy, tier);
          observer = new SimObserver(world, level, { quality: tier });
          receipt.threatDefinitions = observer.definitions;
          receipt.threatQuality = observer.quality;
          finishObservation = probe.observe(world, policy, tier);
          if (policy === 'stationary') probe.stationary(world);
        },
        beforeDispose: world => {
          receipt.observation = observer?.finishAcceptance() ?? null;
          receipt.threat = observer?.finishThreat() ?? null;
          finishObservation?.(receipt);
          receipt.nativeStateHash = stateHash(world.getState());
        },
      },
    );
  } catch (error) {
    receipt.error = error instanceof Error ? (error.stack ?? error.message) : String(error);
  }
  return receipt;
}

/** One native run plus its seed extras: L5 seeds 2–3 (both policies), L3 army seeds 2–3 and L5/L7 follower seeds 2–3
 * (complete policy). qa:accept takes the low/complete receipt from the shared threat stages instead (stageJobs.ts). */
export async function probeLevel(
  level: RunnerLevel,
  tier: Tier,
  policy: NativeReceipt['policy'],
  identity = provenance(),
  seed = 1,
): Promise<NativeReceipt> {
  const receipt = await probeRun(level, tier, policy, identity, seed);
  await levelQa(level).native.probe.enrich(receipt, extra => probeLevel(level, tier, policy, identity, extra));
  return addSeedReceipts(receipt);
}

/** Full extra receipts share all bot-course observations, including followers. */
export async function addSeedReceipts(receipt: NativeReceipt): Promise<NativeReceipt> {
  if (receipt.seed === 1 && !receipt.seedReceipts) {
    receipt.seedReceipts = [];
    for (const seed of [2, 3])
      receipt.seedReceipts.push(storedSeed(receipt.level, receipt.tier, receipt.policy, seed, receipt) ?? await probeRun(receipt.level, receipt.tier, receipt.policy, {
        sourceHash: receipt.sourceHash, observerHash: receipt.observerHash, revision: receipt.revision,
      }, seed));
  }
  return receipt;
}
