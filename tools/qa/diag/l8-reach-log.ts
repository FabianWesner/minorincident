/* eslint-disable @typescript-eslint/no-explicit-any -- c1-l8 diagnostic, not shipped */
/** c1-l8: run the accept complete policy and log every L8 breached-phase bounded-path sample below 100 % with gate/arena context. */
import { runLevel } from '../../sim-runner/levels';
import { preset } from '../../../src/sim/progression/Campaign';
import { ThreatObserver } from '../threat/observer';
import { l8Route, l8GateClosed, inRect } from '../../../src/levels/L8/data/bosses';
const tier = (process.argv[2] ?? 'low') as 'low' | 'high', policy = (process.argv[3] ?? 'complete') as 'complete' | 'stationary';
const campaign = preset('L8-default'); campaign.settings.quality = tier;
let threat: any;
const report = await runLevel('L8', 'complete', 1, policy === 'stationary' ? 180 : undefined, 'auto', campaign, undefined, 0, {
  quality: tier, passive: policy === 'stationary', stopWhen: (w: any) => !!process.env.C1_STOP && w.tick >= Number(process.env.C1_STOP),
  beforeBegin: (world: any) => {
    threat = new ThreatObserver(world, 'L8');
    const orig = threat.observePaths.bind(threat);
    threat.observePaths = () => {
      const row = threat.rows.get('phase/breached'), saved = row?.boundedPaths;
      if (row) row.boundedPaths = undefined;
      orig();
      const fresh = row?.boundedPaths;
      if (fresh && fresh.reachable < fresh.nearby) {
        const zoo = world.missions.l8, ctx = { arenas: zoo.state.arenas, sealed: !!zoo.state.sealedAt };
        const p = world.entities.get(1).transform;
        const gates = l8Route.filter(s => s.entry).map(s => `${s.id}:${l8GateClosed(`${s.id}.entry`, ctx) ? 'C' : 'o'}${l8GateClosed(`${s.id}.exit`, ctx) ? 'C' : 'o'}`).join(' ');
        const pen = (q: any) => l8Route.find(s => inRect(q, s.zone))?.id ?? '-';
        console.log(JSON.stringify({ tick: world.tick, pct: Math.round(100 * fresh.reachable / fresh.nearby), nearby: fresh.nearby,
          player: [+p.x.toFixed(1), +p.z.toFixed(1), pen(p)], arenas: zoo.state.arenas.map((a: any) => a.id[0] + a.phase + (a.armed ? 'A' : '')).join(''), gates,
          blocked: fresh.blockedPositions.map((b: any) => { const e = world.entities.get(b.id); return [b.id, e?.archetype, +b.x.toFixed(1), +b.z.toFixed(1), pen(b), e?.infected?.state, !!e?.pendingAdmission, e?.emerging ? 'em' : '']; }) }));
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
    for (const ph of r.phases) if (ph.key === 'phase/breached' || ph.key.startsWith('wave') || ph.flags.length) console.log('PHASE', ph.key, JSON.stringify({ min: ph.boundedPaths?.minimumPercent, follower: ph.followerMin, fmed: ph.followerMedian, flags: ph.flags, speeds: ph.followerSpeeds?.filter((f: any) => f.samples >= 10 && ph.followerMedian && f.median < .95 * ph.followerMedian) }));
    console.log('WAVES', JSON.stringify(r.waves).slice(0, 6000));
  },
} as any).catch(() => ({ completed: false, outcome: 'stopped', time: 0 }));
console.log('RUN', JSON.stringify({ completed: report.completed, outcome: report.outcome, time: report.time }));
process.exit(0);
