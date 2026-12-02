import { armyLineVerdict, type ArmyLineVerdict } from '../acceptance/levels/L3/armyLine';
import { l3ArmySeeds } from '../acceptance/levels/L3/armySeeds';
import { extraFollowerPaceSeeds } from '../threat/followerPaceSeeds';
import type { FollowerPaceSeed } from '../threat/followerPace';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { runLevel, type RunnerLevel, type LevelReport } from '../../sim-runner/levels';
import { newCampaign, preset, type ProgressionPreset } from '../../../src/sim/progression/Campaign';
import { l5 } from '../../../src/levels/L5/data';
import type { SimWorld } from '../../../src/sim/root/SimWorld';
import { stateHash } from '../../../src/sim/world/stateHash';
import { emptyInput } from '../../../src/core/InputFrame';
import { L4HoldCensus } from '../acceptance/levels/L4/hold';
import { SimObserver, type AcceptanceObservation, type ThreatObservation } from './observer';
import { l8Of } from '../../../src/levels/L8/access';
import { l7EncountersOf } from '../../../src/levels/L7/services';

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
  highHold?: ReturnType<L4HoldCensus['finish']>;
  nativeStateHash: string | null;
  error: string | null;
  /** L3-06 army line over seeds 1–3 (complete policy only; tools/qa/acceptance/levels/L3/armyLine.ts). */
  l3Army?: ArmyLineVerdict;
  followerPaceSeeds?: FollowerPaceSeed[];
  /** L5 only (PO 2026-11-29: combat/follower/reach rows pass on 2 of 3 seeds): full receipts of seeds 2 and 3 under the same policy. */
  seedReceipts?: NativeReceipt[];
  /** Threat observer step inventory and population tier (the threat view reads them from the shared run). */
  threatDefinitions?: SimObserver['definitions'];
  threatQuality?: string;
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
  const folder = /^src\/levels\/(L(?:10|[1-9]))\//.exec(path);
  if (folder) return folder[1] as RunnerLevel;
  const name = /(?:^|\/)[lL](10|[1-9])(?![0-9])[^/]*$/.exec(path);
  return path.startsWith('src/') && name ? (`L${name[1]}` as RunnerLevel) : null;
}
/**
 * Receipt identity. Without a level: the whole game source (src, layouts). With a level, per layer:
 * `sim` hashes shared source without src/render and src/ui plus that level's own files (native and fixture rows; a HUD
 * or shader change keeps them valid); `view` hashes shared source including render/ui plus that level's files
 * (browser and visual rows). Files owned by another level never count. `observerHash` covers the code that produces
 * observations (observers, stage runner, sim runner, targets), not the evaluators (threat verdict/criteria) or reports.
 */
export function provenance(revision = sourceRevision(), level?: RunnerLevel, layer: 'sim' | 'view' = 'sim') {
  sourceFiles ??= execFileSync('git', ['ls-files', '-z', '--', 'src', 'layouts', 'public/assets/layouts'], { encoding: 'utf8' })
    .split('\0')
    .filter(Boolean);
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
    'tools/qa/acceptance/targets.ts',
    ...['tools/qa/acceptance/levels', 'tools/qa/threat', 'tools/sim-runner'].flatMap(dir =>
      readdirSync(dir, { recursive: true, encoding: 'utf8' })
        .filter(file => file.endsWith('.ts') && !['report.ts', 'criteria.ts', 'verdict.ts', 'rows.ts'].includes(basename(file)))
        .sort()
        .map(file => join(dir, file)),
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

/** Stationary observation windows per level (seconds of level clock). */
const stationarySeconds: Partial<Record<RunnerLevel, number>> = {
  L1: 360,
  L2: 240,
  L3: 90,
  L4: 250,
  L5: 240,
  L6: 360,
  L7: 240,
  L8: 180,
  L10: 1800,
};

/** Opt-in L8 progress log (L8_NATIVE_PROGRESS=1) every 30 s of level clock. */
function logL8Progress(world: SimWorld, policy: NativeReceipt['policy'], tier: Tier): void {
  world.events.on('sim.tick', () => {
    if (world.tick % 1800 === 0)
      console.log(
        JSON.stringify({
          nativeProgress: policy,
          tier,
          tick: world.tick,
          at: world.entities.get(1)!.transform,
          hp: world.entities.get(1)!.health.current,
          arenas: l8Of(world.systems.missions!)!.state.arenas.map(a => ({
            id: a.id,
            phase: a.phase,
            turned: a.ids.filter(id => !!world.entities.get(id)?.infected).length,
            living: a.ids.filter(id => (world.entities.get(id)?.health.current ?? 0) > 0).length,
          })),
        }),
      );
  });
}

/** Stationary control: ordinary input until the level's threat phase starts, then all controls released. */
function installStationaryPolicy(world: SimWorld, level: RunnerLevel): void {
  // L1's generator patches device input through setInput rather than applyInput.
  if (level === 'L1') {
    const setInput = world.setInput.bind(world);
    world.setInput = patch =>
      setInput(
        world.systems.missions!.state.l1?.phase === 'spread'
          ? emptyInput()
          : {
              ...patch,
              mouseAttack: false,
              activeAttack: false,
              attackInPlace: false,
              attackTarget: undefined,
              left: { down: false, held: false, up: false },
              right: { down: false, held: false, up: false },
            },
      );
  }
  const applyInput = world.applyInput.bind(world);
  world.applyInput = (frame, scheme) => {
    const m = world.systems.missions!,
      s = m.state;
    const stop =
      level === 'L1'
        ? s.l1?.phase === 'spread'
        : level === 'L2'
          ? !!s.l2?.doorsOpenAt
          : level === 'L3'
            ? s.l3?.phase === 'attack'
            : level === 'L4'
              ? s.l4?.phase === 'war'
              : level === 'L5'
                ? !!s.l5?.survivors.some(r => r.key === l5.firstRescue.route[0] && r.status !== 'hidden')
                : level === 'L6'
                  ? s.l6?.phase === 'first' || s.l6?.phase === 'fails'
                  : level === 'L7'
                    ? !!l7EncountersOf(world)?.state.started
                    : level === 'L8'
                      ? !!l8Of(m)?.state.breachedAt
                      : level === 'L10'
                        ? !!s.states['charge-active']
                        : false;
    applyInput(stop ? emptyInput() : frame, scheme);
  };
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
  const campaign = level === 'L1' ? newCampaign('female', 1) : preset(`${level}-default` as ProgressionPreset);
  campaign.settings.quality = tier;
  if (seed !== 1) campaign.seed = seed;
  let observer: SimObserver | undefined, hold: L4HoldCensus | undefined;
  try {
    receipt.run = await runLevel(
      level,
      'complete',
      seed,
      policy === 'stationary' ? stationarySeconds[level] : undefined,
      'auto',
      campaign,
      undefined,
      0,
      {
        quality: tier,
        passive: policy === 'stationary',
        passiveHoldSeconds: level === 'L10' ? 240 : undefined,
        beforeBegin: world => {
          if (level === 'L8' && process.env.L8_NATIVE_PROGRESS) logL8Progress(world, policy, tier);
          observer = new SimObserver(world, level, { quality: tier });
          receipt.threatDefinitions = observer.definitions;
          receipt.threatQuality = observer.quality;
          if (level === 'L4' && policy === 'stationary') hold = new L4HoldCensus(world, tier);
          if (policy === 'stationary' && level !== 'L9') installStationaryPolicy(world, level);
        },
        beforeDispose: world => {
          receipt.observation = observer?.finishAcceptance() ?? null;
          receipt.threat = observer?.finishThreat() ?? null;
          if (hold) receipt.highHold = hold.finish();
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
  if (level === 'L5' && seed === 1) {
    receipt.seedReceipts = [];
    for (const extra of [2, 3]) receipt.seedReceipts.push(await probeLevel(level, tier, policy, identity, extra));
  }
  if (level === 'L3' && policy === 'complete') {
    const army = receipt.threat?.l3Squad?.army ?? null;
    const checkpoint = receipt.threat?.phases.find(phase => phase.key === 'step/checkpoint');
    receipt.l3Army = armyLineVerdict([
      { seed: 1, valid: !!receipt.run?.completed && army !== null, army, attacksPerMinute: checkpoint?.attacksPerMinute ?? null },
      ...(await l3ArmySeeds(tier)),
    ]);
  }
  if ((level === 'L5' || level === 'L7') && policy === 'complete') {
    receipt.followerPaceSeeds = [
      {
        seed: 1,
        outcome: receipt.run?.outcome,
        nativeStateHash: receipt.nativeStateHash ?? undefined,
        valid: !!receipt.run?.completed && !receipt.error,
        companions: receipt.observation?.corgi.ids ?? [],
        phases: receipt.threat?.phases ?? [],
      },
      ...(await extraFollowerPaceSeeds(level, tier)),
    ];
  }
  return receipt;
}
