import { type LevelReport } from '../../../../sim-runner/levels';
import { loadLevel } from '../../../../sim-runner/load';
import { runL3 } from '../../../../sim-runner/l3Bots';
import { preset } from '../../../../../src/sim/progression/Campaign';
import type { SimWorld } from '../../../../../src/sim/root/SimWorld';
import { SimObserver, type AcceptanceObservation, type ThreatObservation } from '../../../accept/observer';
import { stateHash } from '../../../../../src/sim/world/stateHash';
import type { ArmySeed } from './armyLine';
import { l3SurvivalSeeds, type L3SurvivalSeed } from './survivalSeeds';
import { L3ArmyObservation } from './armyObservation';
import { installKitingPolicy, finishKitingReceipt, type KitingReceipt } from '../../../threat/kiting';

export interface L3SharedSeed {
  seed: number;
  run: LevelReport;
  observation: ThreatObservation | null;
  /** Seed 1 with `acceptance`: the acceptance observation of the same run. */
  acceptance?: AcceptanceObservation | null;
  definitions: SimObserver['definitions'];
  quality: string;
  nativeStateHash: string;
  kiting: KitingReceipt;
  army: ArmySeed;
  survival: L3SurvivalSeed;
}

/** Disposable seed-1 route that only collects the kiting receipt. */
async function runKitingRoute(tier: 'low' | 'high', seed: number, kiting: KitingReceipt): Promise<void> {
  const kiteCampaign = preset('L3-default');
  kiteCampaign.seed = seed;
  kiteCampaign.settings.quality = tier;
  let kitingComplete = () => false;
  const kiteWorld = await loadLevel('L3', seed, kiteCampaign, 0, {
    quality: tier,
    beforeBegin: value => {
      kitingComplete = installKitingPolicy(value, kiting, 'L3', process.env.MI_THREAT_KITING_STYLE === 'circles' ? 'circles' : 'retreat');
    },
  });
  try {
    // This disposable route contributes only the kiting receipt.
    runL3(kiteWorld, kiteWorld.systems.missions!, 'complete', { seed, maxSeconds: 1200, street: 'auto', stopWhen: kitingComplete });
  } finally {
    kiteWorld.dispose();
  }
}

/** The runL3 result in the shared LevelReport shape (collision invariant failures fail the run). */
function toLevelReport(report: ReturnType<typeof runL3>, world: SimWorld, seed: number): LevelReport {
  const collision = world.solids.snapshot();
  const objectiveTimeline = report.timeline
    .filter(row => row.type.startsWith('objective:'))
    .map(row => ({ id: row.type.slice('objective:'.length), t: row.t }));
  const levelReport: LevelReport = {
    collision,
    level: 'L3',
    policy: 'complete',
    seed,
    completed: report.outcome === 'complete',
    time: report.simSeconds,
    deaths: report.deaths,
    kills: report.kills,
    damageTaken: report.damage,
    failures: {},
    objectiveTimeline,
    furthestObjective: objectiveTimeline.at(-1)?.id ?? null,
    activeObjectives: [],
    outcome: report.outcome === 'complete' ? 'complete' : 'tick-budget',
    blocker: null,
  };
  if (collision.failures) {
    levelReport.failures['collision-invariant'] = collision.failures;
    levelReport.completed = false;
    levelReport.outcome = 'mission-failed';
    levelReport.blocker = { objective: levelReport.furthestObjective, detail: JSON.stringify(collision) };
  }
  return levelReport;
}

/** One complete native L3 route supplies the threat, army-line and survival receipts for each seed. */
export async function l3SharedSeeds(
  tier: 'low' | 'high',
  seedOneCampaign: ReturnType<typeof preset>,
  seeds: readonly number[] = [1, 2, 3],
  acceptance = false,
): Promise<L3SharedSeed[]> {
  const rows: L3SharedSeed[] = [];
  for (const seed of seeds) {
    const campaign = seed === 1 ? seedOneCampaign : preset('L3-default');
    campaign.seed = seed;
    campaign.settings.quality = tier;
    let observer: SimObserver | undefined;
    let armyObserver: L3ArmyObservation | undefined;
    const kiting: KitingReceipt = { kitingSeconds: 0, attacks: 0, attacksPerMinute: 0, samples: 0 };
    const world = await loadLevel('L3', seed, campaign, 0, {
      quality: tier,
      beforeBegin: value => {
        if (seed === 1) {
          observer = new SimObserver(value, 'L3', { acceptance, quality: tier });
        } else armyObserver = new L3ArmyObservation(value);
      },
    });
    const definitions =
      observer?.definitions ?? world.systems.missions!.def.steps.map(step => ({ id: step.id, text: step.text, type: step.type }));
    const quality = observer?.quality ?? tier;
    try {
      let iterations = 0;
      const report = runL3(world, world.systems.missions!, 'complete', {
        seed,
        maxSeconds: 1200,
        street: 'auto',
        stopWhen: () => {
          iterations++;
          return false;
        },
      });
      const observed = acceptance ? (observer?.finishAcceptance() ?? null) : undefined;
      const observation = observer?.finishThreat() ?? null,
        hash = stateHash(world.getState());
      if (seed === 1) await runKitingRoute(tier, seed, kiting);
      const levelReport = toLevelReport(report, world, seed);
      const extra = armyObserver?.finish();
      const army = observation?.l3Squad?.army ?? extra?.army ?? null;
      const checkpoint = observation?.phases.find(phase => phase.key === 'step/checkpoint');
      const armySeed: ArmySeed = {
        seed,
        valid: levelReport.completed && army !== null,
        army,
        attacksPerMinute: checkpoint?.attacksPerMinute ?? extra?.attacksPerMinute ?? null,
      };
      // The army/skilled route has a 1,200 s budget; the survival fixture has
      // always had 600 s. Only share completed routes inside both windows.
      const survival: L3SurvivalSeed =
        iterations <= 600 * 60
          ? {
              seed,
              valid: report.outcome === 'complete' && !!report.s1?.completed,
              s1: report.s1 ? { ...report.s1 } : null,
              density: report.density,
            }
          : (await l3SurvivalSeeds(tier, [seed]))[0];
      rows.push({
        seed,
        run: levelReport,
        observation,
        ...(observed !== undefined ? { acceptance: observed } : {}),
        definitions,
        quality,
        nativeStateHash: hash,
        kiting: finishKitingReceipt(kiting),
        army: armySeed,
        survival,
      });
    } finally {
      world.dispose();
    }
  }
  return rows;
}
