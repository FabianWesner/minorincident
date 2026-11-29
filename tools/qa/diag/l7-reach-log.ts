/* eslint-disable @typescript-eslint/no-explicit-any -- L7-05 lane diagnostic, not shipped */
/** L7-05: run the accept route (complete or stationary policy) and log every step/corridor bounded-path sample of the real
 * ThreatObserver census below 100 %, with the blocked actors. Ends with the corridor phase minimum.
 * Usage: node --import tsx/esm tools/qa/diag/l7-reach-log.ts low [complete|stationary] */
import { runLevel } from '../../sim-runner/levels';
import { preset } from '../../../src/sim/progression/Campaign';
import { ThreatObserver } from '../threat/observer';
const tier = (process.argv[2] ?? 'low') as 'low' | 'high', policy = (process.argv[3] ?? 'complete') as 'complete' | 'stationary';
const campaign = preset('L7-default'); campaign.settings.quality = tier;
let threat: any;
const report = await runLevel('L7', 'complete', 1, policy === 'stationary' ? 240 : undefined, 'auto', campaign, undefined, 0, {
  quality: tier, passive: policy === 'stationary',
  beforeBegin: (world: any) => {
    threat = new ThreatObserver(world, 'L7');
    const orig = threat.observePaths.bind(threat);
    threat.observePaths = () => {
      const row = threat.rows.get('step/corridor'), saved = row?.boundedPaths;
      if (row) row.boundedPaths = undefined;
      orig();
      const fresh = row?.boundedPaths;
      if (fresh && fresh.reachable < fresh.nearby) {
        const p = world.entities.get(1).transform;
        console.log(JSON.stringify({ tick: world.tick, pct: +(100 * fresh.reachable / fresh.nearby).toFixed(1), nearby: fresh.nearby, player: [+p.x.toFixed(1), +p.z.toFixed(1)],
          blocked: fresh.blockedPositions.map((b: any) => { const e = world.entities.get(b.id); return [b.id, e?.archetype, +b.x.toFixed(1), +b.z.toFixed(1), e?.infected?.state, !!e?.pendingAdmission, e?.infected?.pack]; }) }));
      }
      if (row && saved) {
        if (!row.boundedPaths) row.boundedPaths = saved;
        else if (saved.minimumPercent < row.boundedPaths.minimumPercent) row.boundedPaths = { ...saved, samples: saved.samples + 1 };
        else row.boundedPaths.samples = saved.samples + 1;
      }
    };
  },
  beforeDispose: () => {
    const r = threat.finish();
    for (const ph of r.phases) if (ph.key === 'step/corridor') console.log('PHASE', ph.key, JSON.stringify({ seconds: ph.seconds, attacks: ph.attacks, group: ph.groupAttacks, apm: ph.attacksPerMinute + ph.groupAttacksPerMinute, first: ph.firstAttackSeconds, bounded: { ...ph.boundedPaths, blockedPositions: undefined }, flags: ph.flags }));
  },
} as any).catch((error: unknown) => { console.log('ERR', String(error)); return { completed: false, outcome: 'stopped', time: 0 }; });
console.log('RUN', JSON.stringify({ completed: report.completed, outcome: report.outcome, time: report.time }));
process.exit(0);
